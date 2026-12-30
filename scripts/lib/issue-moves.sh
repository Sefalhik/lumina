# shellcheck shell=bash
# Moving the issues of a release in JIRA, and saying how it went on the page of the run (LUMN-53, LUMN-252).
# Sourced, never run: deployed-issues.sh moves what a deployment brings to preprod, released-issues.sh what a
# version brings to production.
#
# Before calling anything here, a script sets TITLE, the name its messages carry, and UNFINISHED, what a run that
# stops leaves behind it.
#
# Sourced after lib/jira.sh, its `fail` takes the place of the other one: what JIRA refuses is then said on the
# page of the run as well.

SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
# What jira-transition.sh answers when the matter is this issue and not JIRA.
STANDS_ELSEWHERE=2
# Whether a run that stops has said why.
SAID=''
# What a person has to set right: said together at the end, so that one run says everything there is.
PROBLEMS=()

# Usage: say_wrong <what> — on the page of the run, twice: as an annotation, and in the list.
say_wrong() {
  SAID=yes
  printf '::error title=%s::%s\n' "$TITLE" "$1"
  printf -- '- ❌ %s\n' "$1" >> "$SUMMARY"
}

# Usage: fail <what is wrong> [<hint>…]
fail() {
  say_wrong "$1"
  shift
  for hint in "$@"; do
    printf '  → %s\n' "$hint"
  done
  exit 1
}

# To be the EXIT trap of a script. A command that fails where nobody expected it ends the script without a word, and
# GitHub then shows an exit status and nothing else.
finish() {
  local status=$?
  rm -f "${BODY:-}"
  ((status == 0)) || [[ -n "$SAID" ]] ||
    say_wrong "The script stopped without saying why (exit status ${status}): read the end of its log. ${UNFINISHED:-Nothing has moved}."
}

# Usage: move_issues <transition> <status it leads to> <key>… — an issue that stands elsewhere is put with the
# PROBLEMS, and the others move.
move_issues() {
  local transition=$1 target=$2 key answer said status
  shift 2
  for key in "$@"; do
    status=0
    # Without GitHub's variable: what it says is said here, once.
    answer=$(GITHUB_ACTIONS='' bash "${BASH_SOURCE[0]%/*}/../jira-transition.sh" "$key" "$transition" "$target" 2>&1) || status=$?
    printf '%s\n' "$answer"
    said=${answer%%$'\n'*}
    said=${said#Error: }
    case "$status" in
      0) printf -- '- %s\n' "$said" >> "$SUMMARY" ;;
      "$STANDS_ELSEWHERE") PROBLEMS+=("$said") ;;
      # JIRA itself: the next issues would only wait for it in turn.
      *) fail "${said} ${UNFINISHED}: start this job again." ;;
    esac
  done
}

# Ends the run if there is anything to set right by hand.
stop_on_problems() {
  ((${#PROBLEMS[@]} > 0)) || return 0
  local problem
  for problem in "${PROBLEMS[@]}"; do
    say_wrong "$problem"
  done
  fail "${#PROBLEMS[@]} to set right by hand, then start this job again. ${UNFINISHED}."
}
