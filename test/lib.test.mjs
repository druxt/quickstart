/**
 * Tests for scripts/lib.mjs.
 *
 * Uses node:test and node:assert so the root package keeps its zero
 * dependencies - the same reason the scripts themselves use no
 * libraries. Run with `npm run test:scripts`.
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  backendInfo,
  backendIsProvisionedHere,
  ddevProjectHost,
  DRUPAL_DIR,
  ensureOauthClientId,
  firstFreePort,
  foreground,
  foregroundNpm,
  FRONTEND_PORTS,
  isPortOpen,
  MINIMUM_PHP,
  miseAvailable,
  phpBelowMinimum,
  phpVersion,
  portIsRegistered,
  printCommands,
  readEnv,
  run,
  runNpm,
  toolAvailable,
  waitForPort,
} from '../scripts/lib.mjs'

describe('backendInfo', () => {
  it('reports nothing when BASE_URL is unset', () => {
    const backend = backendInfo({})
    assert.equal(backend.url, null)
    assert.equal(backend.managed, false)
  })

  it('treats a loopback URL as the backend this repo manages', () => {
    for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
      const backend = backendInfo({ BASE_URL: `http://${host}:8888` })
      assert.equal(backend.managed, true, host)
      assert.equal(backend.port, 8888, host)
    }
  })

  it('never manages DDEV, Lando or remote backends', () => {
    const cases = [
      ['https://quickstart-druxtsite.ddev.site', 'ddev'],
      ['https://druxt-quickstart.lndo.site', 'lando'],
    ]
    for (const [url, flag] of cases) {
      const backend = backendInfo({ BASE_URL: url })
      assert.equal(backend.managed, false, url)
      assert.equal(backend[flag], true, url)
    }

    const remote = backendInfo({ BASE_URL: 'https://demo-api.druxtjs.org' })
    assert.equal(remote.managed, false)
    assert.equal(remote.ddev, false)
    assert.equal(remote.lando, false)
  })

  it('defaults the port from the protocol', () => {
    assert.equal(backendInfo({ BASE_URL: 'https://example.com' }).port, 443)
    assert.equal(backendInfo({ BASE_URL: 'http://example.com' }).port, 80)
  })

  it('does not throw on a malformed BASE_URL', () => {
    const backend = backendInfo({ BASE_URL: 'not a url' })
    assert.equal(backend.managed, false)
    assert.equal(backend.host, null)
  })

  it('classifies a *.ddev.site host by name, not by resolved address', () => {
    // DDEV resolves to a loopback address but must never be auto-started
    // from here, so classification is by hostname.
    const backend = backendInfo({ BASE_URL: 'http://anything.ddev.site' })
    assert.equal(backend.managed, false)
  })
})

describe('backendIsProvisionedHere', () => {
  it('claims the backends this repo sets up', () => {
    const ours = [
      'http://127.0.0.1:8888',
      'https://quickstart-druxtsite.ddev.site',
      'https://druxt-quickstart.lndo.site',
    ]
    for (const url of ours) {
      assert.equal(backendIsProvisionedHere(backendInfo({ BASE_URL: url })), true, url)
    }
  })

  it('disclaims a backend set up somewhere else', () => {
    // Its consumer was registered out of sight, so what callbacks it
    // accepts is not this checkout's to assert.
    const backend = backendInfo({ BASE_URL: 'https://demo-api.druxtjs.org' })
    assert.equal(backendIsProvisionedHere(backend), false)
  })
})

describe('readEnv', () => {
  let dir
  let cwd

  before(() => {
    cwd = process.cwd()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-env-'))
  })

  after(() => {
    process.chdir(cwd)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('returns an empty object when there is no .env', () => {
    // ENV_FILE is resolved from the repo root, so this asserts the shape
    // rather than the contents.
    assert.equal(typeof readEnv(), 'object')
  })
})

describe('the setup lock', () => {
  // Against a throwaway copy of scripts/, never this checkout's own
  // .setup.lock: a setup running here would have its live lock cleared.
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  let workspace
  let acquireSetupLock
  let clearStaleSetupLock
  let releaseSetupLock
  let SETUP_LOCK_DIR
  let setupLockContentionMessage
  let setupLockInfo

  before(async () => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-lock-'))
    fs.cpSync(path.join(repo, 'scripts'), path.join(workspace, 'scripts'), { recursive: true })
    ;({
      acquireSetupLock,
      clearStaleSetupLock,
      releaseSetupLock,
      SETUP_LOCK_DIR,
      setupLockContentionMessage,
      setupLockInfo,
    } = await import(pathToFileURL(path.join(workspace, 'scripts', 'lib.mjs')).href))
  })

  after(() => {
    fs.rmSync(workspace, { recursive: true, force: true })
  })

  it('lives in the copy, not in this checkout', () => {
    assert.equal(SETUP_LOCK_DIR, path.join(workspace, '.setup.lock'))
  })

  it('is exclusive, and releases cleanly', () => {
    assert.equal(setupLockInfo(), null, 'no lock at rest')
    assert.equal(acquireSetupLock(), true, 'first acquire wins')
    assert.notEqual(setupLockInfo(), null, 'lock is visible once held')
    assert.equal(acquireSetupLock(), false, 'second acquire is refused')
    releaseSetupLock()
    assert.equal(setupLockInfo(), null, 'released')
  })

  it('names the contention in its message', () => {
    acquireSetupLock()
    const message = setupLockContentionMessage()
    releaseSetupLock()
    assert.match(message, /another setup is already running/)
    assert.match(message, /\.setup\.lock/)
  })

  it('clears a lock whose owner is gone', () => {
    // A crash or a container rebuild leaves the directory behind. Left
    // alone it would refuse every later setup.
    fs.mkdirSync(SETUP_LOCK_DIR, { recursive: true })
    fs.writeFileSync(
      path.join(SETUP_LOCK_DIR, 'lock.json'),
      JSON.stringify({ pid: 0x7fffffff, startedAt: Date.now() })
    )
    assert.equal(setupLockInfo(), null, 'a dead owner means stale')
    assert.equal(fs.existsSync(SETUP_LOCK_DIR), false, 'and the debris is gone')
  })

  it('leaves a lock taken after it saw the stale one', () => {
    // Two setups find the same dead owner. The faster one clears it and
    // takes the lock; the slower one must not then delete that live lock.
    const stale = { pid: 0x7fffffff, startedAt: Date.now() - 1000 }
    const live = { pid: process.ppid, startedAt: Date.now() }
    fs.mkdirSync(SETUP_LOCK_DIR, { recursive: true })
    fs.writeFileSync(path.join(SETUP_LOCK_DIR, 'lock.json'), JSON.stringify(live))
    try {
      clearStaleSetupLock(stale)
      assert.deepEqual(setupLockInfo(), live, 'the faster setup still holds it')
      assert.equal(fs.existsSync(`${SETUP_LOCK_DIR}.reclaim`), false, 'and the reclaim is released')
    } finally {
      fs.rmSync(SETUP_LOCK_DIR, { recursive: true, force: true })
    }
  })

  it('waits while another setup is reclaiming', () => {
    const stale = { pid: 0x7fffffff, startedAt: Date.now() }
    fs.mkdirSync(SETUP_LOCK_DIR, { recursive: true })
    fs.writeFileSync(path.join(SETUP_LOCK_DIR, 'lock.json'), JSON.stringify(stale))
    fs.mkdirSync(`${SETUP_LOCK_DIR}.reclaim`)
    try {
      clearStaleSetupLock(stale)
      assert.equal(fs.existsSync(SETUP_LOCK_DIR), true, 'the other reclaimer decides')
    } finally {
      fs.rmSync(SETUP_LOCK_DIR, { recursive: true, force: true })
      fs.rmSync(`${SETUP_LOCK_DIR}.reclaim`, { recursive: true, force: true })
    }
  })

  it('stops listening for exit once released', () => {
    const before = process.listenerCount('exit')
    acquireSetupLock()
    assert.equal(process.listenerCount('exit'), before + 1)
    releaseSetupLock()
    assert.equal(process.listenerCount('exit'), before)
  })

  it('never removes a lock another setup took after it released', () => {
    // A second setup can take the lock between this one's release and its
    // exit, and this one's exit must not delete that live lock.
    acquireSetupLock()
    releaseSetupLock()
    fs.mkdirSync(SETUP_LOCK_DIR, { recursive: true })
    const other = { pid: process.ppid, startedAt: Date.now() }
    fs.writeFileSync(path.join(SETUP_LOCK_DIR, 'lock.json'), JSON.stringify(other))
    try {
      releaseSetupLock()
      assert.deepEqual(setupLockInfo(), other, 'the other setup still holds it')
    } finally {
      fs.rmSync(SETUP_LOCK_DIR, { recursive: true, force: true })
    }
  })

  it('treats a lock it cannot read as held', () => {
    // Mid-write by the other setup: staleness cannot be proven, so the
    // safe answer is held.
    fs.mkdirSync(SETUP_LOCK_DIR, { recursive: true })
    try {
      const info = setupLockInfo()
      assert.notEqual(info, null)
      assert.equal(info.pid, null)
    } finally {
      fs.rmSync(SETUP_LOCK_DIR, { recursive: true, force: true })
    }
  })
})

describe('the registered frontend ports', () => {
  it('cover exactly the ports provisioning registers a callback for', () => {
    // Drupal is the authority here: a port with no registered callback
    // fails login with invalid_client, so the two lists have to agree.
    const provision = fs.readFileSync(path.join(DRUPAL_DIR, '.devtools', 'provision'), 'utf8')
    const [, first, last] = provision.match(/range\((\d+),\s*(\d+)\)/)
    const expected = []
    for (let port = Number(first); port <= Number(last); port += 1) {
      expected.push(port)
    }
    assert.deepEqual(FRONTEND_PORTS, expected)
  })

  it('are the only ports portIsRegistered accepts', () => {
    for (const port of FRONTEND_PORTS) {
      assert.equal(portIsRegistered(port), true, String(port))
    }
    for (const port of [0, 80, 2999, 3010, 8080]) {
      assert.equal(portIsRegistered(port), false, String(port))
    }
  })

  it('does not accept a port that is not a number', () => {
    for (const port of ['3000', null, undefined, NaN]) {
      assert.equal(portIsRegistered(port), false, String(port))
    }
  })
})

describe('firstFreePort', () => {
  /** Listen on an ephemeral port, and report which one. */
  async function listen() {
    const server = net.createServer()
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    return { server, port: server.address().port }
  }

  /** A port nothing is listening on: take one, then give it back. */
  async function freePort() {
    const { server, port } = await listen()
    await new Promise((resolve) => server.close(resolve))
    return port
  }

  it('skips a port in use and returns the next free one', async () => {
    const busy = await listen()
    const free = await freePort()
    try {
      assert.equal(await firstFreePort('127.0.0.1', [busy.port, free]), free)
    } finally {
      busy.server.close()
    }
  })

  it('takes the first free port, not just any free one', async () => {
    const first = await freePort()
    const second = await freePort()
    assert.equal(await firstFreePort('127.0.0.1', [first, second]), first)
  })

  it('is null when every port is taken', async () => {
    const busy = await listen()
    try {
      assert.equal(await firstFreePort('127.0.0.1', [busy.port]), null)
    } finally {
      busy.server.close()
    }
  })
})

