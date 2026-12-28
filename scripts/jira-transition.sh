#!/usr/bin/env bash
# Move one JIRA issue through one transition, knowing where it stands first (LUMN-17).
# Usage: bash scripts/jira-transition.sh <issue key> <transition id> <status id it leads to>
#        with JIRA_EMAIL and JIRA_API_TOKEN in the environment.
#
# Until LUMN-17 the workflow posted the transition blind, and put every answer but 204 in one
# warning that left the run green — on 2026-06-07 a missing secret went unseen for two months.
# This reads before it acts:
#   1. the issue is already in the status the transition leads to → nothing to do, exit 0
#   2. the transition is available from where it stands            → applied; 204 or exit 1
#   3. it is not                                                   → exit 2, naming the status read
# Every other answer — 401, 403, 5xx, no answer, an answer it cannot read — is exit 1, said on stderr;
# 404 is exit 2. The two tell JIRA from the issue: after a 1 nothing can be asked, after a 2 the next
# issue can (LUMN-53). Nothing here supposes where the issue was: only what JIRA said is reported.
#
# It knows nothing of pull requests: scripts/deployed-issues.sh moves the issues of a deployment with it.
# Transition and status ids: docs/jira-workflow-reference.md.

set -euo pipefail

# shellcheck source=scripts/lib/jira.sh
source "${BASH_SOURCE[0]%/*}/lib/jira.sh"

# Every character is listed rather than given as a range: in a UTF-8 locale bash reads ranges by
# collation, and `0-9` then matches the digits of other scripts.
DIGIT='[0123456789]'
UPPER='[ABCDEFGHIJKLMNOPQRSTUVWXYZ]'
KEY_PATTERN="^${UPPER}(${UPPER}|${DIGIT})+-[123456789]${DIGIT}*$"
ID_PATTERN="^[123456789]${DIGIT}*$"
USAGE="Usage: bash scripts/jira-transition.sh <issue key> <transition id> <status id it leads to>"

if [[ $# -ne 3 ]]; then
  fail "expected three arguments, got $#." "$USAGE"
fi
KEY=$1
TRANSITION=$2
TARGET=$3
if [[ ! "$KEY" =~ $KEY_PATTERN ]]; then
  fail "'${KEY}' is not an issue key." "Expected one like LUMN-17."
fi
if [[ ! "$TRANSITION" =~ $ID_PATTERN ]]; then
  fail "'${TRANSITION}' is not a transition id." "$USAGE"
fi
if [[ ! "$TARGET" =~ $ID_PATTERN ]]; then
  fail "'${TARGET}' is not a status id." "$USAGE"
fi

SUBJECT=$KEY
jira_ready
ISSUE_URL="${API}/issue/${KEY}"

# ── 1. Where it stands ──────────────────────────────────────────────────────────
request GET "${ISSUE_URL}?fields=status"
[[ "$CODE" != 404 ]] || FAILURE=2
[[ "$CODE" == 200 ]] || refuse_answer
STATUS_ID=$(read_body '.fields.status.id | strings' 'status')
STATUS_NAME=$(read_body '.fields.status.name | strings' 'status name')
if [[ "$STATUS_ID" == "$TARGET" ]]; then
  printf '✓ %s is already in %s: nothing to do.\n' "$KEY" "$STATUS_NAME"
  exit 0
fi

# ── 2. What it can become from there ────────────────────────────────────────────
request GET "${ISSUE_URL}/transitions"
[[ "$CODE" == 200 ]] || refuse_answer
# A list that is not there is not an empty one: it is an answer this script cannot read.
# -e: an empty answer gives jq nothing to print, and that is a failure, not an empty list.
OFFERED=$(jq -er --arg id "$TRANSITION" \
  'if (.transitions | type) != "array" then error("no list") else
     [.transitions[] | select(.id == $id)] | first | if . == null then "" else (.to.id // "") end
   end' "$BODY" 2>/dev/null) || fail "JIRA's answer for ${KEY} carries no list of transitions this script reads."
if [[ -z "$OFFERED" ]]; then
  FAILURE=2
  fail "${KEY} is in ${STATUS_NAME}: transition ${TRANSITION} is not available from there." \
    "JIRA and GitHub disagree on where the issue stands: set it right by hand."
fi
if [[ "$OFFERED" != "$TARGET" ]]; then
  fail "transition ${TRANSITION} leads ${KEY} to status ${OFFERED}, not to ${TARGET}." \
    "The workflow and docs/jira-workflow-reference.md disagree: one of them is wrong."
fi
TARGET_NAME=$(read_body --arg id "$TRANSITION" '.transitions[] | select(.id == $id) | .to.name | strings' 'name for the status it leads to')

# ── 3. The move ─────────────────────────────────────────────────────────────────
request POST "${ISSUE_URL}/transitions" "{\"transition\":{\"id\":\"${TRANSITION}\"}}"
[[ "$CODE" == 204 ]] || refuse_answer
printf '✓ %s: %s → %s (transition %s).\n' "$KEY" "$STATUS_NAME" "$TARGET_NAME" "$TRANSITION"
