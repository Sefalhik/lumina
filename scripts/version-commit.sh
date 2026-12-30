#!/usr/bin/env bash
# Say which commit a version is: the one its tag was set on (LUMN-252).
# Usage: bash scripts/version-commit.sh <version, like 2026.12.1>
#        in a clone that holds the tags.
#
# A version is asked for by a person who types it. What it means is read here, in a tag nobody can move, and never
# in what was typed: a branch, a SHA or a misprint is refused.

set -euo pipefail

DIGIT='[0123456789]'
VERSION_PATTERN="^${DIGIT}{4}\.(0[123456789]|1[012])\.(0|[123456789]${DIGIT}*)$"

fail() {
  printf 'Error: %s\n' "$1" >&2
  [[ -z "${GITHUB_ACTIONS:-}" ]] || printf '::error title=Version::%s\n' "$1" >&2
  exit 1
}

if [[ $# -ne 1 || ! "$1" =~ $VERSION_PATTERN ]]; then
  # On one line, whatever was typed.
  fail "'${*//[[:cntrl:]]/ }' is not a version: one is written like 2026.12.1."
fi
git rev-parse --verify --quiet "refs/tags/$1^{commit}" ||
  fail "no version $1 was ever cut: this repository has no such tag."
