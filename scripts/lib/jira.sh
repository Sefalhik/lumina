# shellcheck shell=bash
# How this repository speaks to JIRA (LUMN-17, LUMN-81). Sourced, never run: jira-transition.sh moves an
# issue, jira-probe.sh tries the pipeline's token, jira-token-check.sh watches it.
#
# The credentials are those of the service account « Lumina Pipeline », and its token carries scopes:
# Atlassian accepts such a token through its gateway alone, never on the address of the site. Who it is,
# what it may do and how it is renewed: docs/jira-pipeline-identity.md.
#
# Before calling anything here, a script sets SUBJECT, what its messages are about, then runs jira_ready.

# The gateway, and the site behind it: an identifier, not a secret.
JIRA_BASE_URL=${JIRA_BASE_URL:-https://api.atlassian.com/ex/jira/ce1e33ab-e0ad-42ee-90b9-1712e6204310}
# A JIRA that does not answer must not hold the job: GitHub would let it wait six hours.
MAX_TIME=20

# What a failure exits with. A script that tells one kind from another sets it before the check.
FAILURE=1

# Usage: fail <what is wrong> [<hint>…]
fail() {
  printf 'Error: %s\n' "$1" >&2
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

# What a code other than the one expected means. Never a warning: a run that passes says it worked.
refuse_answer() {
  case "$CODE" in
    401 | 403)
      fail "JIRA refused the credentials for ${SUBJECT} (HTTP ${CODE})." \
        "JIRA_EMAIL and JIRA_API_TOKEN: expired, revoked, or without access to the project, or without the scope this needs."
      ;;
    404)
      fail "JIRA knows no issue ${SUBJECT}, or does not let these credentials see it (HTTP 404)." \
        "Check the key in the branch name and the title."
      ;;
    *)
      fail "JIRA answered HTTP ${CODE} for ${SUBJECT}."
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
