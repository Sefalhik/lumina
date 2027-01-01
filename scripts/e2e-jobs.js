// The browser jobs of CI, by event (LUMN-121).
// Usage: node scripts/e2e-jobs.js <event>      prints jobs=<JSON>, a job output of .github/workflows/ci.yml
//
// Two levels, because a pull request is waited for and a commit of main is not:
//   - on a pull request, the whole suite under Chromium, and under Firefox and Safari's engine the specs
//     that depend on the engine;
//   - on main, and by hand, the whole suite under the three. A version is cut on such a commit.

import { fileURLToPath } from 'node:url';

/**
 * What an engine draws, computes or lays out in its own way. A spec about what the site decides — a link, a
 * text, a session — has nothing to learn from a second engine before the merge.
 */
export const ENGINE_SPECS = [
    'header.spec.js',
    'cv.spec.js',
    'keyboard.spec.js',
    'menus.spec.js',
    'dead-channel.spec.js',
    'sprawl-intrusion.spec.js',
    'fonts.spec.js',
];

/**
 * Safari's engine draws without a graphics card in CI, and needs about two processors a test: four at a time
 * left it four frames in five seconds. One at a time, then, and the suite in parts to make up for it.
 */
const SAFARI_WORKERS = '--workers=1';
const SAFARI_PARTS = 3;

/** Firefox took from five to ten minutes for the same suite, as the machine it was lent went (2027-01-01). */
const FIREFOX_PARTS = 2;

/** The whole suite of a browser, in as many jobs as it has parts. */
const inParts = (browser, name, parts, options = '') =>
    Array.from({ length: parts }, (_, index) => `${index + 1}/${parts}`).map((part) => ({
        browser,
        check: `E2E — ${name} ${part}`,
        options: `${options} --shard=${part}`.trim(),
    }));

/**
 * @param {string} event the event that started the workflow, as GitHub names it
 * @returns {{ browser: string, check: string, options: string }[]} `check` is the name of the job
 */
export function e2eJobs(event) {
    // The check the ruleset of main requires, by name.
    const chromium = { browser: 'chromium', check: 'E2E — Playwright', options: '' };

    switch (event) {
        case 'pull_request': {
            const specs = ENGINE_SPECS.join(' ');
            return [
                chromium,
                { browser: 'firefox', check: 'E2E — Firefox, engine specs', options: specs },
                { browser: 'webkit', check: 'E2E — Safari, engine specs', options: `${SAFARI_WORKERS} ${specs}` },
            ];
        }
        case 'push':
        case 'workflow_dispatch':
            return [
                chromium,
                ...inParts('firefox', 'Firefox', FIREFOX_PARTS),
                ...inParts('webkit', 'Safari', SAFARI_PARTS, SAFARI_WORKERS),
            ];
        default:
            throw new Error(`No browser jobs for the event "${event}": decide what it runs in scripts/e2e-jobs.js.`);
    }
}

// Run as a child process by the test suite, as lock-ages.js is: coverage, collected in the test process,
// cannot see this block. Its deletion is seen: e2e-jobs.test.js runs the command.
/* v8 ignore next 3 */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    console.log(`jobs=${JSON.stringify(e2eJobs(process.argv[2]))}`);
}
