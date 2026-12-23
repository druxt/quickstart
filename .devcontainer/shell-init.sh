#!/usr/bin/env bash
# Sourced by ~/.bashrc inside the dev container. post-create.sh installs the
# line that sources it, so a fresh container gets both halves below.

# The host's locale arrives over SSH: OpenSSH sends LANG and LC_* by default,
# and DevPod's shell inherits them. When a value names a locale this image
# has not generated, every command warns "setlocale: cannot change locale"
# and manpath gives up. macOS is the usual case: Terminal sends
# LC_CTYPE=UTF-8, a bare codeset glibc has no locale for, often with LANG
# unset.
#
# Each variable is checked on its own, so an unsupported one goes and a
# supported one stays: a valid LC_ALL is kept whatever LANG says. If
# anything was dropped and LANG is not usable, LANG falls back to the
# image's C.UTF-8, which keeps UTF-8 working for whatever is left.
_qs_locale_norm() {
  # glibc matches the codeset, the part after the dot, without regard to
  # case or dashes, so "UTF-8" and "utf8" are the same. The language and
  # territory before it are matched exactly: `posix`, `c.utf8` and
  # `en_au.UTF-8` do not load, so they must not match here either.
  awk '{
    dot = index($0, ".")
    if (!dot) { print; next }
    rest = substr($0, dot + 1)
    at = index(rest, "@")
    codeset = at ? substr(rest, 1, at - 1) : rest
    codeset = tolower(codeset)
    gsub(/-/, "", codeset)
    print substr($0, 1, dot) codeset (at ? substr(rest, at) : "")
  }'
}
_qs_locales="$(locale -a 2>/dev/null | _qs_locale_norm)"
_qs_locale_ok() {
  case $1 in C | POSIX) return 0 ;; esac
  printf '%s\n' "$_qs_locales" | grep -qxF -- "$(printf '%s' "$1" | _qs_locale_norm)"
}
if [ -n "$_qs_locales" ]; then
  _qs_dropped=
  for _qs_var in LC_ALL LC_CTYPE LC_COLLATE LC_MESSAGES LC_MONETARY LC_NUMERIC LC_TIME \
    LC_ADDRESS LC_IDENTIFICATION LC_MEASUREMENT LC_NAME LC_PAPER LC_TELEPHONE LANG; do
    if [ -n "${!_qs_var:-}" ] && ! _qs_locale_ok "${!_qs_var}"; then
      unset "$_qs_var"
      _qs_dropped=1
    fi
  done
  if [ -n "$_qs_dropped" ] && [ -z "${LANG:-}" ]; then
    export LANG=C.UTF-8
  fi
fi
unset -f _qs_locale_norm _qs_locale_ok
unset _qs_locales _qs_dropped _qs_var

# The rest is for a person at a prompt.
case $- in *i*) ;; *) return 0 2>/dev/null || exit 0 ;; esac

backend="not started"
if [ -f "${WORKSPACE_ROOT:-$PWD}/.env" ]; then
  backend="$(sed -n 's/^BASE_URL=//p' "${WORKSPACE_ROOT:-$PWD}/.env" | head -1)"
  backend="${backend:-not started}"
fi

cat <<EOF

Druxt Quickstart
  Backend:  ${backend}
  Frontend: http://localhost:3000 once \`npm run dev\` is running

  npm run dev      Nuxt dev server against the backend
  npm run info     Backend details and versions
  npm run login    One-time Drupal login link
  npm run stop     Stop the backend
  make help        Everything else

EOF