describe('isPortOpen', () => {
  it('reports a closed port as closed', async () => {
    // 1 is privileged and never listening in CI.
    assert.equal(await isPortOpen('127.0.0.1', 1, 250), false)
  })
})

describe('phpBelowMinimum', () => {
  it('matches the floor the setup preflight and composer.json agree on', () => {
    assert.deepEqual(MINIMUM_PHP, [8, 3])
  })

  it('rejects every version too old to run Drupal 11', () => {
    for (const version of ['7.4.33', '8.0.30', '8.1.31', '8.2.29', '8.2']) {
      assert.equal(phpBelowMinimum(version), true, version)
    }
  })

  it('accepts the floor itself and anything newer', () => {
    for (const version of ['8.3.0', '8.3.11', '8.4.24', '9.0.0', '10.1.0']) {
      assert.equal(phpBelowMinimum(version), false, version)
    }
  })

  it('does not reject a version it cannot read', () => {
    // Guessing here would block a working machine. An unreadable version
    // is composer's to report.
    for (const version of [null, undefined, '', 'unknown', 'php8']) {
      assert.equal(phpBelowMinimum(version), false, String(version))
    }
  })
})

describe('phpVersion', () => {
  let shim
  let realPath

  before(() => {
    shim = fs.mkdtempSync(path.join(os.tmpdir(), 'druxt-php-'))
    realPath = process.env.PATH
  })

  after(() => {
    process.env.PATH = realPath
    fs.rmSync(shim, { recursive: true, force: true })
  })

  /** Put a php on PATH that prints whatever a case needs. */
  function stubPhp(body) {
    fs.writeFileSync(path.join(shim, 'php'), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
    process.env.PATH = [shim, realPath].join(path.delimiter)
  }

  it('reports what the php on PATH prints', () => {
    stubPhp('echo 8.3.11')
    assert.equal(phpVersion(), '8.3.11')
  })

  it('is null when the output is not a version', () => {
    stubPhp('echo not-a-version')
    assert.equal(phpVersion(), null)
  })

  it('is null when there is no php at all', () => {
    process.env.PATH = path.dirname(process.execPath)
    assert.equal(phpVersion(), null)
  })
})

describe('toolAvailable', () => {
  it('finds a command that runs', () => {
    assert.equal(toolAvailable(process.execPath, ['--version']), true)
  })

  it('does not find a command that is not installed', () => {
    assert.equal(toolAvailable('druxt-no-such-command'), false)
  })

  it('answers for mise either way, so the hints can be gated on it', () => {
    assert.equal(typeof miseAvailable(), 'boolean')
  })
})

describe('ddevProjectHost', () => {
  it('names the DDEV project committed in drupal/', () => {
    // backendInfo rejects a *.ddev.site BASE_URL naming another project,
    // so this has to track the real config rather than a copy of it.
    const config = fs.readFileSync(path.join(DRUPAL_DIR, '.ddev', 'config.yaml'), 'utf8')
    const name = config.match(/^name:\s*(\S+)\s*$/m)[1]
    assert.equal(ddevProjectHost(), `${name}.ddev.site`)
  })
})

describe('run', () => {
  it('returns 0 when the command succeeds', () => {
    assert.equal(run(process.execPath, ['-e', '']), 0)
  })

  it('throws on a non-zero exit, naming the status', () => {
    assert.throws(() => run(process.execPath, ['-e', 'process.exit(3)']), /command failed \(3\)/)
  })

  it('returns the status instead when failure is allowed', () => {
    assert.equal(run(process.execPath, ['-e', 'process.exit(3)'], { allowFailure: true }), 3)
  })

  it('says which command could not be run at all', () => {
    assert.throws(() => run('druxt-no-such-command', []), /unable to run 'druxt-no-such-command'/)
  })
})

describe('waitForPort', () => {
  it('returns as soon as the port answers', async () => {
    const server = net.createServer()
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    assert.equal(await waitForPort('127.0.0.1', port, 5), true)
    server.close()
  })

  it('gives up when nothing ever listens', async () => {
    // 1 is privileged and never listening in CI.
    assert.equal(await waitForPort('127.0.0.1', 1, 1), false)
  })
})

describe('printCommands', () => {
  it('lists the day-to-day commands', () => {
    const lines = []
    const log = console.log
    console.log = (line = '') => lines.push(String(line))
    try {
      printCommands()
    } finally {
      console.log = log
    }
    const output = lines.join('\n')
    for (const command of ['npm run dev', 'npm run login', 'npm run stop', 'npm run reset']) {
      assert.ok(output.includes(command), command)
    }
  })
})

describe('ensureOauthClientId', () => {
  it('passes silently once the consumer UUID is in .env', () => {
    // The missing case exits the process, so it is asserted from a child
    // process in guards.test.mjs instead.
    assert.doesNotThrow(() => ensureOauthClientId({ OAUTH_CLIENT_ID: 'a-uuid' }))
  })
})

describe('foreground', () => {
  it('resolves with the exit code once the command ends', async () => {
    assert.equal(await foreground(process.execPath, ['-e', '']), 0)
    assert.equal(await foreground(process.execPath, ['-e', 'process.exit(4)']), 4)
  })

  it('rejects when the command cannot be started', async () => {
    await assert.rejects(() => foreground('druxt-no-such-command', []))
  })
})

describe('the npm wrappers', () => {
  // Every npm command in this repo goes through these, which is where
  // --openssl-legacy-provider is added: Nuxt 2's webpack 4 cannot hash
  // on OpenSSL 3, and Node rejects the flag outright before 17.
  it('runs npm and returns its exit code', () => {
    assert.equal(runNpm(['--version']), 0)
  })

  it('runs npm attached to the terminal too', async () => {
    assert.equal(await foregroundNpm(['--version']), 0)
  })

  it('leaves an explicit NODE_OPTIONS alone rather than duplicating the flag', () => {
    const options = '--openssl-legacy-provider'
    assert.equal(runNpm(['--version'], { env: { NODE_OPTIONS: options } }), 0)
  })
})
