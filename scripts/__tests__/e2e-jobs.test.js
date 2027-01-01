// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BROWSERS } from '../../tests/e2e/helpers/workers.js';
import { e2eJobs, ENGINE_SPECS } from '../e2e-jobs.js';
import { eventsOf, jobOf, read, workflows } from './support/repository.js';

/**
 * Which browser jobs CI runs, and when (LUMN-121). Too few, and tests nobody runs look green; too many, and
 * every pull request waits for them. The wiring in ci.yml is read below: the script alone runs nothing.
 */

const root = fileURLToPath(new URL('../..', import.meta.url));
const of = (jobs, browser) => jobs.filter((job) => job.browser === browser);

describe('e2eJobs, on a pull request', () => {
    const jobs = e2eJobs('pull_request');

    it('runs the whole suite under Chromium, by the name the ruleset of main requires', () => {
        // Renamed, no pull request could ever be merged: the check would be waited for, for ever.
        expect(of(jobs, 'chromium')).toEqual([{ browser: 'chromium', check: 'E2E — Playwright', options: '' }]);
    });

    it('runs the specs that depend on the engine under the two others, one job each', () => {
        const specs =
            'header.spec.js cv.spec.js keyboard.spec.js menus.spec.js dead-channel.spec.js sprawl-intrusion.spec.js fonts.spec.js';

        expect(of(jobs, 'firefox')).toEqual([
            { browser: 'firefox', check: 'E2E — Firefox, engine specs', options: specs },
        ]);
        expect(of(jobs, 'webkit')).toEqual([
            { browser: 'webkit', check: 'E2E — Safari, engine specs', options: `--workers=1 ${specs}` },
        ]);
    });

    it('names files that exist: Playwright passes over a name that matches none among others', () => {
        expect(ENGINE_SPECS.filter((spec) => !existsSync(`${root}/tests/e2e/${spec}`))).toEqual([]);
    });
});

describe.each(['push', 'workflow_dispatch'])('e2eJobs, on %s', (event) => {
    const jobs = e2eJobs(event);

    it('runs the whole suite under every engine: a version is cut on such a commit', () => {
        expect(of(jobs, 'chromium')).toEqual([{ browser: 'chromium', check: 'E2E — Playwright', options: '' }]);
        expect(of(jobs, 'firefox').length).toBeGreaterThan(0);
        expect(of(jobs, 'webkit').length).toBeGreaterThan(0);
    });

    it('cuts it in two for Firefox, and loses no part', () => {
        expect(of(jobs, 'firefox')).toEqual([
            { browser: 'firefox', check: 'E2E — Firefox 1/2', options: '--shard=1/2' },
            { browser: 'firefox', check: 'E2E — Firefox 2/2', options: '--shard=2/2' },
        ]);
    });

    it('cuts it in three for Safari, one test at a time, and loses no part', () => {
        expect(of(jobs, 'webkit')).toEqual([
            { browser: 'webkit', check: 'E2E — Safari 1/3', options: '--workers=1 --shard=1/3' },
            { browser: 'webkit', check: 'E2E — Safari 2/3', options: '--workers=1 --shard=2/3' },
            { browser: 'webkit', check: 'E2E — Safari 3/3', options: '--workers=1 --shard=3/3' },
        ]);
    });
});

describe('e2eJobs, whatever the event', () => {
    it.each(['pull_request', 'push', 'workflow_dispatch'])(
        'covers every engine, each job under its own name: %s',
        (event) => {
            const jobs = e2eJobs(event);

            expect([...new Set(jobs.map(({ browser }) => browser))]).toEqual(BROWSERS);
            expect(new Set(jobs.map(({ check }) => check)).size).toBe(jobs.length);
        },
    );

    it.each([['schedule'], ['pull_request_target'], ['Push'], [''], [undefined], [null]])(
        'refuses an event nobody decided for: %j',
        (event) => {
            expect(() => e2eJobs(event)).toThrow(/^No browser jobs for the event/);
        },
    );
});

