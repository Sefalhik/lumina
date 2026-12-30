# shellcheck shell=bash
# How this repository speaks to JIRA (LUMN-17, LUMN-81). Sourced, never run: jira-transition.sh moves an
# issue, released-issues.sh those of a version, jira-probe.sh tries the pipeline's token, jira-token-check.sh
# watches it.
#
# The credentials are those of the service account « Lumina Pipeline », and its token carries scopes:
# Atlassian accepts such a token through its gateway alone, never on the address of the site. Who it is,
# what it may do and how it is renewed: docs/jira-pipeline-identity.md.
#
# Before calling anything here, a script sets SUBJECT, what its messages are about, then runs jira_ready.

# The gateway, and the site behind it: an identifier, not a secret.
JIRA_BASE_URL=${JIRA_BASE_URL:-https://api.atlassian.com/ex/jira/ce1e33ab-e0ad-42ee-90b9-1712e6204310}
PROJECT_ID=10033
# A JIRA that does not answer must not hold the job: GitHub would let it wait six hours.
MAX_TIME=20

# What a failure exits with. A script that tells one kind from another sets it before the check.
FAILURE=1

# Usage: fail <what is wrong> [<hint>…] — on the page of the run as well, when GitHub runs it.
fail() {
  printf 'Error: %s\n' "$1" >&2
  [[ -z "${GITHUB_ACTIONS:-}" ]] || printf '::error title=JIRA::%s\n' "$1" >&2
  shift
  for hint in "$@"; do
    printf '  → %s\n' "$hint" >&2
  done
  exit "$FAILURE"
}

# Everything a request needs, checked before the first one. Sets API and BODY.
jira_ready() {
  # A missing secret was the defect of 2026-06-07: said before any request, by name.
  for setting in JIRA_EMAIL JIRA_API_TOKEN; do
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
  API="${JIRA_BASE_URL%/}/rest/api/3"
  BODY=$(mktemp)
  trap 'rm -f "$BODY"' EXIT
}

# Usage: request <method> <url> [<json body>] — sets CODE, writes the answer to $BODY.
request() {
  local -a args=(-sS --max-time "$MAX_TIME" -o "$BODY" -w '%{http_code}' -X "$1"
    -u "${JIRA_EMAIL}:${JIRA_API_TOKEN}" -H 'Accept: application/json')
  if [[ $# -eq 3 ]]; then
    args+=(-H 'Content-Type: application/json' --data "$3")
  fi
  if ! CODE=$(curl "${args[@]}" "$2" 2>/dev/null); then
    fail "JIRA could not be reached for ${SUBJECT}." "No answer within ${MAX_TIME} seconds, or no connection to ${JIRA_BASE_URL}."
  fi
}

# What JIRA says of a refusal, in its own words. They come in three shapes, seen on 2026-12-30: an object, a bare list,
# and the gateway's own. Nothing, when it is a page, or empty. On one line: a second one could pass for a command.
words_of_jira() {
  jq -r '[if type == "array" then .[] elif type == "object" then
      (.errorMessages // [])[], ((.errors // {}) | to_entries[] | "\(.key): \(.value)"), .message
    else empty end | strings] | .[0:3] | join(" ") | gsub("[[:cntrl:]]+"; " ")' "$BODY" 2>/dev/null || true
}

# What a code other than the one expected means. Never a warning: a run that passes says it worked.
refuse_answer() {
  local words
  words=$(words_of_jira)
  case "$CODE" in
    401 | 403)
      fail "JIRA refused the credentials for ${SUBJECT} (HTTP ${CODE})." \
        "JIRA_EMAIL and JIRA_API_TOKEN: expired, revoked, or without access to the project, or without the scope this needs." \
        "JIRA says: ${words:-nothing}"
      ;;
    404)
      fail "JIRA knows no issue ${SUBJECT}, or does not let these credentials see it (HTTP 404)." \
        "Check the key in the branch name and the title." \
        "JIRA says: ${words:-nothing}"
      ;;
    429)
      fail "JIRA is asked too much, too fast, and refuses to go on with ${SUBJECT} (HTTP 429)." "Wait a minute, and start again."
      ;;
    *)
      fail "JIRA answered HTTP ${CODE} for ${SUBJECT}${words:+: ${words%.}}."
      ;;
  esac
}

# Usage: read_body [jq options…] <jq filter> <what it is> — prints the value, or fails when there
# is none to read. Every filter ends in `strings`: a null, a number or an object prints nothing.
read_body() {
  local what=${*: -1} value
  if ! value=$(jq -r "${@:1:$#-1}" "$BODY" 2>/dev/null) || [[ -z "$value" ]]; then
    fail "JIRA's answer for ${SUBJECT} carries no ${what} this script reads."
  fi
  printf '%s' "$value"
}

# Usage: expect <code> <method> <path> [<json body>] — the request, and the only answer that will do.
expect() {
  local wanted=$1
  shift
  request "$1" "${API}$2" "${@:3}"
  [[ "$CODE" == "$wanted" ]] && return
  # JIRA does not say "you may not": to whom may not manage the versions of a project, it answers that
  # there is nothing there (404), or that the request is wrong (400).
  if [[ "$2" == */version* && ("$CODE" == 404 || "$CODE" == 400) ]]; then
    fail "JIRA answered HTTP ${CODE} to ${1} ${2}: the account may not manage the versions of the project." \
      "It has to be in the group of the Jira administrators: docs/jira-pipeline-identity.md."
  fi
  refuse_answer
}

# Usage: change_version <id> <json body> <jq condition> <what it did> — writes the version, reads it back.
change_version() {
  expect 200 PUT "/version/$1" "$2"
  expect 200 GET "/version/$1"
  jq -e "$3" "$BODY" >/dev/null 2>&1 || fail "JIRA accepted the change, and the version is as it was: not ${4}."
}

# Usage: release_version <id> <day, YYYY-MM-DD>
release_version() {
  change_version "$1" "{\"released\":true,\"releaseDate\":\"$2\"}" ".released == true and .releaseDate == \"$2\"" 'released'
}

# Usage: count_issues <version id> — sets ISSUES, how many JIRA holds in that version.
count_issues() {
  expect 200 GET "/version/$1/unresolvedIssueCount"
  ISSUES=$(jq -er '.issuesCount | numbers' "$BODY" 2>/dev/null) ||
    fail "JIRA's answer for ${SUBJECT} carries no number of issues this script reads."
}

# Usage: fetch_issues <key>… — a hundred at the most, in one request. The answer is in $BODY, without the keys
# JIRA does not hold; those it holds and could not give back are listed apart, under the same 200. A search by version would ask for a wider token: docs/jira-pipeline-identity.md.
fetch_issues() {
  expect 200 POST /issue/bulkfetch "$(jq -cn \
    '{issueIdsOrKeys: $ARGS.positional, fields: ["status", "resolution", "fixVersions"]}' --args "$@")"
  jq -e '.issues | type == "array"' "$BODY" >/dev/null 2>&1 ||
    fail "JIRA's answer for ${SUBJECT} carries no list of issues this script reads."
  jq -e '(.issueErrors // []) | length == 0' "$BODY" >/dev/null 2>&1 ||
    fail "JIRA could not give back every issue it was asked for: $(jq -c '.issueErrors' "$BODY")."
}
