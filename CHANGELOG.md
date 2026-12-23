# Changelog

All notable changes to this starterkit.

**The version tracks Druxt, which is still pre-1.0** (`druxt` 0.24.0,
`druxt-site` 0.14.3). A starterkit numbered above the framework it
builds on would claim a stability neither has, so this stays on 0.x
until Druxt reaches 1.0.

While it does, the usual 0.x reading applies:

- **Minor** - anything that changes the setup you would follow, up to
  and including a Drupal major. Breaking changes are called out under
  their own heading; on 0.x the minor is where they live.
- **Patch** - fixes and dependency updates that leave the documented
  setup alone.

## [Unreleased]

### Added

- AI tools connect to the read-only Druxt docs server, through `AGENTS.md` and each
  tool's MCP config.

### Security

- Drupal core 11.4.11, and Simple OAuth 6.1.3 for SA-CONTRIB-2026-242.
- Drupal core 11.4.15 for SA-CORE-2026-020, a critical information disclosure
  through JSON:API that is being exploited. It also carries the fixes for
  SA-CORE-2026-017 (18 November 2026) and SA-CORE-2026-019 (25 November 2026),
  site takeovers through the installer, and for the Symfony advisories. On an
  existing site, run `update.php` after updating, because SA-CORE-2026-019 needs
  its update hook.
- JSON:API Resources 1.10.0 for SA-CONTRIB-2026-0417, a critical information
  disclosure, with composer/installers 2.4.0, vlucas/phpdotenv 5.8.1 and
  lcobucci/jwt 5.6.2 for their own advisories.
