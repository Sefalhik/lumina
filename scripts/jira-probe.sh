#!/usr/bin/env bash
# Try the token the pipeline holds, for real, on an issue and a version kept for that (LUMN-81).
# Usage: bash scripts/jira-probe.sh
#        with JIRA_EMAIL and JIRA_API_TOKEN in the environment.
#
# A token cannot be judged from where it was made: it is written into GitHub by a person, and nobody
# reads it again. This asks JIRA instead, each time the token or its scopes change:
#   1. what the pipeline has to do is accepted: move an issue there and back, attach it to a version
#      and detach it, find it again among the issues of that version, create, rename and publish a version;
#   2. what it must never do is refused: delete an issue, delete a version, change the project;
#   3. what it did is signed by the service account, and by nobody else.
# Every write is read back: an answer that says yes is not the change.
#
# It leaves the issue where it found it, in the backlog and in no version, and its version archived.
# Interrupted halfway, the next run starts by putting them right. Nothing here prints the token.

set -euo pipefail

SCRIPTS=${BASH_SOURCE[0]%/*}
# shellcheck source=scripts/lib/jira.sh
source "$SCRIPTS/lib/jira.sh"

# The issue nobody works on, and the version that announces nothing.
ISSUE=LUMN-167
VERSION='Sonde du pipeline'
RENAMED='Sonde du pipeline, renommée'
ACCOUNT='Lumina Pipeline'
BACKLOG=10038
CANCELLED=10077
# An issue that does not exist: if the token could delete, JIRA would look for it and answer 404.
NO_SUCH_ISSUE=LUMN-999999999
# How long a count may be late, in seconds, before it is wrong.
PATIENCE=60

SUBJECT=$ISSUE
jira_ready

# Usage: expect_refused <what> <method> <path> [<json body>] — what the token must not be allowed to do.
expect_refused() {
  request "$2" "${API}$3" "${@:4}"
  if [[ "$CODE" != 401 && "$CODE" != 403 ]]; then
    fail "the token may ${1}: JIRA answered HTTP ${CODE}, and should have refused." \
      "Its scopes are wider than the pipeline needs: docs/jira-pipeline-identity.md."
  fi
  printf '✓ refused, as it should be: %s (HTTP %s).\n' "$1" "$CODE"
}

# Usage: attached — the ids of the versions the issue is in, one per line.
attached() {
  expect 200 GET "/issue/${ISSUE}?fields=fixVersions"
  jq -er '.fields.fixVersions | if type == "array" then [.[].id] | join(" ") else error("no list") end' "$BODY" 2>/dev/null ||
    fail "JIRA's answer for ${ISSUE} carries no list of versions this script reads."
}

# Usage: put_version <json body> <jq condition> <what it did>
put_version() {
  change_version "$VERSION_ID" "$@"
  printf '✓ version %s.\n' "$3"
}

# ── 1. An issue, there and back ─────────────────────────────────────────────────
expect 200 GET "/issue/${ISSUE}?fields=status"
if [[ "$(read_body '.fields.status.id | strings' 'status')" == "$CANCELLED" ]]; then
  bash "$SCRIPTS/jira-transition.sh" "$ISSUE" 17 "$BACKLOG"
fi
bash "$SCRIPTS/jira-transition.sh" "$ISSUE" 16 "$CANCELLED"
bash "$SCRIPTS/jira-transition.sh" "$ISSUE" 17 "$BACKLOG"

# ── 2. Who signed it ────────────────────────────────────────────────────────────
expect 200 GET "/issue/${ISSUE}?fields=status&expand=changelog"
AUTHOR=$(read_body '[.changelog.histories[] | select(any(.items[]; .field == "status"))] | max_by(.created) | .author.displayName | strings' 'history')
[[ "$AUTHOR" == "$ACCOUNT" ]] ||
  fail "the move is signed « ${AUTHOR} », not « ${ACCOUNT} »." "The token is not the service account's."
printf '✓ signed « %s ».\n' "$AUTHOR"

# ── 3. A version, from end to end ───────────────────────────────────────────────
expect 200 GET "/project/${PROJECT_ID}/versions"
VERSION_ID=$(jq -er --arg a "$VERSION" --arg b "$RENAMED" \
  'if type == "array" then [.[] | select(.name == $a or .name == $b) | .id] | first // "" else error("no list") end' "$BODY" 2>/dev/null) ||
  fail "JIRA's answer carries no list of versions this script reads."
if [[ -z "$VERSION_ID" ]]; then
  expect 201 POST /version "{\"projectId\":${PROJECT_ID},\"name\":\"${VERSION}\",\"description\":\"Version d'essai du pipeline (LUMN-81), ne pas toucher.\"}"
  VERSION_ID=$(read_body '.id | strings' 'version id')
  printf '✓ version created.\n'
fi
put_version "{\"name\":\"${VERSION}\",\"archived\":false,\"released\":false}" '.archived == false and .released == false' 'open'

expect 204 PUT "/issue/${ISSUE}" "{\"fields\":{\"fixVersions\":[{\"id\":\"${VERSION_ID}\"}]}}"
[[ "$(attached)" == "$VERSION_ID" ]] || fail "JIRA accepted the change, and ${ISSUE} is not in the version."
printf '✓ %s attached to it.\n' "$ISSUE"
# What released-issues.sh reads: the issues asked for by their key, one that does not exist included, then the count.
fetch_issues "$ISSUE" "$NO_SUCH_ISSUE"
FOUND=$(jq -r --arg id "$VERSION_ID" '[.issues[] | select(any(.fields.fixVersions[]; .id == $id)) | .key] | join(" ")' "$BODY")
[[ "$FOUND" == "$ISSUE" ]] || fail "${ISSUE} is in the version, and JIRA gives back « ${FOUND} »."
# The count comes from an index, late by a moment: asked within the second, it said none on 2026-12-30.
for ((waited = 0; waited <= PATIENCE; waited += 2)); do
  count_issues "$VERSION_ID"
  ((ISSUES != 1)) || break
  sleep 2
done
((ISSUES == 1)) || fail "JIRA counts ${ISSUES} issue(s) in the version after ${PATIENCE} seconds, and it holds ${ISSUE} alone."
printf '✓ %s found in it, and counted after %s second(s).\n' "$ISSUE" "$waited"
expect 204 PUT "/issue/${ISSUE}" '{"fields":{"fixVersions":[]}}'
[[ -z "$(attached)" ]] || fail "JIRA accepted the change, and ${ISSUE} is still in a version."
printf '✓ %s detached from it.\n' "$ISSUE"

put_version "{\"name\":\"${RENAMED}\"}" ".name == \"${RENAMED}\"" 'renamed'
# As released-issues.sh does it.
TODAY=$(TZ=Europe/Paris date +%F)
release_version "$VERSION_ID" "$TODAY"
printf '✓ version released, on %s.\n' "$TODAY"

# ── 4. What it must not be able to do ───────────────────────────────────────────
# The account is an administrator of Jira, for want of a smaller right on the free plan: its token is what
# holds it. Each of these would do nothing, or undo nothing but the probe's own version, if it went through.
expect_refused 'delete an issue' DELETE "/issue/${NO_SUCH_ISSUE}"
expect_refused 'delete a version' DELETE "/version/${VERSION_ID}"
expect_refused 'change the project' PUT "/project/${PROJECT_ID}" '{}'

put_version "{\"name\":\"${VERSION}\",\"released\":false,\"archived\":true}" ".name == \"${VERSION}\" and .archived == true" 'put away'
printf 'The token does what the pipeline needs, and no more.\n'
