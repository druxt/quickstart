/**
 * Tests for the repository's own configuration.
 *
 * These are small, but each one pins a config value that broke something
 * in a way no other test could catch: a container that will not build,
 * or a merge commit that fails lint on the default branch.
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** devcontainer.json is JSONC, so comments have to go before parsing. */
function readJsonc(file) {
  const raw = fs.readFileSync(path.join(REPO, file), 'utf8')
  return JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ''))
}

/** The mise checks apply wherever mise is installed from a feature. */
function describeMiseFeature(file) {
  describe(`${file} mise feature`, () => {
    const features = readJsonc(file).features || {}

    it('installs mise without asking for the latest release of the repo', () => {
      // The mise feature resolves "latest" across every release in
      // jdx/mise, which now includes a separate vfox-* line. It picked
      // vfox-v2026.8.15, found no mise binary, and every build failed.
      assert.equal(
        features['ghcr.io/devcontainers-extra/features/mise:1'],
        undefined,
        'the mise feature has no tag filter - use gh-release directly'
      )
    })

    it('filters mise release tags to mise itself', () => {
      const release = features['ghcr.io/devcontainers-extra/features/gh-release:1']
      assert.ok(release, 'mise is installed through gh-release')
      assert.equal(release.repo, 'jdx/mise')
      assert.equal(release.binaryNames, 'mise')

      const pattern = new RegExp(release.releaseTagRegex)
      assert.ok(pattern.test('v2026.8.10'), 'accepts a mise release')
      assert.ok(!pattern.test('vfox-v2026.8.15'), 'rejects a vfox release')
      assert.ok(!pattern.test('vfox-v2026.9.0'), 'rejects any vfox release')
    })

    it('picks exactly one asset from a mise release', () => {
      // mise publishes the same build four ways, and the resolver refuses
      // to choose between them: "Too many matches found".
      const release = features['ghcr.io/devcontainers-extra/features/gh-release:1']
      const published = [
        'mise-v2026.8.10-linux-x64',
        'mise-v2026.8.10-linux-x64.tar.gz',
        'mise-v2026.8.10-linux-x64.tar.xz',
        'mise-v2026.8.10-linux-x64.tar.zst',
      ]
      const pattern = new RegExp(release.assetRegex)
      const matched = published.filter((asset) => pattern.test(asset))
      assert.deepEqual(matched, ['mise-v2026.8.10-linux-x64.tar.gz'])
    })
  })
}

for (const file of ['.devcontainer/devcontainer.json', '.github/.devcontainer/devcontainer.json']) {
  if ((readJsonc(file).features || {})['ghcr.io/devcontainers-extra/features/gh-release:1']) {
    describeMiseFeature(file)
  }
}

describe('devcontainer', () => {
  const config = readJsonc('.devcontainer/devcontainer.json')

  it('pins the backend port so the forwarded port matches', () => {
    // .devtools/start otherwise takes the first free port from 8888 up,
    // and a container that picked 8889 would forward the wrong one.
    assert.equal(config.containerEnv.WEBSERVER_PORT, '8888')
    assert.ok(config.forwardPorts.includes(8888))
  })
})

describe('dev container image', () => {
  const image = readJsonc('.github/.devcontainer/devcontainer.json')
  const features = image.features || {}
  const mise = fs.readFileSync(path.join(REPO, 'mise.toml'), 'utf8')
  const pin = (tool) => mise.match(new RegExp(`^${tool}\\s*=\\s*"([^"]+)"`, 'm'))?.[1]

  it('installs mise from gh-release', () => {
    assert.ok(features['ghcr.io/devcontainers-extra/features/gh-release:1'])
  })

  it('builds the Node that mise.toml pins', () => {
    // The image provides Node and PHP in place of mise, so a pin bumped in
    // one place and not the other gives the container a different
    // toolchain from everyone else.
    assert.equal(features['ghcr.io/devcontainers/features/node:1'].version, pin('node'))
  })

  it('builds the PHP that mise.toml pins', () => {
    assert.equal(features['ghcr.io/devcontainers/features/php:1'].version, pin('php'))
  })

  it('runs the quickstart feature after PHP and the apt packages', () => {
    assert.ok('./features/quickstart' in features)
    const feature = JSON.parse(
      fs.readFileSync(
        path.join(REPO, '.github/.devcontainer/features/quickstart/devcontainer-feature.json'),
        'utf8'
      )
    )
    assert.deepEqual(feature.installsAfter.sort(), [
      'ghcr.io/devcontainers-extra/features/apt-get-packages',
      'ghcr.io/devcontainers/features/php',
    ])
  })

  it('installs the libraries gd is built against', () => {
    const packages =
      features['ghcr.io/devcontainers-extra/features/apt-get-packages:1'].packages.split(',')
    for (const lib of [
      'libjpeg-dev',
      'libpng-dev',
      'libwebp-dev',
      'libfreetype-dev',
      'zlib1g-dev',
      'locales',
    ]) {
      assert.ok(packages.includes(lib), `${lib} is installed`)
    }
  })
})

