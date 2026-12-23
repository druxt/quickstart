/**
 * Tests for the DDEV commands, which Lando runs too.
 *
 * Each command hands Drupal a PHP script as one single-quoted shell
 * argument. An apostrophe anywhere in that PHP, a comment included, ends
 * the argument, and bash runs the rest as shell code. A balanced pair still
 * parses, so `bash -n` alone is not enough.
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const COMMANDS = path.join(REPO, 'drupal/.ddev/commands')
const files = fs
  .readdirSync(COMMANDS, { withFileTypes: true })
  .filter((dir) => dir.isDirectory())
  .flatMap((dir) =>
    fs.readdirSync(path.join(COMMANDS, dir.name)).map((name) => path.join(COMMANDS, dir.name, name))
  )

describe('DDEV commands', () => {
  it('finds the commands', () => {
    assert.ok(files.length >= 2, `only ${files.length} command files in ${COMMANDS}`)
  })

  for (const file of files) {
    const name = path.relative(REPO, file)

    it(`${name} parses as bash`, () => {
      const result = spawnSync('bash', ['-n', file], { encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr)
    })

    it(`${name} keeps its php-eval script free of apostrophes`, () => {
      const source = fs.readFileSync(file, 'utf8')
      for (const [, script] of source.matchAll(/php-eval '\n([\s\S]*?)\n'\s*$/gm)) {
        const line = script.split('\n').find((text) => text.includes("'"))
        assert.equal(line, undefined, `an apostrophe ends the php-eval argument: ${line}`)
      }
    })
  }
})

describe('druxt-add-consumer', () => {
  const command = path.join(COMMANDS, 'web/druxt-add-consumer')

  /** Runs the command with a drush that records its calls and fails on one of them. */
  function runWithDrush(failOn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quickstart-drush-'))
    const calls = path.join(dir, 'calls')
    fs.mkdirSync(path.join(dir, 'web'))
    fs.writeFileSync(
      path.join(dir, 'drush'),
      `#!/bin/bash\necho "$3" >> "${calls}"\n[ "$3" = "${failOn}" ] && exit 7\nexit 0\n`,
      { mode: 0o755 }
    )
    const result = spawnSync('bash', [command], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}` },
    })
    const ran = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n') : []
    fs.rmSync(dir, { recursive: true, force: true })
    return { status: result.status, ran }
  }

  it('creates the consumer once the scope recipe is applied', () => {
    const { status, ran } = runWithDrush('nothing')
    assert.equal(status, 0)
    assert.deepEqual(ran, ['recipe:apply', 'php-eval'])
  })

  it("stops with the recipe's status when the scope recipe fails", () => {
    // Without the scope every login fails, and a re-run that finds the
    // consumer would otherwise print its client ID and report success.
    const { status, ran } = runWithDrush('recipe:apply')
    assert.equal(status, 7)
    assert.deepEqual(ran, ['recipe:apply'])
  })
})

describe('the OAuth scope recipe', () => {
  it('leaves a scope that has been edited as it is', () => {
    // A recipe is strict unless it says otherwise: it refuses a site whose
    // scope differs from its own copy, and druxt-add-consumer stops there.
    const recipe = fs.readFileSync(path.join(REPO, 'drupal/recipes/druxt_oauth/recipe.yml'), 'utf8')
    assert.match(recipe, /^config:\n(?: {2}.*\n)*? {2}strict: false$/m)
  })
})

describe('the Landofile', () => {
  it('hands the repo-root .env to its services, as DDEV does', () => {
    // Lando mounts drupal/ only, so without this a client ID set in .env
    // never reaches druxt-add-consumer.
    const lando = fs.readFileSync(path.join(REPO, 'drupal/.lando.yml'), 'utf8')
    assert.match(lando, /^env_file:\n {2}- \.\.\/\.env$/m)
  })
})
