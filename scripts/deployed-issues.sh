#!/usr/bin/env bash
# Move to « En préproduction » the JIRA issues a verified deployment delivers (LUMN-53).
# Usage: bash scripts/deployed-issues.sh <full SHA of the commit deployed>
#        in a clone that holds the whole history, with JIRA_EMAIL and JIRA_API_TOKEN in the environment.
#
# Run once the probes are green, and only then: .github/workflows/deploy.yml. What a deployment delivers is
# every commit since the last one that was verified, which refs/deploy/preprod-verified names on origin. That
# marker is written here and nowhere else, once every issue has moved.
#
# So nothing is ever lost: a JIRA that does not answer, an issue that stands elsewhere, and the marker stays;
# the next run, or this one started again, takes the same commits. Issues already moved are left alone.
#
# The key of an issue is read at the head of a commit's title, `[LUMN-12] …`, and nowhere else: a body names
# other issues, some never started (49 keys against 36, measured on 2026-12-12).
#
# How it is used, and moving the marker by hand: docs/deployment/continuous.md.

set -euo pipefail

MARKER=refs/deploy/preprod-verified
# « Déployer », and « En préproduction » where it leads: docs/jira-workflow-reference.md.
TRANSITION=6
TARGET=10042
# What jira-transition.sh answers when the matter is this issue and not JIRA.
STANDS_ELSEWHERE=2

# Every character is listed: what a range covers depends on the locale.
KEY_PATTERN='^\[(LUMN-[123456789][0123456789]*)\] '
# Meant as a key, and not one: said, never passed over.
ALMOST_A_KEY='^[^[:alnum:]]*lumn'

SCRIPTS=${BASH_SOURCE[0]%/*}
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}

# Usage: say_wrong <what> — on the page of the run, twice: as an annotation, and in the list.
say_wrong() {
  printf '::error title=JIRA — preprod::%s\n' "$1"
  printf -- '- ❌ %s\n' "$1" >> "$SUMMARY"
}

fail() {
  say_wrong "$1"
  exit 1
}

# Usage: is_ancestor <commit> <commit> — git answers 0 for yes, 1 for no, and anything else when it cannot
# tell, which is not a no.
is_ancestor() {
  local status=0
  git merge-base --is-ancestor "$1" "$2" 2> /dev/null || status=$?
  ((status < 2)) || fail "git cannot compare $1 with $2: is the whole history here?"
  return "$status"
}

# git gives back the full SHA of a commit it holds: nothing else is equal to it, a branch or a short SHA included.
if [[ $# -ne 1 || -z "$1" || "$(git rev-parse --verify --quiet "$1^{commit}")" != "$1" ]]; then
  fail 'Usage: bash scripts/deployed-issues.sh <full SHA of the commit deployed>'
fi
DEPLOYED=$1
printf '### JIRA — preprod\n\n' >> "$SUMMARY"

# ── 1. What this deployment delivers ────────────────────────────────────────────
VERIFIED=$(git ls-remote origin "$MARKER") || fail "origin could not be asked for ${MARKER}."
VERIFIED=${VERIFIED%%[[:space:]]*}
# Never read as "from the beginning": every issue of the project would move.
[[ -n "$VERIFIED" ]] || fail "${MARKER} does not exist: put it on the last commit whose issues have moved."

if is_ancestor "$DEPLOYED" "$VERIFIED"; then
  printf 'Every issue up to %s has moved already: nothing to do.\n' "${VERIFIED:0:7}" | tee -a "$SUMMARY"
  exit 0
fi
is_ancestor "$VERIFIED" "$DEPLOYED" || fail "${MARKER} is on ${VERIFIED:0:7}, which ${DEPLOYED:0:7} does not come from."

KEYS=()
PROBLEMS=()
declare -A SEEN=()
TITLES=$(git log --reverse --format='%h %s' "${VERIFIED}..${DEPLOYED}")
while read -r commit title; do
  if [[ "$title" =~ $KEY_PATTERN ]]; then
    key=${BASH_REMATCH[1]}
    [[ -n "${SEEN[$key]:-}" ]] || KEYS+=("$key")
    SEEN[$key]=1
  elif [[ "${title,,}" =~ $ALMOST_A_KEY ]]; then
    PROBLEMS+=("${commit}: no key can be read in « ${title} ».")
  fi
done <<< "$TITLES"
printf '%s..%s delivers %s issue(s).\n' "${VERIFIED:0:7}" "${DEPLOYED:0:7}" "${#KEYS[@]}" | tee -a "$SUMMARY"

# ── 2. The moves ────────────────────────────────────────────────────────────────
for key in "${KEYS[@]}"; do
  status=0
  answer=$(bash "${SCRIPTS}/jira-transition.sh" "$key" "$TRANSITION" "$TARGET" 2>&1) || status=$?
  printf '%s\n' "$answer"
  said=${answer%%$'\n'*}
  said=${said#Error: }
  case "$status" in
    0) printf -- '- %s\n' "$said" >> "$SUMMARY" ;;
    # Named with the others: one run says everything there is to set right.
    "$STANDS_ELSEWHERE") PROBLEMS+=("$said") ;;
    # JIRA itself: the next issues would only wait for it in turn.
    *) fail "${said} The marker stays on ${VERIFIED:0:7}: start this job again." ;;
  esac
done

if ((${#PROBLEMS[@]} > 0)); then
  for problem in "${PROBLEMS[@]}"; do
    say_wrong "$problem"
  done
  fail "${#PROBLEMS[@]} to set right by hand, then start this job again. The marker stays on ${VERIFIED:0:7}."
fi

# ── 3. The marker ───────────────────────────────────────────────────────────────
# Never forced: git then refuses to take it back, whoever moved it meanwhile.
git push --quiet origin "${DEPLOYED}:${MARKER}" ||
  fail "The issues have moved, and ${MARKER} could not be: the next deployment takes them again, and finds them there."
printf '%s is now on %s.\n' "$MARKER" "${DEPLOYED:0:7}" | tee -a "$SUMMARY"
