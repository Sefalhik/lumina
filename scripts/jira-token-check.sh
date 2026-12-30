#!/usr/bin/env bash
# Say that the pipeline's JIRA token is about to expire, or no longer answers, before a merge finds out (LUMN-81).
# Usage: bash scripts/jira-token-check.sh <expiry date, YYYY-MM-DD>
#        with JIRA_EMAIL and JIRA_API_TOKEN in the environment.
#
# Atlassian gives a token a year at most, and never tells its bearer when it ends: the date is written in a
# variable of the repository by whoever makes the token. It fails from thirty days before, every day: long
# enough to renew it on a quiet one. How: docs/jira-pipeline-identity.md.

set -euo pipefail

# shellcheck source=scripts/lib/jira.sh
source "${BASH_SOURCE[0]%/*}/lib/jira.sh"

NOTICE_DAYS=30
RENEW='Renew it: docs/jira-pipeline-identity.md.'
DIGIT='[0123456789]'

EXPIRES=${1:-}
if [[ ! "$EXPIRES" =~ ^${DIGIT}{4}-${DIGIT}{2}-${DIGIT}{2}$ ]] || ! END=$(date -u -d "$EXPIRES" +%s 2>/dev/null); then
  fail "'${EXPIRES}' is not the date the token expires." \
    "The variable JIRA_PIPELINE_TOKEN_EXPIRES of this repository, written YYYY-MM-DD."
fi
DAYS=$(((END - $(date -u +%s)) / 86400))
if ((DAYS < NOTICE_DAYS)); then
  fail "the JIRA token expires on ${EXPIRES}: ${DAYS} days left." "$RENEW"
fi

# The date is what a person wrote: the token itself is asked too.
SUBJECT='the project'
jira_ready
request GET "${API}/project/${PROJECT_ID}/versions"
[[ "$CODE" == 200 ]] || refuse_answer
printf '✓ the JIRA token answers, and expires on %s: %s days left.\n' "$EXPIRES" "$DAYS"