- Twig 3.32.1 for four advisories, one of them high severity.
- Simple OAuth 6.1.4 for SA-CONTRIB-2026-296, a critical access bypass. Saving a
  consumer with automatic authorization now needs the new
  `Administer consumer access settings` permission. Grant it only to trusted
  roles. The update does not change existing consumers, so review them, and
  revoke their tokens if in doubt. See the
  [advisory](https://www.drupal.org/sa-contrib-2026-296).

### Changed

- Drupal 11.5: `drupal/core-recommended` 11.5.1, up from 11.4.15. 11.5's
  Standard profile installs no front-end theme and points the front page at
  an admin-only welcome page, so provisioning now installs Olivero as the
  default theme, enables the `promoted_content` view that replaces
  `frontpage`, and sets `/node` as the front page. The empty home page reads
  "No promoted content has been created yet."
- The latest Druxt: `druxt` 0.26.0, `druxt-site` 0.16.0 and `drupal/druxt` 1.3.1, without the `decoupled_router` hold or the local patch, which 1.3.1 no longer needs. `axios` is now a direct dependency at `^0.35.0`, the lowest version `druxt` accepts. Druxt 0.26.0 has breaking changes, none in a part this starterkit uses out of the box. See the [release notes](https://github.com/druxt/druxt.js/releases/tag/druxt%400.26.0) before upgrading a site built from an earlier version.
- The Olivero wrapper takes its props from `DruxtSiteMixin`, which `druxt-site` 0.15.2 lets client-side code import ([druxt.js#545](https://github.com/druxt/druxt.js/issues/545)).
- The Quickstart command downloads the `0.x` branch, which follows Druxt 0.x, instead of `develop`.
- `/user/login` is `druxt-auth`'s sign-in form, which signs a visitor in on
  the site instead of sending them to Drupal's login and consent pages.
  The quickstart's own redirect page is gone, and the OAuth consumer now
  authorizes the frontend automatically. On a site set up before this,
  edit the Druxt consumer at `/admin/config/services/consumer` and tick
  **Automatic authorization**, then give signed-in accounts the two
  permissions a new setup grants, without which only the admin can sign
  in. Run this, or the same through `ddev drush`:
  `npm run drush -- role:perm:add authenticated "grant simple_oauth codes,access druxt resources"`
- The OAuth consumer is created with the client ID `druxt_app` instead of a
  generated UUID, so `.env`, the DDEV and Lando paths and a backend installed
  again all agree on one ID with nothing to copy between them. An
  `OAUTH_CLIENT_ID` you have already set still wins.
- The OAuth scope ships as a recipe, `drupal/recipes/druxt_oauth`, rather than
  being built by `.devtools/provision`. It is configuration, so it belongs in
  a file you can read and deploy rather than in a `php-eval`.

### Fixed

- `lando druxt-add-consumer` uses an `OAUTH_CLIENT_ID` set in `.env`, as the
  DDEV command does. Lando never saw that file, so it created the consumer
  with a different client ID from the one the site was set to use.
- `druxt-add-consumer` stops with an error when the OAuth scope cannot be
  set up. It used to report success, on a site where no one could sign in.
  A scope you have edited is left as it is.
- The Olivero wrapper renders the social region, so the RSS block shows again: it read a `social_bar` slot, and Olivero's region is `social`. It also renders the page itself when DruxtSite has no block regions.
- A missing path answers 404, not 200 with an error page, and the page title is in the server's HTML.
- `npm run build` works on Node 17 or newer, as the other scripts already do.
- `npm run start` builds again after a failed build, instead of stopping with
  `No build files found`.
- Editors can log in. The OAuth scope maps to the authenticated role, but
  provisioning never gave that role `grant simple_oauth codes` or
  `access druxt resources`, so the consent screen refused every account
  but the admin, which bypasses both checks. Both `npm run setup` and the
  DDEV install now grant them, and provisioning checks they took.
- A component that extends `DruxtModule` can be tested. Druxt publishes its
  components as `.vue` files with ES imports, which Jest skipped because they
  sit in `node_modules`, so such a test failed to load. Jest now transforms
  Druxt's files, and the Babel config is project-wide, so it reaches them.
- `npm install` no longer needs Python. `vue-jest` 3 depends on
  `deasync`, a native module, so installing the frontend ran
  `node-gyp`, and the `node-gyp` bundled with Node 16's npm imports
  `distutils`, which Python 3.12 removed. The documented one-liner died
  partway through on any machine without `setuptools`, which is the
  stock state of Ubuntu 24.04, Debian 13 and Fedora 40, so the affected
  group grows rather than shrinks. Nothing at runtime needed it: it was
  the transform for `.vue` files under test. That is now
  `@vue/vue2-jest` 29, the maintained package from the same project,
  matching the installed Jest and building nothing. `deasync` is the
  only dependency here that needed a compiler, so the frontend install
  no longer depends on the machine's Python at all, and a test pins the
  set of packages allowed to run an install script.

## 0.3.0 (2026-08-20)

A full modernization: Drupal 11, a local backend that needs no Docker,
and a one-command install.

Breaking for anyone following the old setup, which on 0.x is what a
minor is for.

### Breaking changes

- Drupal 9 to **Drupal 11.4.5**, with the Druxt ecosystem modules on
  their D11-compatible releases (druxt 1.2.1, decoupled_router 2.0.6,
  simple_oauth 6.x, jsonapi_menu_items, jsonapi_views).
- The Gitpod and CircleCI configuration is gone, replaced by a dev
  container and GitHub Actions / GitLab CI.
- Drupal 11's `standard` profile no longer creates content types, so
  Article and Page arrive as core recipes applied during provisioning.
  A site built from the old template has them already; a fresh install
  needs the recipe step.

### Features

- **One-command setup.** `npm install` on a fresh checkout provisions
  everything, which is what makes
  `npx giget@1 gh:druxt/quickstart my-site --install` deliver a running
  backend and frontend rather than an empty package. The same pipeline
  is available as `npm run setup`.
- **A Docker-free local backend** in `drupal/.devtools/`: Composer
  install, a SQLite site install, the OAuth consumer, and a PHP built-in
  server, driven by `assemble`, `provision`, `start`, `stop` and `info`.
  PHP and Composer are the only requirements.
- **Dev container** support for VS Code, Codespaces and DevPod, which
  sets the site up on create.
- **[Lando](https://lando.dev) as a backend option** alongside DDEV, with
  `lando drupal-install` and `lando druxt-add-consumer` running the same
  scripts the DDEV commands do.
- **Lifecycle commands** through npm, `make` and `mise`, including
  `npm run drush -- <command>` proxied to whichever backend is
  configured, and `npm run xdebug` to restart the backend with step
  debugging.
- **Windows guidance**: the local backend cannot run there, so setup says
  so immediately and names the routes that do work, instead of failing
  part way through key generation.
- **Test coverage**: end-to-end tests that provision a real backend and
  drive the built frontend, a test of the documented install path,
  guard-rail tests for machines without PHP, container environment
  tests for DDEV, Lando and the dev container, and unit tests for the
  setup scripts.
- **A lint suite** - ESLint, Prettier, cspell, markdownlint, knip,
  commitlint and Vale - so the starterkit holds itself to the practices
  it demonstrates.

### Bug fixes

- Druxt modules moved from `buildModules` to `modules`. `buildModules`
  are not loaded by `nuxt start`, so the proxy and authentication
  registrations vanished in production while the dev server looked fine.
- The OAuth consumer is created with the fields Simple OAuth 6 actually
  reads. It looks consumers up by `client_id` rather than uuid, and
  requires `grant_types`, but enforces both only through the entity
  form - so a programmatic save produced a consumer that could not
  authenticate, and login failed with `invalid_client`, then
  `unsupported_grant_type`. The consumer is now validated before saving.
- Provisioning creates an OAuth2 scope and sets it as the consumer
  default. Simple OAuth 6 ships none and rejects every authorization
  request until one exists, with or without a `scope` parameter.
- The consumer registers callbacks for ports 3000-3009. A browser builds
  its redirect URI from its own address, and an IDE forwarding the
  frontend port lands on the next free host port, which Drupal then
  rejected as an unregistered callback.
- Setup runs one at a time. A dev container attaches while its
  post-create setup is still installing, and a second setup started from
  that terminal corrupted `vendor/` and `node_modules/`.
- `composer install` retries: a transient registry error no longer ends
  a first run.
- The dev server moves to the next free port between 3000 and 3009 when
  3000 is taken, and prints which one it took. Nuxt's own fallback picks a
  random port, which silently breaks the OAuth callback; every port in
  that range has a callback registered, so any of them is safe. A `PORT`
  you name is still yours - a busy one fails, rather than moving
  somewhere you did not ask for.
- The dev server refuses a port with no registered OAuth callback. A
  `PORT` outside 3000-3009 that `OAUTH_CALLBACK` does not name started
  fine and then failed only at login, since the browser builds its
  callback from the port it is on. Backends this repo did not provision
  are left alone: their consumers were registered out of sight.
- The dev container no longer leaves Xdebug active, which made every
  `php` and `composer` call wait for a debugger.
- The druxt patch is described without a link to a private merge
  request. composer-patches prints descriptions during
  `composer install`, so every install showed a patch justified by a URL
  the reader could not open. `npm run lint:private` now fails the build
  on any tracked file referencing a host that resolves only on a private
  network.
- The install command is pinned to `giget@1`. giget 2 and newer call
  `fetch`, which needs Node 18, while the site pins Node 16, so the
  headline command failed on the exact version the README tells you to
  use, with only `fetch is not defined` to explain itself. It looked
  fine on any machine that had run giget before, because giget serves
  repeat fetches from its cache, so the failure hit new users rather
  than maintainers. giget 1 bundles a fetch polyfill, so one Node
  version now covers both the download and the site.
- The committed lock installs on PHP 8.3, the version the setup
  preflight accepts. `drupal/core-dev` pulled in `doctrine/instantiator`
  2.1.0, which requires PHP 8.4, so an 8.3 machine passed the preflight
  and then failed in Composer. core-dev is gone - nothing here runs
  phpunit, and it was 86 of the 197 locked packages - and
  `config.platform.php` now pins resolution to 8.3, so a later update
  cannot reintroduce the mismatch. The consumer-install CI job runs on
  8.3 so a pass means the documented minimum genuinely works.
- `npm install` stays green when the PHP on `PATH` is too old. The setup
  preflight rejects it with `process.exit`, which skips the catch that
  keeps installs passing, so a machine with PHP 8.2 failed `npm install`
  outright instead of getting the frontend-only fallback the missing-PHP
  case gets. postinstall now screens the version itself and steps aside
  with the version it found; `npm run setup` still fails loudly.

### Dependencies

- `drupal/decoupled_router` is held below 2.0.7. That release gave
  `RouterPathTranslatorSubscriber::onPathTranslation()` a `: void` return
  type, and druxt 1.2.1 declares its three subscribers without one, so
  the container fails to rebuild: `drush cr` aborts, Drupal keeps serving
  from the old container, and druxt's subscribers are silently absent.
  Nothing here required decoupled_router directly, so only the lock stood
  between an update and a broken site. The constraint comes off when
  druxt releases a version carrying the fix
  ([#3618675](https://www.drupal.org/i/3618675)).
- GitHub Actions on v7: `actions/checkout`, `actions/setup-node`,
  `actions/upload-artifact` and `codecov/codecov-action`.
- Nuxt dependencies: core-js 3.50.0, dotenv 17, Cypress 15,
  start-server-and-test 3, stylelint 14.16.1,
  stylelint-config-standard 29 and @nuxtjs/eslint-config 12.
- Dependabot no longer files version updates. Renovate covers the same
  four ecosystems and carries the auto-merge policy, so every bump was
  arriving twice. Dependabot security alerts are unaffected.

### Known limitations

- Nuxt 2 and Node 16 are both end of life. This starterkit is pinned to
  them because Druxt targets Nuxt 2; the Nuxt 3 story is separate work.
- The `theme/bootstrap-vue` and `theme/tailwindcss` branches are frozen
  on the 2022 template and are no longer linked from the README. See
  [#143](https://github.com/druxt/quickstart/issues/143).
- Coverage reported by Codecov understates the suite: tests that run the
  scripts in a child process do not contribute to it.

## 0.2.0 (2022-10-14)

### Features

- Added authentication through
  [DruxtAuth](https://github.com/druxt/druxt-auth) and Simple OAuth.
- Added the `theme/bootstrap-vue` and `theme/tailwindcss` branches,
  regenerated from `develop` by a workflow.
- Added example components and Storybook.
- Added GitHub Actions, and `cweagans/composer-patches` for patched
  dependencies.
- Switched the default Drupal theme to Olivero.

### Bug fixes

- Fixed the Gitpod `.env` setup.
- Fixed a DDEV MTU problem on some networks.
- Pinned dependencies so builds stopped drifting.

## 0.1.0 (2021-10-20)

The first version of the starterkit: a Drupal 9 and Nuxt 2 mono-repo
with DDEV and Gitpod for local development.
