#!/usr/bin/env bash
#
# Dev container setup. The official PHP feature (ghcr.io/devcontainers/
# features/php) builds PHP from source with no "extensions" option -
# gd isn't compiled in at all, and sodium is compiled but left disabled
# (--with-sodium=shared, never enabled via ini). Both are hard
# requirements here: Drupal core needs gd (its own installer checks
# this independently of Composer, regardless of any composer.json
# platform override), and simple_oauth's JWT signing needs sodium.
set -euo pipefail

echo "==> Installing system dependencies"
sudo apt-get update
# python3-setuptools: trixie ships Python 3.13, which dropped the
# distutils stdlib module entirely - old node-gyp (bundled with this
# repo's pinned Node 16's npm) still imports it, and setuptools ships a
# compatible shim. Same fix this project's own CI pipeline already
# needed for the same reason.
sudo apt-get install -y python3 python3-setuptools build-essential libjpeg-dev libpng-dev libwebp-dev libfreetype-dev zlib1g-dev

CONF_DIR=$(php --ini | grep 'Scan for additional .ini files' | sed 's/.*: *//')

echo "==> Enabling sodium (compiled by the PHP feature, but left disabled)"
echo 'extension=sodium' | sudo tee "$CONF_DIR/sodium.ini" > /dev/null
# The PHP feature ships Xdebug globally active - every php/composer run
# stalls trying to reach a debug client and logs a warning. Off by
# default; `npm run xdebug` re-enables it per-process with -d flags.
echo 'xdebug.mode=off' | sudo tee "$CONF_DIR/zz-xdebug-off.ini" > /dev/null

echo "==> Building gd (not compiled in by the PHP feature at all)"
# gd is not a real standalone PECL package for current PHP versions -
# it is a bundled core extension that only gets built via a configure
# flag (--with-jpeg/--with-webp/--with-freetype) during PHP's own
# compile. `pecl install gd` fails with "No releases available" even
# with a fully up-to-date channel, because there is nothing there to
# install. Build ext/gd directly from PHP's own source tree instead -
# the same technique the PHP feature itself uses as its xdebug fallback.
PHP_FULL_VERSION=$(php -r 'echo PHP_VERSION;')
# mktemp, not a fixed /tmp path: predictable names are open to symlink
# swaps by any local process between download and extract.
PHP_SRC_TMP="$(mktemp -d)"
trap 'rm -rf "$PHP_SRC_TMP"' EXIT
GD_BUILD_DIR="$PHP_SRC_TMP/gd"
mkdir -p "$GD_BUILD_DIR"
curl -fsSL "https://www.php.net/distributions/php-${PHP_FULL_VERSION}.tar.gz" -o "$PHP_SRC_TMP/php-src.tar.gz"
tar -xzf "$PHP_SRC_TMP/php-src.tar.gz" -C "$GD_BUILD_DIR" --strip-components=3 "php-${PHP_FULL_VERSION}/ext/gd"
(
  cd "$GD_BUILD_DIR"
  phpize
  ./configure --with-jpeg --with-webp --with-freetype
  make -j"$(nproc)"
  make install
)
echo 'extension=gd' | sudo tee "$CONF_DIR/gd.ini" > /dev/null

# Fail fast if the gd build above didn't actually take - composer and
# Drupal's installer both hard-require it, and a broken build surfacing
# here beats a confusing failure mid-provision.
php -r "exit(extension_loaded('gd') ? 0 : 1);" || { echo "gd extension failed to load" >&2; exit 1; }


echo "==> Trusting this repo's mise.toml"
mise trust

echo "==> Generating the English locales hosts commonly send over SSH"
# OpenSSH forwards the host's LANG and LC_*, and bash warns on every start
# when that locale is not generated here. This covers the usual English
# ones before the shell starts; shell-init.sh falls back for anything else.
sudo apt-get install -y locales > /dev/null
sudo sed -i -E 's/^# (en_(AU|CA|GB|IE|NZ|US)\.UTF-8 UTF-8)/\1/' /etc/locale.gen
sudo locale-gen > /dev/null
# macOS Terminal sends LC_CTYPE=UTF-8, a bare codeset with no locale behind
# it on Linux. Bash checks LC_CTYPE as it starts, before ~/.bashrc can run
# shell-init.sh, so that warning can only be prevented by a locale of that
# name. This is C.UTF-8 under the name macOS uses. It is written as a
# directory, not into the archive, because locale-gen deletes the archive
# each time it runs.
sudo localedef --no-archive -i C -f UTF-8 /usr/lib/locale/UTF-8

echo "==> Installing the shell locale fallback and welcome"
# Sourced from ~/.bashrc rather than run once here, so every new terminal
# gets the locale fix and the summary, not only the creation log.
if ! grep -qF '.devcontainer/shell-init.sh' ~/.bashrc; then
  printf '\n# Dev container shell setup: locale fallback and welcome.\nexport WORKSPACE_ROOT=%q\n[ -f "$WORKSPACE_ROOT/.devcontainer/shell-init.sh" ] && . "$WORKSPACE_ROOT/.devcontainer/shell-init.sh"\n' "$PWD" >> ~/.bashrc
fi

echo "==> Running npm install (triggers the full setup pipeline)"
# --loglevel=error: the root devDependencies are lint tooling that
# requires Node 22 (CI runs them there); installing them under the
# app's pinned Node 16 works fine but emits a wall of EBADENGINE
# warnings that drowns the real setup output on first run.
npm install --loglevel=error
