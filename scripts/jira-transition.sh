#!/usr/bin/env bash
# Move one JIRA issue through one transition, knowing where it stands first (LUMN-17).
# Usage: bash scripts/jira-transition.sh <issue key> <transition id> <status id it leads to>
#        with JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN in the environment.
#
# Until LUMN-17 the workflow posted the transition blind, and put every answer but 204 in one
# warning that left the run green — on 2026-06-07 a missing secret went unseen for two months.
# This reads before it acts:
#   1. the issue is already in the status the transition leads to → nothing to do, exit 0
#   2. the transition is available from where it stands            → applied; 204 or exit 1
#   3. it is not                                                   → exit 1, naming the status read
# Every other answer — 401, 403, 404, 5xx, no answer, an answer it cannot read — is exit 1, said on
# stderr. Nothing here supposes where the issue was: only what JIRA said is reported.
#
# It knows nothing of pull requests: LUMN-53 moves the issues of a deployment with it.
# Transition and status ids: docs/jira-workflow-reference.md.

set -euo pipefail

# Usage: fail <what is wrong> [<hint>…]
fail() {
  printf 'Error: %s\n' "$1" >&2
  shift
  for hint in "$@"; do
    printf '  → %s\n' "$hint" >&2
  done
  exit 1
}

# Every character is listed rather than given as a range: in a UTF-8 locale bash reads ranges by
# collation, and `0-9` then matches the digits of other scripts.
DIGIT='[0123456789]'
UPPER='[ABCDEFGHIJKLMNOPQRSTUVWXYZ]'
KEY_PATTERN="^${UPPER}(${UPPER}|${DIGIT})+-[123456789]${DIGIT}*$"
ID_PATTERN="^[123456789]${DIGIT}*$"
# A JIRA that does not answer must not hold the job: GitHub would let it wait six hours.
MAX_TIME=20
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

# A missing secret was the defect of 2026-06-07: said before any request, by name.
for setting in JIRA_BASE_URL JIRA_EMAIL JIRA_API_TOKEN; do
  if [[ -z "${!setting:-}" ]]; then
    fail "${setting} is empty: the JIRA secrets of this repository are not all set." \
      "Settings → Secrets and variables → Actions."
  fi
done
# The credentials travel with every request: never over plain HTTP.
if [[ "$JIRA_BASE_URL" != https://* ]]; then
  fail "JIRA_BASE_URL is not an https:// address." "The credentials would travel in clear."
fi
for tool in curl jq; do
  command -v "$tool" >/dev/null 2>&1 || fail "${tool} is not installed."
done

BODY=$(mktemp)
trap 'rm -f "$BODY"' EXIT
ISSUE_URL="${JIRA_BASE_URL%/}/rest/api/3/issue/${KEY}"

# Usage: request <method> <url> [<json body>] — sets CODE, writes the answer to $BODY.
request() {
  local -a args=(-sS --max-time "$MAX_TIME" -o "$BODY" -w '%{http_code}' -X "$1"
    -u "${JIRA_EMAIL}:${JIRA_API_TOKEN}" -H 'Accept: application/json')
  if [[ $# -eq 3 ]]; then
    args+=(-H 'Content-Type: application/json' --data "$3")
  fi
  if ! CODE=$(curl "${args[@]}" "$2" 2>/dev/null); then
    fail "JIRA could not be reached for ${KEY}." "No answer within ${MAX_TIME} seconds, or no connection to ${JIRA_BASE_URL}."
  fi
}

# What a code other than the one expected means. Never a warning: a run that passes says it worked.
refuse_answer() {
  case "$CODE" in
    401 | 403)
      fail "JIRA refused the credentials for ${KEY} (HTTP ${CODE})." \
        "JIRA_EMAIL and JIRA_API_TOKEN: expired, revoked, or without access to the project."
      ;;
    404)
      fail "JIRA knows no issue ${KEY}, or does not let these credentials see it (HTTP 404)." \
        "Check the key in the branch name and the title."
      ;;
    *)
      fail "JIRA answered HTTP ${CODE} for ${KEY}."
      ;;
  esac
}

# Usage: read_body [jq options…] <jq filter> <what it is> — prints the value, or fails when there
# is none to read. Every filter ends in `strings`: a null, a number or an object prints nothing.
read_body() {
  local what=${*: -1} value
  if ! value=$(jq -r "${@:1:$#-1}" "$BODY" 2>/dev/null) || [[ -z "$value" ]]; then
    fail "JIRA's answer for ${KEY} carries no ${what} this script reads."
  fi
  printf '%s' "$value"
}

# ── 1. Where it stands ──────────────────────────────────────────────────────────
request GET "${ISSUE_URL}?fields=status"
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
  fail "${KEY} is in ${STATUS_NAME}: transition ${TRANSITION} is not available from there." \
    "JIRA and this pull request disagree on where the issue stands: set one of them right by hand."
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
