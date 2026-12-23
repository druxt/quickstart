/**
 * Stop the backend and wipe the throwaway SQLite database. `make reset`,
 * in the root and in drupal/, runs this too. Re-run `npm run setup` for a
 * fresh site.
 */

import fs from 'node:fs'
import {
  acquireSetupLock,
  backendInfo,
  exitWithError,
  readEnv,
  releaseSetupLock,
  runDevtools,
} from './lib.mjs'

// Same precedence as drupal/.devtools: environment, then .env, then default.
const dbFile = process.env.DB_FILE || readEnv().DB_FILE || '/tmp/quickstart-drupal-site.sqlite'
const logFile = '/tmp/quickstart-drupal-php-server.log'
const pidFile = '/tmp/quickstart-drupal-php-server.pid'

try {
  const backend = backendInfo()

  if (backend.url && !backend.managed) {
    console.log(
      `Backend ${backend.url} is external (${backend.ddev ? 'DDEV' : 'remote'}) - reset it with its own tooling.`
    )
    if (backend.ddev) {
      console.log('From drupal/: ddev drupal-install && ddev druxt-add-consumer')
    }
    process.exit(0)
  }

  // Setup provisions into the same database: stopping the backend and
  // deleting the file underneath it leaves a half-installed site. Holding
  // setup's own lock for the whole reset also keeps a setup from starting
  // while stop sleeps, rather than only refusing one already running.
  if (!acquireSetupLock()) {
    exitWithError(
      'Setup is running in this checkout - wait for it to finish, then reset.\n' +
        '  If that setup crashed, delete .setup.lock/ and re-run.'
    )
  }
  try {
    runDevtools('stop')
    // Drupal runs SQLite in WAL mode: a -wal file left behind would be
    // applied to the next database at this path, and corrupt it.
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      fs.rmSync(`${dbFile}${suffix}`, { force: true })
    }
    fs.rmSync(logFile, { force: true })
    fs.rmSync(pidFile, { force: true })
  } finally {
    releaseSetupLock()
  }
  console.log(`Removed ${dbFile}`)
  console.log('')
  console.log('Run `npm run setup` (or `make setup`) for a fresh site.')
} catch (error) {
  exitWithError(error.message)
}
