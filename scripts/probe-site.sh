#!/usr/bin/env bash
# Probe a site from the outside, and leave the report on the page of the run (LUMN-53, LUMN-252).
# Usage: bash scripts/probe-site.sh <name of the environment> <its address> <full SHA it must be serving>
#        from the root of the repository, its Composer dependencies installed, with SMOKE_BASIC_USER and
#        SMOKE_BASIC_PASSWORD in the environment when the site asks for them.
#
# The workflows run it: deploy.yml on preprod, production.yml on production. It ends with the verdict of deploy:smoke.

set -euo pipefail

SHA_PATTERN='^[0123456789abcdef]{40}$'
NAME=${1:-}
ADDRESS=${2:-}
EXPECTED=${3:-}

# deploy:smoke skips the probe of the release when it is given none, and passes: any version would then do.
if [[ -z "$NAME" || ! "$ADDRESS" =~ ^https://[^/] || ! "$EXPECTED" =~ $SHA_PATTERN ]]; then
  printf '::error title=Probes::The site to probe needs a name, an https:// address and the full SHA it must be serving. Is its environment configured?\n'
  exit 1
fi

REPORT=$(mktemp)
trap 'rm -f "$REPORT"' EXIT
status=0
php artisan deploy:smoke --url="$ADDRESS" --expect-release="$EXPECTED" | tee "$REPORT" || status=$?
{
  printf '### Probes — %s\n\n```text\n' "$NAME"
  cat "$REPORT"
  printf '```\n'
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"

# Named where a run is read first: GitHub would only show an exit status.
if ((status != 0)); then
  RED=()
  while IFS= read -r line; do
    [[ "$line" != *'✗ '* ]] || { line=${line#*✗ }; RED+=("${line%% — *}"); }
  done < "$REPORT"
  if ((${#RED[@]} == 0)); then
    printf '::error title=Probes — %s::The probes gave no verdict (exit status %s): read the log of this step.\n' "$NAME" "$status"
  else
    printf -v list '%s; ' "${RED[@]:0:3}"
    ((${#RED[@]} <= 3)) || list+="and $((${#RED[@]} - 3)) more; "
    printf '::error title=Probes — %s::%s red: %s. What to do is in the report, on the page of this run.\n' "$NAME" "${#RED[@]}" "${list%; }"
  fi
fi
exit "$status"
