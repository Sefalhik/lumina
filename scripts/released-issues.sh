#!/usr/bin/env bash
# Move to « En production » the JIRA issues of a version production was seen serving, then release it (LUMN-252).
# Usage: bash scripts/released-issues.sh <version, like 2026.12.1>
#        in a clone that holds the whole history and its tags, with JIRA_EMAIL and JIRA_API_TOKEN in the environment.
#
# Run once the probes are green, and only then: .github/workflows/production.yml. A site that serves a version
# serves every version before it: their issues move as well, which catches up with those released by hand.
#
# The issues are those JIRA holds in a version, not those its commits name: the two lists differ. The whole project is
# read, and nothing moves unless it gives exactly as many as JIRA counts: none is ever left behind in silence.
#
# Everything is read again before a version is released: a transition that no longer closes the issues it moves
# would leave them green on the board and open in every report. Started again, it finishes what was not.
#
# How it is used: docs/deployment/production.md.

set -euo pipefail

SCRIPTS=${BASH_SOURCE[0]%/*}
# shellcheck source=scripts/lib/jira.sh
source "$SCRIPTS/lib/jira.sh"
# shellcheck source=scripts/lib/issue-moves.sh
source "$SCRIPTS/lib/issue-moves.sh"

TITLE='JIRA — production'
UNFINISHED='What has moved stays, and no version was released'
# « Mettre en production », and « En production » where it leads: docs/jira-workflow-reference.md.
TRANSITION=7
TARGET=10043
# How many issues JIRA gives back in one request.
BATCH=100

trap finish EXIT
COMMIT=$(GITHUB_ACTIONS='' bash "$SCRIPTS/version-commit.sh" "$@" 2>&1) || fail "${COMMIT#Error: }"
VERSION=$1
printf '### %s\n\n' "$TITLE" >> "$SUMMARY"

# ── 1. The versions this commit contains, and what JIRA holds of them ───────────
# A tag of this repository is a version, and nothing else (LUMN-76).
CONTAINED=$(git tag --merged "$COMMIT" --sort=version:refname) || fail 'git cannot list the versions: is the whole history here?'
mapfile -t VERSIONS <<< "$CONTAINED"

SUBJECT="version ${VERSION}"
jira_ready
trap finish EXIT
expect 200 GET "/project/${PROJECT_ID}/versions"
KNOWN=$(jq -ec 'if type == "array" then map({key: .name, value: {id, released}}) | from_entries else error("no list") end' "$BODY" 2>/dev/null) ||
  fail "JIRA's answer carries no list of versions this script reads."
TOTAL=0
IDS=()
for version in "${VERSIONS[@]}"; do
  id=$(jq -r --arg name "$version" '.[$name].id // ""' <<< "$KNOWN")
  [[ -n "$id" ]] || fail "JIRA has no version ${version}: create it, attach its issues, then start this job again."
  count_issues "$id"
  # Attached by hand until LUMN-77: forgotten is likelier than a version that delivers nothing.
  ((ISSUES > 0)) || fail "JIRA holds no issue in version ${version}: attach them, then start this job again."
  IDS+=("$id")
  TOTAL=$((TOTAL + ISSUES))
done

# Reads every issue of these versions, and sets two lists of keys: TO_MOVE, not in production yet, and UNRESOLVED, in
# production and not closed. By the hundred, from the first issue of the project to a hundred keys that name none.
# Stopping once enough are found would trust the count, which may be late by an issue: that one would never be seen.
read_issues() {
  local first=1 found=0 keys lines held key status resolution
  TO_MOVE=()
  UNRESOLVED=()
  while true; do
    mapfile -t keys < <(seq -f 'LUMN-%.0f' "$first" $((first + BATCH - 1)))
    fetch_issues "${keys[@]}"
    [[ "$(jq '.issues | length' "$BODY")" != 0 ]] || break
    # An issue held by two of these versions was counted twice.
    lines=$(jq -r --args '.issues | sort_by(.key | split("-")[1] | tonumber) | .[]
      | ([(.fields.fixVersions // [])[].id | select(IN($ARGS.positional[]))] | length) as $held | select($held > 0)
      | "\($held) \(.key) \(.fields.status.id) \(.fields.resolution.id // "none")"' "${IDS[@]}" < "$BODY" 2>/dev/null) ||
      fail "JIRA's answer for ${SUBJECT} carries an issue this script cannot read."
    while read -r held key status resolution; do
      [[ -n "$key" ]] || continue
      found=$((found + held))
      if [[ "$status" != "$TARGET" ]]; then
        TO_MOVE+=("$key")
      elif [[ "$resolution" == none ]]; then
        UNRESOLVED+=("$key")
      fi
    done <<< "$lines"
    first=$((first + BATCH))
  done
  ((found == TOTAL)) ||
    fail "JIRA counts ${TOTAL} issue(s) in these versions, and gives back ${found}. ${UNFINISHED}: start this job again in a minute."
}

# ── 2. The moves ────────────────────────────────────────────────────────────────
read_issues
printf 'Production serves %s: %s issue(s), %s to move.\n' "${VERSIONS[*]}" "$TOTAL" "${#TO_MOVE[@]}" | tee -a "$SUMMARY"
move_issues "$TRANSITION" "$TARGET" "${TO_MOVE[@]}"
stop_on_problems

# ── 3. What it gave ─────────────────────────────────────────────────────────────
read_issues
for key in "${TO_MOVE[@]}"; do
  PROBLEMS+=("${key} was moved, and is not in production.")
done
for key in "${UNRESOLVED[@]}"; do
  PROBLEMS+=("${key} is in production, and still open: transition ${TRANSITION} has to set a resolution.")
done
stop_on_problems

# ── 4. The versions ─────────────────────────────────────────────────────────────
for index in "${!VERSIONS[@]}"; do
  version=${VERSIONS[index]}
  # Released already, by hand or by an earlier run: it keeps its date.
  if [[ "$(jq -r --arg name "$version" '.[$name].released' <<< "$KNOWN")" == true ]]; then
    printf 'Version %s is released already.\n' "$version" | tee -a "$SUMMARY"
    continue
  fi
  today=$(TZ=Europe/Paris date +%F)
  release_version "${IDS[index]}" "$today"
  printf 'Version %s is released, on %s.\n' "$version" "$today" | tee -a "$SUMMARY"
done
