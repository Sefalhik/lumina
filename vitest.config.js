import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
    plugins: [vue()],
    test: {
        environment: 'happy-dom',
        globals: true,
        expect: { requireAssertions: true },
        include: ['resources/js/**/*.test.js', 'scripts/**/*.test.js'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'html'],
            // Scope: pure utility modules only — where the logic lives, and where it is held to its
            // threshold. app.js is an entry point (Vue island mounting), not unit-testable.
            // Vue components are glue: resources/js/components/__tests__/ checks their wiring with
            // Vue Test Utils, one case per wire, and Playwright what a visitor sees. Neither is
            // measured here — a component with logic worth a threshold has logic to move to utils/.
            //
            // Two tooling scripts are in scope, and held to 100%. scripts/audit-advisories.js is a
            // watch, and a line of it nobody exercises is a way for it to go quiet.
            // scripts/mutate-lines.js is what says whether the other tests can be trusted: it has
            // to be held to what it asks of them.
            // scripts/e2e-preflight.js is not measured yet — 88% of lines, 70% of branches.
            //
            // tests/e2e/helpers/workers.js maps each Playwright worker to its server and database
            // (LUMN-111): a wrong line sends a test to another worker's data. Held to 100% too.
            //
            // scripts/palette-contrast.js is what checks a theme's contrast promises (LUMN-103), where
            // the axe scan cannot see: held to 100% as well.
            //
            // scripts/verify-boot-origins.js is the proof behind the boot sequence's table of origins
            // (LUMN-122): a check that reads an answer wrong would vouch for a false table. 100%.
            //
            // scripts/postgres-version.js reads the PostgreSQL major of CI and of the documentation
            // (LUMN-55): a line it skipped would leave a version unchecked. 100%.
            //
            // scripts/pinned-actions.js reads the actions the workflows use (LUMN-84): a line it
            // skipped would leave an action unpinned. 100%.
            //
            // scripts/lock-ages.js says whether a branch may be merged under the release age (LUMN-165): a
            // version it passed over would be vouched for. 100%.
            //
            // scripts/loads-module.js holds the reason of an accepted advisory (LUMN-152): a load it
            // missed would leave that reason standing on a fact that stopped being true. 100%.
            // scripts/lock-requirers.js holds the other half (LUMN-163) — the flawed copies reached
            // through one chain alone — for the same reason. 100%.
            //
            // scripts/eslint/copied-label.js refuses a text of the site copied into a browser test (LUMN-255), and
            // tests/e2e/helpers/labels.js is what it compares with: a case missed goes quiet. 100%.
            //
            // scripts/__tests__/support/ builds the sandboxes the tests of the shell scripts run in
            // (LUMN-159): a helper that got something wrong let every test built on it pass without
            // checking anything — a lock read as held when it could not be read, on 2026-12-07. Its
            // test files are not measured: Vitest leaves out every test file, whatever the include.
            // site.js, launches.js, coverage-scope.js, repository.js, issue-script.js, javascript-build.js, nested-vitest.js and
            // temporary.js are held to 100%. sandbox.js
            // may leave one line, statement and branch uncovered, no more: the rethrow in signalGroup
            // of an error other than ESRCH, kept without a test by decision — only an EPERM, which no test can
            // cause safely, would reach it. A negative threshold counts what is uncovered: with a
            // percentage, a new bare line could hide behind lines added around it.
            // coverage-scope.test.js fails when a file held to a threshold is not measured.
            include: [
                'resources/js/utils/**/*.js',
                'scripts/audit-advisories.js',
                'scripts/mutate-lines.js',
                'tests/e2e/helpers/workers.js',
                'scripts/palette-contrast.js',
                'scripts/verify-boot-origins.js',
                'scripts/postgres-version.js',
                'scripts/pinned-actions.js',
                'scripts/lock-ages.js',
                'scripts/e2e-jobs.js',
                'scripts/loads-module.js',
                'scripts/lock-requirers.js',
                'scripts/eslint/copied-label.js',
                'tests/e2e/helpers/labels.js',
                'scripts/__tests__/support/**/*.js',
            ],
            thresholds: {
                statements: 80,
                branches: 80,
                functions: 80,
                lines: 80,
                'scripts/audit-advisories.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/mutate-lines.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'tests/e2e/helpers/workers.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/palette-contrast.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/verify-boot-origins.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/postgres-version.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/pinned-actions.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/e2e-jobs.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/lock-ages.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/loads-module.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/lock-requirers.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/eslint/copied-label.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'tests/e2e/helpers/labels.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/site.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/launches.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/coverage-scope.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/repository.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/issue-script.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/javascript-build.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/nested-vitest.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/temporary.js': {
                    statements: 100,
                    branches: 100,
                    functions: 100,
                    lines: 100,
                },
                'scripts/__tests__/support/sandbox.js': {
                    statements: -1,
                    branches: -1,
                    functions: 100,
                    lines: -1,
                },
            },
        },
    },
});
