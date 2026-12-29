#!/usr/bin/env bash
# Full quality audit — run before pushing.
# Usage: bash scripts/check.sh
#        npm run check:full

set -uo pipefail

GREEN='\033[0;32m'
RED='\033[0;31m'
BOLD='\033[1m'
DIM='\033[2m'
RESET='\033[0m'

PASS=0
FAIL=0
FAILED_STEPS=()
TOTAL_START=$(date +%s)

# Run a single check step.
# Usage: step "Label" cmd arg arg...
step() {
    local label="$1"
    shift
    local start
    start=$(date +%s)
    printf "  %-26s" "$label"

    local tmpout
    tmpout=$(mktemp)

    if "$@" >"$tmpout" 2>&1; then
        local elapsed=$(( $(date +%s) - start ))
        printf "${GREEN}✔${RESET}  ${DIM}%ds${RESET}\n" "$elapsed"
        PASS=$(( PASS + 1 ))
    else
        local elapsed=$(( $(date +%s) - start ))
        printf "${RED}✗  FAILED${RESET}  ${DIM}%ds${RESET}\n" "$elapsed"
        FAIL=$(( FAIL + 1 ))
        FAILED_STEPS+=("$label")
        echo ""
        sed 's/^/    /' "$tmpout" | head -40
        echo ""
    fi

    rm -f "$tmpout"
}

# ─── Header ──────────────────────────────────────────────────────────────────

echo ""
printf "${BOLD}  Quality audit — cardascia-it.org${RESET}\n"
printf "  ${DIM}%s${RESET}\n\n" "$(date '+%Y-%m-%d %H:%M:%S')"

# ─── JS ──────────────────────────────────────────────────────────────────────

step "ESLint"          npm run --silent lint:js
step "Stylelint"       npm run --silent lint:scss
# Code written twice (LUMN-248), in PHP, Blade, JavaScript, SCSS and shell alike.
step "Copies"          npm run --silent lint:copies

# ─── PHP static analysis ─────────────────────────────────────────────────────

# Rector (LUMN-160): code behind the PHP and Laravel level it targets fails. --dry-run: the audit
# checks, it never rewrites. Fixing is `composer rector`, then Pint — the order of these two steps.
step "Rector"          ./vendor/bin/rector process --dry-run --no-progress-bar
# Pint was installed and run by nobody until LUMN-62: the formatting of PHP was checked by no one.
step "Pint"            ./vendor/bin/pint --test
step "PHPStan (app)"   ./vendor/bin/phpstan analyse
step "PHPStan (tests)" ./vendor/bin/phpstan analyse -c phpstan-tests.neon

# ─── Test suites ─────────────────────────────────────────────────────────────

step "PHPUnit"         bash -c "php artisan config:clear --ansi --quiet && php artisan test"
step "Vitest"          npm run --silent test:unit:run
# The preflight refuses to run the suite against stale assets or a missing browser (LUMN-12).
step "Playwright E2E"  bash -c "node scripts/e2e-preflight.js && npm run --silent test:e2e"

# ─── Summary ─────────────────────────────────────────────────────────────────

TOTAL_ELAPSED=$(( $(date +%s) - TOTAL_START ))
TOTAL=$(( PASS + FAIL ))

echo ""
printf "  ${DIM}────────────────────────────────────${RESET}\n"

if [ "$FAIL" -eq 0 ]; then
    printf "  ${GREEN}${BOLD}All $TOTAL checks passed${RESET}  ${DIM}in %ds${RESET}\n\n" "$TOTAL_ELAPSED"
    exit 0
else
    printf "  ${RED}${BOLD}$FAIL / $TOTAL checks failed${RESET}  ${DIM}in %ds${RESET}\n" "$TOTAL_ELAPSED"
    echo ""
    for s in "${FAILED_STEPS[@]}"; do
        printf "  ${RED}✗${RESET}  %s\n" "$s"
    done
    echo ""
    exit 1
fi
