import { defineConfig, devices } from '@playwright/test';
import {
    E2E_WORKERS,
    e2eBrowser,
    e2eMode,
    modeNotice,
    portFor,
    serverEnv,
    slots,
    urlFor,
} from './tests/e2e/helpers/workers.js';

// Said once, by the runner: its workers load this file too (LUMN-106). Read here rather than in the
// preflight, so that `npm run test:e2e`, which runs no preflight, announces it as well.
if (process.env.TEST_WORKER_INDEX === undefined) {
    const notice = modeNotice(e2eMode());
    if (notice !== null) {
        console.warn(notice);
    }
}

// One engine per run, Chromium unless E2E_BROWSER names another (LUMN-121). CI runs one job for each.
const browser = e2eBrowser();
const { [browser]: device } = {
    chromium: devices['Desktop Chrome'],
    firefox: devices['Desktop Firefox'],
    webkit: devices['Desktop Safari'],
};

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    // Tried again to tell a test that wavers from one that always fails, never to pass: green at the second attempt
    // is a failure (LUMN-180).
    retries: process.env.CI ? 2 : 0,
    failOnFlakyTests: !!process.env.CI,
    reporter: 'html',

    // One worker per server, never more: a worker without a server of its own would have no
    // environment to talk to (LUMN-111, tests/e2e/helpers/workers.js).
    workers: E2E_WORKERS,

    globalSetup: './tests/e2e/global-setup.js',

    // One server per worker slot, each on its own port and its own database.
    // Readiness is read on a static file, not /up: Playwright starts these servers before
    // globalSetup has created their databases, and /up reads the database.
    webServer: slots().map((slot) => ({
        command: `php artisan serve --port=${portFor(slot)} --no-interaction`,
        url: `${urlFor(slot)}/favicons/favicon-sprawl.svg`,
        env: serverEnv(slot),
        // Never reused, locally either (LUMN-106): a server already on the port keeps the environment
        // it was started with, and would serve the build or the dev server whatever this run asks for.
        // A busy port now stops the run instead.
        reuseExistingServer: false,
        timeout: 30_000,
    })),

    // No baseURL here: tests/e2e/helpers/test.js gives each test its slot's, and auth.setup.js
    // names the server of each slot it prepares.
    use: {
        // The attempt that failed, not the next one: of a test that wavers, 'on-first-retry' keeps the attempt that
        // passed. Every test is recorded for it, so lightly: each gesture with its time, the console and
        // the error. With pictures of the page and the network, the suite takes a fifth longer (2026-12-28).
        trace: { mode: 'retain-on-first-failure', screenshots: false, snapshots: false, sources: false },
    },

    projects: [
        // Creates the admin sessions, on every slot's server — tests/e2e/auth.setup.js
        {
            name: 'setup',
            testMatch: /auth\.setup\.js/,
            // The engine of the run: a job installs no other.
            use: { browserName: browser },
        },
        { name: browser, use: { ...device }, dependencies: ['setup'] },
    ],
});
