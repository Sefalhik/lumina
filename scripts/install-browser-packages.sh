#!/usr/bin/env bash
# Install the system packages a Playwright browser lacks, on a CI machine, whatever mood its mirror is in.
# Usage: bash scripts/install-browser-packages.sh <browser>
#
# The machines of GitHub take their packages from a mirror of Ubuntu's, usually in a few seconds. Now and then
# one of them gets a few kilobytes a second, and nothing gives up: apt only does when a server is silent. On
# 2026-12-28, four browser jobs waited five minutes for it, were cut, and not one test had run.
#
# `playwright install-deps` does it all in one go, and cutting it while it installs leaves broken packages. So
# the work is done in two parts:
#   1. receive the packages. This depends on the network: it has a limit, and is tried again, on the other
#      mirrors. Cut there, nothing is damaged, and what was received is kept;
#   2. install what was received, without the network, and without ever being cut.
# Then Playwright is asked what is still missing: nothing, or this fails.
#
# Only for a browser that lacks some: docs/testing/playwright-environments.md says which, why, and how this was
# tried on a real apt.

set -euo pipefail

ATTEMPTS=3
# For each command that uses the network: a few seconds when the mirror is well.
LIMIT=40
GRACE=5
PAUSE=5
# Another program may be installing something: waited for, rather than failed on. Receiving takes the lock too.
LOCK_WAIT=30
MIRRORS=${APT_MIRRORS:-/etc/apt/apt-mirrors.txt}
SLOW=azure.archive.ubuntu.com
APT=(apt-get --yes --no-install-recommends -o "DPkg::Lock::Timeout=${LOCK_WAIT}")

fail() {
  printf '::error title=System packages::%s\n' "$1"
  exit 1
}

if [[ $# -ne 1 || -z "$1" ]]; then
  fail 'Usage: bash scripts/install-browser-packages.sh <browser>'
fi
BROWSER=$1

# Sets PACKAGES to what the browser lacks. Playwright says it in words. An answer that says neither "nothing" nor
# what is refused, never read as "nothing": it is what comes when the lists of packages are empty.
find_missing() {
  local said
  PACKAGES=()
  if said=$(npx playwright install-deps --dry-run "$BROWSER" 2>&1); then
    [[ "$said" == *'All system dependencies are installed.'* ]] && return
  else
    mapfile -t PACKAGES < <(sed -nE 's/^  ([a-z0-9][a-z0-9.+:-]*)$/\1/p' <<< "$said")
    ((${#PACKAGES[@]} > 0)) && return
  fi
  WHY="Playwright does not say what ${BROWSER} lacks: ${said//$'\n'/ }"
  return 1
}

# Usage: bounded <apt-get arguments…>
bounded() {
  local status=0
  sudo timeout --kill-after="$GRACE" "$LIMIT" "${APT[@]}" "$@" || status=$?
  WHY="apt-get $1 ended with status ${status} (124: cut after ${LIMIT} seconds)"
  return "$status"
}

# The lists first, each time: those of the machine are weeks old, and name packages the mirrors no longer have.
# `update` answers that all is well even when no mirror did: the packages are the proof.
receive() {
  bounded update || return
  find_missing || return
  ((${#PACKAGES[@]} == 0)) || bounded install --download-only "${PACKAGES[@]}"
}

for ((attempt = 1; ; attempt++)); do
  if receive; then
    break
  fi
  if ((attempt == ATTEMPTS)); then
    fail "Tried ${ATTEMPTS} times. The last: ${WHY}."
  fi
  # On the page of the run: a second chance that works must not hide that it is needed more and more.
  printf '::warning title=System packages::Attempt %s of %s: %s.\n' "$attempt" "$ATTEMPTS" "$WHY"
  # The list names several mirrors, the slow one first. Without a list, or another in it, it keeps its own.
  if grep -sv "$SLOW" "$MIRRORS" | grep -q '^http'; then
    sudo sed -i "/$SLOW/d" "$MIRRORS"
  fi
  sleep "$PAUSE"
done

if ((${#PACKAGES[@]} > 0)); then
  sudo env DEBIAN_FRONTEND=noninteractive "${APT[@]}" install --no-download "${PACKAGES[@]}"
  find_missing || fail "$WHY"
  ((${#PACKAGES[@]} == 0)) || fail "${BROWSER} still lacks: ${PACKAGES[*]}"
fi
printf '%s has all the system packages it needs.\n' "$BROWSER"