describe('shell-init locale fallback', () => {
  const LOCALE_VARS = ['LANG', 'LC_ALL', 'LC_CTYPE', 'LC_TIME']

  /**
   * Source shell-init.sh with only `vars` set and report the locale
   * variables it leaves. `locale -a` is a stub listing what a fresh image
   * generates, so the result does not depend on the machine running this.
   */
  function sourceWith(vars) {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-locale-'))
    try {
      fs.writeFileSync(
        path.join(bin, 'locale'),
        '#!/bin/sh\nprintf "C\\nC.utf8\\nPOSIX\\nen_US.utf8\\nen_AU.utf8\\n"\n',
        { mode: 0o755 }
      )
      const script = `. .devcontainer/shell-init.sh; for v in ${LOCALE_VARS.join(' ')}; do printf '%s=%s\\n' "$v" "\${!v-<unset>}"; done`
      const result = spawnSync('bash', ['--noprofile', '--norc', '-c', script], {
        cwd: REPO,
        env: { PATH: `${bin}:/usr/bin:/bin`, ...vars },
        encoding: 'utf8',
      })
      assert.equal(result.status, 0, result.stderr)
      return Object.fromEntries(
        result.stdout
          .trim()
          .split('\n')
          .map((line) => line.split('='))
      )
    } finally {
      fs.rmSync(bin, { recursive: true, force: true })
    }
  }

  it('leaves a supported locale alone', () => {
    assert.deepEqual(sourceWith({ LANG: 'en_US.UTF-8', LC_TIME: 'en_AU.UTF-8' }), {
      LANG: 'en_US.UTF-8',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: 'en_AU.UTF-8',
    })
  })

  it("replaces macOS's bare LC_CTYPE=UTF-8 when LANG is unset", () => {
    assert.deepEqual(sourceWith({ LC_CTYPE: 'UTF-8' }), {
      LANG: 'C.UTF-8',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: '<unset>',
    })
  })

  it('keeps a supported LC_ALL when LANG is not supported', () => {
    assert.deepEqual(sourceWith({ LANG: 'zz_ZZ.UTF-8', LC_ALL: 'en_US.UTF-8' }), {
      LANG: 'C.UTF-8',
      LC_ALL: 'en_US.UTF-8',
      LC_CTYPE: '<unset>',
      LC_TIME: '<unset>',
    })
  })

  it('drops an unsupported override and keeps a supported LANG', () => {
    assert.deepEqual(sourceWith({ LANG: 'en_AU.UTF-8', LC_TIME: 'de_DE.UTF-8' }), {
      LANG: 'en_AU.UTF-8',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: '<unset>',
    })
  })

  it('drops a lowercase C or POSIX, which glibc will not load', () => {
    // glibc folds case only in the codeset, after the dot. `posix`, `c`
    // and `c.utf8` each fail to load, so each would keep the warning.
    assert.deepEqual(sourceWith({ LANG: 'posix', LC_ALL: 'c.utf8', LC_TIME: 'c' }), {
      LANG: 'C.UTF-8',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: '<unset>',
    })
  })

  it('drops a locale whose language or territory is in the wrong case', () => {
    assert.deepEqual(sourceWith({ LANG: 'en_US.UTF-8', LC_TIME: 'en_au.UTF-8' }), {
      LANG: 'en_US.UTF-8',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: '<unset>',
    })
  })

  it('accepts the codeset in any case and spelling', () => {
    assert.deepEqual(sourceWith({ LANG: 'en_AU.Utf-8', LC_TIME: 'en_US.UTF8' }), {
      LANG: 'en_AU.Utf-8',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: 'en_US.UTF8',
    })
  })

  it('sets nothing when the host sends no locale', () => {
    assert.deepEqual(sourceWith({}), {
      LANG: '<unset>',
      LC_ALL: '<unset>',
      LC_CTYPE: '<unset>',
      LC_TIME: '<unset>',
    })
  })
})

describe('semantic pull requests', () => {
  it('validates the title, which is what squash-merge keeps', () => {
    const raw = fs.readFileSync(path.join(REPO, '.github/semantic.yml'), 'utf8')
    // Deliberately not a YAML parser: the root package has no
    // dependencies, and this file is two lines of config.
    const enabled = /^\s*titleOnly:\s*true\s*$/m.test(raw)
    assert.ok(
      enabled,
      'without titleOnly the app passes on conventional commits alone, and a ' +
        'prose title still becomes the merge commit subject'
    )
  })
})