describe('the command', () => {
    const run = (...args) =>
        spawnSync(process.execPath, ['scripts/e2e-jobs.js', ...args], { cwd: root, encoding: 'utf8' });

    it('prints the jobs on one line, as a workflow reads an output', () => {
        const { status, stdout } = run('push');

        expect(status).toBe(0);
        expect(stdout).toMatch(/^jobs=\[.+\]\n$/);
        expect(JSON.parse(stdout.slice('jobs='.length))).toEqual(e2eJobs('push'));
    });

    it('fails and prints no jobs when it refuses: an empty list would be a green CI that tested nothing', () => {
        const { status, stdout, stderr } = run('schedule');

        expect(status).not.toBe(0);
        expect(stdout).toBe('');
        expect(stderr).toContain('No browser jobs for the event');
    });
});

describe('ci.yml', () => {
    const workflow = read('.github/workflows/ci.yml');

    it('is started by the events the script decides for, and no other', () => {
        expect(eventsOf(workflow).sort()).toEqual(['pull_request', 'push', 'workflow_dispatch']);
    });

    it('asks the script, and hands its answer to the browser jobs', () => {
        const plan = jobOf(workflow, 'e2e-jobs');

        expect(plan).toContain('    outputs:\n      jobs: ${{ steps.jobs.outputs.jobs }}\n');
        expect(plan).toContain(
            '        id: jobs\n        run: node scripts/e2e-jobs.js "$GITHUB_EVENT_NAME" >> "$GITHUB_OUTPUT"\n',
        );
    });

    it('runs each of them to its end, with the browser and the options it was given', () => {
        const suite = jobOf(workflow, 'e2e');

        expect(suite).toContain('    name: ${{ matrix.check }}\n');
        // Not after the PHP tests: a pull request would wait for both, one after the other.
        expect(suite).toContain('    needs: [e2e-jobs]\n');
        expect(suite).toContain(
            '    strategy:\n      fail-fast: false\n      matrix:\n        include: ${{ fromJSON(needs.e2e-jobs.outputs.jobs) }}\n',
        );
        expect(suite).toMatch(
            /^ {6}- name: .+\n {8}timeout-minutes: 3\n {8}run: npx playwright install \$\{\{ matrix\.browser \}\}\n/m,
        );
        expect(suite).toMatch(
            /^ {6}- name: .+\n {8}env:\n {10}E2E_BROWSER: \$\{\{ matrix\.browser \}\}\n {8}run: npm run test:e2e -- \$\{\{ matrix\.options \}\}\n/m,
        );
        expect(suite).not.toMatch(/continue-on-error|\|\| *true/);
    });

    it('asks the servers of Ubuntu for nothing but what WebKit lacks, and gives them a second chance', () => {
        const suite = jobOf(workflow, 'e2e');

        expect(suite).toMatch(
            /^ {6}- name: .+\n {8}if: matrix\.browser == 'webkit'\n {8}timeout-minutes: 7\n {8}run: bash scripts\/install-browser-packages\.sh webkit\n/m,
        );
        expect(suite.indexOf('install-browser-packages.sh')).toBeLessThan(suite.indexOf('npm run test:e2e'));
        for (const [name, content] of workflows()) {
            expect(content.replace(/^ *#.*$/gm, ''), name).not.toMatch(/--with-deps|install-deps|apt-get/);
        }
    });

    it('keeps the report of a failure, after the suite, under a name each job and each attempt has alone', () => {
        const suite = jobOf(workflow, 'e2e');
        const step = /^ {6}- name: Keep the report of a failure\n(?:(?: {8}.*)?\n)+/m.exec(suite);

        expect(step?.index).toBeGreaterThan(suite.indexOf('npm run test:e2e'));
        // Without it, the step is passed over as soon as a test has failed: when it matters.
        expect(step[0]).toContain('        if: failure()\n');
        expect(step[0]).toMatch(/^ {8}uses: actions\/upload-artifact@/m);

        const name = /^ {10}name: (.+)$/m.exec(step[0])?.[1];
        for (const part of ['matrix.browser', 'strategy.job-index', 'github.run_attempt']) {
            expect(name).toContain(`\${{ ${part} }}`);
        }
        // "E2E — Safari 1/3": GitHub refuses a slash in the name of an artifact.
        expect(name).not.toMatch(/matrix\.check|\//);

        // The folder of Playwright's `html` reporter, which holds the traces: e2e-waiting.test.js holds that side.
        expect(step[0]).toMatch(
            /^ {8}with:\n {10}name: .+\n {10}path: playwright-report\/\n {10}retention-days: 14\n/m,
        );
    });
});
