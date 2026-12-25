// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    BROWSERS,
    databaseFor,
    E2E_WORKERS,
    e2eBrowser,
    e2eMode,
    modeNotice,
    portFor,
    serverEnv,
    sessionFileFor,
    slots,
    TEMPLATE_DATABASE,
    templateEnv,
    urlFor,
} from '../../tests/e2e/helpers/workers.js';
import { ADMIN_SESSIONS } from '../../tests/e2e/helpers/auth.js';
import config from '../../playwright.config.js';
import { read } from './support/repository.js';

/**
 * One environment per Playwright worker (LUMN-111). The browser suite proves the isolation from
 * the outside (tests/e2e/worker-isolation.spec.js) for the slot that happens to run it; this file
 * proves the mapping itself, for every slot, and the seams between the files that read it.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const e2eDir = path.join(root, 'tests/e2e');

describe('the slot mapping', () => {
    it('gives every slot a port, a URL and a database of its own', () => {
        const all = slots();

        expect(all).toEqual(Array.from({ length: E2E_WORKERS }, (_, slot) => slot));
        expect(new Set(all.map(portFor)).size).toBe(E2E_WORKERS);
        expect(new Set(all.map(urlFor)).size).toBe(E2E_WORKERS);
        expect(new Set(all.map(databaseFor)).size).toBe(E2E_WORKERS);
    });

    it('never points a slot at the template, which must stay free of connections to be copied', () => {
        for (const slot of slots()) {
            expect(databaseFor(slot)).not.toBe(TEMPLATE_DATABASE);
            expect(serverEnv(slot).DB_DATABASE).not.toBe(TEMPLATE_DATABASE);
        }
        expect(templateEnv().DB_DATABASE).toBe(TEMPLATE_DATABASE);
    });

    it('serves each slot from the database and URL of that slot', () => {
        for (const slot of slots()) {
            expect(serverEnv(slot)).toMatchObject({ DB_DATABASE: databaseFor(slot), APP_URL: urlFor(slot) });
            expect(urlFor(slot)).toBe(`http://localhost:${portFor(slot)}`);
        }
    });

    it('keeps one session file per slot and group, inside the gitignored .auth directory', () => {
        const files = slots().flatMap((slot) => ADMIN_SESSIONS.map((group) => sessionFileFor(group, slot)));

        expect(new Set(files).size).toBe(E2E_WORKERS * ADMIN_SESSIONS.length);
        for (const file of files) {
            expect(path.relative(path.join(e2eDir, '.auth'), file)).toMatch(/^slot-\d+\/[a-z0-9-]+\.json$/);
        }
    });

    it.each([[''], ['../admin'], ['admin.json'], ['Admin'], [null], [undefined], [42]])(
        'refuses %s as a session group: it ends up in a file path',
        (group) => {
            expect(() => sessionFileFor(group, 0)).toThrow(TypeError);
        },
    );

    it.each([[-1], [E2E_WORKERS], [1.5], ['0'], [Number.NaN], [undefined], [null]])(
        'refuses slot %s rather than pointing a test at a server nobody started',
        (slot) => {
            expect(() => portFor(slot)).toThrow(RangeError);
            expect(() => databaseFor(slot)).toThrow(RangeError);
            expect(() => sessionFileFor('admin', slot)).toThrow(RangeError);
        },
    );
});

describe('what the servers serve (LUMN-106)', () => {
    it.each([[{}], [{ E2E_DEV_SERVER: '' }]])('tests the compiled build unless asked otherwise: %j', (env) => {
        expect(e2eMode(env)).toBe('build');
        for (const slot of slots()) {
            // `testing` is what makes the application ignore public/hot (AppServiceProvider).
            expect(serverEnv(slot, env).APP_ENV).toBe('testing');
        }
    });

    it('serves the Vite dev server only when E2E_DEV_SERVER=1 asks for it', () => {
        const env = { E2E_DEV_SERVER: '1' };

        expect(e2eMode(env)).toBe('dev-server');
        for (const slot of slots()) {
            // `local`: the content security policy lets a dev server in on a developer's machine alone.
            expect(serverEnv(slot, env).APP_ENV).toBe('local');
        }
    });

    it.each([['true'], ['0'], ['yes'], [' 1'], ['1 '], ['2']])(
        'refuses E2E_DEV_SERVER=%j rather than guess which mode was meant',
        (value) => {
            const env = { E2E_DEV_SERVER: value };

            expect(() => e2eMode(env)).toThrow(/E2E_DEV_SERVER/);
            expect(() => serverEnv(0, env)).toThrow(/E2E_DEV_SERVER/);
        },
    );

    it('announces the dev-server mode, and says nothing when the build is tested', () => {
        expect(modeNotice('dev-server')).toContain('Vite dev server');
        expect(modeNotice('dev-server')).toContain('not against the compiled build');
        expect(modeNotice('build')).toBeNull();
    });

    it('switches Telescope off for the servers and for the commands that prepare the databases', () => {
        // Its provider is discovered in every environment: `testing` alone does not stop it.
        for (const env of [{}, { E2E_DEV_SERVER: '1' }]) {
            expect(serverEnv(0, env).TELESCOPE_ENABLED).toBe('false');
        }
        expect(templateEnv().TELESCOPE_ENABLED).toBe('false');
    });
});

describe('the engine of a run (LUMN-121)', () => {
    it.each([[{}], [{ E2E_BROWSER: '' }]])('is Chromium unless asked otherwise: %j', (env) => {
        expect(e2eBrowser(env)).toBe('chromium');
    });

    it.each(BROWSERS)('is %s when E2E_BROWSER names it', (browser) => {
        expect(e2eBrowser({ E2E_BROWSER: browser })).toBe(browser);
    });

    it.each([['safari'], ['Firefox'], ['chrome'], [' webkit'], ['webkit '], ['chromium,firefox'], ['all']])(
        'refuses E2E_BROWSER=%j rather than run Chromium under another name',
        (value) => {
            expect(() => e2eBrowser({ E2E_BROWSER: value })).toThrow(/E2E_BROWSER .*chromium, firefox, webkit/);
        },
    );

    it('leaves the session cookie to the host: Safari refuses one set for "localhost"', () => {
        expect(serverEnv(0, {}).SESSION_DOMAIN).toBe('null');
        expect(templateEnv().SESSION_DOMAIN).toBe('null');
    });

    // What the config does with it is only visible from outside: it reads the environment once, when loaded.
    it.each([
        [undefined, 'chromium', 'Chrome/'],
        ['firefox', 'firefox', 'Firefox/'],
        ['webkit', 'webkit', 'Version/'],
    ])(
        'runs one project, with its device, and prepares the sessions with the same engine: %s',
        (asked, browser, agent) => {
            const env = { ...process.env, E2E_BROWSER: asked ?? '' };
            const printed = spawnSync(
                process.execPath,
                [
                    '--input-type=module',
                    '-e',
                    `const { default: { projects } } = await import(${JSON.stringify(path.join(root, 'playwright.config.js'))});
                console.log(JSON.stringify(projects.map(({ name, use, dependencies }) => ({ name, use, dependencies }))));`,
                ],
                { cwd: root, encoding: 'utf8', env },
            );

            expect(printed.stderr).toBe('');
            const [setup, suite, ...others] = JSON.parse(printed.stdout);
            expect(others).toEqual([]);
            expect(setup).toMatchObject({ name: 'setup', use: { browserName: browser } });
            expect(suite).toMatchObject({
                name: browser,
                dependencies: ['setup'],
                use: { defaultBrowserType: browser },
            });
            expect(suite.use.userAgent).toContain(agent);
        },
    );

    it('is each of them in turn in CI, the whole suite every time, one never hiding another', () => {
        const job = read('.github/workflows/ci.yml').match(/^ {2}e2e:\n(?:(?: {4}.*)?\n)+/m)[0];

        // Whole blocks, not lines picked out of them: a key lost above a line changes what the line means.
        const engines =
            job.match(/^ {4}strategy:\n {6}fail-fast: false\n {6}matrix:\n {8}include:\n((?: {10}.+\n)+)/m)?.[1] ?? '';
        const matrix = [
            ...engines.matchAll(/^ {10}- browser: (.+)\n {12}check: (.+)\n(?: {12}options: (.+)\n)?/gm),
        ].map(([, browser, check, options = '']) => ({ browser, check, options }));
        // Every line of the block is one the reader understood: what it skipped would be a job nobody checks.
        expect(matrix.reduce((lines, { options }) => lines + (options === '' ? 2 : 3), 0)).toBe(
            engines.split('\n').length - 1,
        );
        expect([...new Set(matrix.map(({ browser }) => browser))]).toEqual(BROWSERS);
        // The check the ruleset of main requires, by name: renamed, no pull request could ever be merged.
        expect(matrix[0].check).toBe('E2E — Playwright');
        expect(new Set(matrix.map(({ check }) => check)).size).toBe(matrix.length);

        // An engine runs the whole suite in one job, or in as many parts as it says there are, each once.
        for (const browser of BROWSERS) {
            const parts = matrix.filter((entry) => entry.browser === browser).map(({ options }) => options);
            const whole =
                parts.length === 1 ? [''] : parts.map((_, index) => `--workers=1 --shard=${index + 1}/${parts.length}`);
            expect(parts, browser).toEqual(whole);
        }
        expect(job).toContain('    name: ${{ matrix.check }}\n');
        expect(job).toMatch(
            /^ {6}- name: .+\n {8}run: npx playwright install --with-deps \$\{\{ matrix\.browser \}\}\n/m,
        );
        expect(job).toMatch(
            /^ {6}- name: .+\n {8}env:\n {10}E2E_BROWSER: \$\{\{ matrix\.browser \}\}\n {8}run: npm run test:e2e -- \$\{\{ matrix\.options \}\}\n/m,
        );
        expect(job).not.toMatch(/continue-on-error|\|\| *true/);
    });
});

describe('playwright.config.js', () => {
    it('prepares the databases before every run', () => {
        // Without it, each run reuses the slot databases the previous one left — stale schema,
        // stale data — and stays green on them: the targeted mutation pass of 2026-11-12 showed it.
        expect(path.resolve(root, config.globalSetup)).toBe(path.join(e2eDir, 'global-setup.js'));
    });

    it('runs exactly one worker per server', () => {
        expect(config.workers).toBe(E2E_WORKERS);
        expect(config.webServer).toHaveLength(E2E_WORKERS);
    });

    it('starts each slot on its port, with its own database', () => {
        config.webServer.forEach((server, slot) => {
            expect(server.command).toContain(`--port=${portFor(slot)}`);
            expect(server.env).toEqual(serverEnv(slot));
        });
    });

    // The announcement lives in the config's top level, run by the real runner: tested as a process.
    // `--list` loads the config and the specs, and starts no server — under a second.
    describe('run by Playwright', () => {
        /** @param {Record<string, string>} mode */
        function listWith(mode) {
            // Neither inherited: the mode is the one this test sets, and the runner is the main process.
            const env = { ...process.env };
            delete env.TEST_WORKER_INDEX;
            delete env.E2E_DEV_SERVER;
            Object.assign(env, mode);
            return spawnSync(path.join(root, 'node_modules/.bin/playwright'), ['test', '--list'], {
                cwd: root,
                env,
                encoding: 'utf8',
            });
        }

        it('announces the dev-server mode before anything else runs', () => {
            const run = listWith({ E2E_DEV_SERVER: '1' });

            expect(run.status).toBe(0);
            expect(run.stderr).toContain(modeNotice('dev-server'));
        }, 30_000);

        it('says nothing about a mode when the build is tested', () => {
            const run = listWith({});

            expect(run.status).toBe(0);
            expect(run.stderr).not.toContain('E2E_DEV_SERVER');
            expect(run.stdout).toMatch(/tested-build\.spec\.js/);
        }, 30_000);

        it('refuses to start with a misspelt mode', () => {
            const run = listWith({ E2E_DEV_SERVER: 'true' });

            expect(run.status).not.toBe(0);
            expect(run.stderr).toContain('E2E_DEV_SERVER is "true"');
        }, 30_000);
    });

    it('never reuses a server already on a port, which would keep the mode it was started in', () => {
        for (const server of config.webServer) {
            expect(server.reuseExistingServer).toBe(false);
        }
    });

    it('waits on a static file, never on /up — the databases are created after the servers start', () => {
        for (const server of config.webServer) {
            expect(new URL(server.url).pathname).not.toBe('/up');
            expect(fs.existsSync(path.join(root, 'public', new URL(server.url).pathname))).toBe(true);
        }
    });
});

describe('the specs', () => {
    const files = fs
        .readdirSync(e2eDir, { recursive: true })
        .map(String)
        .filter((file) => /\.(spec|setup)\.js$/.test(file));

    it('are found at all', () => {
        // Guard against a glob that matches nothing, which would make the next tests pass vacuously.
        expect(files.length).toBeGreaterThan(10);
    });

    it.each(files)('%s takes test from helpers/test.js, never from @playwright/test', (file) => {
        // Imported directly, @playwright/test's test has no per-worker baseURL nor storageState:
        // the spec would talk to slot 0's server from every worker. LUMN-109 turns this into an
        // ESLint rule, and removes this test.
        const source = fs.readFileSync(path.join(e2eDir, file), 'utf8');

        expect(source).not.toMatch(/from ['"]@playwright\/test['"]/);
        expect(source).toMatch(/from ['"](\.\.?\/)+helpers\/test\.js['"]/);
    });

    it.each(files)('%s never sets storageState: it names an adminSession group', (file) => {
        // test.use({ storageState }) replaces the slot-aware fixture of helpers/test.js outright,
        // and sends the test to a session that exists in no slot's database.
        const source = fs.readFileSync(path.join(e2eDir, file), 'utf8');

        expect(source).not.toMatch(/test\.use\(\{[^}]*storageState/);
    });

    it.each(files)('%s checks every write to an /e2e/ helper route', (file) => {
        // The restore routes answered 419 for months and no spec noticed: an unchecked write is a
        // restore nobody knows failed. Every POST is wrapped in an assertion on its response.
        const source = fs.readFileSync(path.join(e2eDir, file), 'utf8');
        const posts = source.match(/request\.post\(['"`][^'"`]*\/e2e\//g) ?? [];
        const checked =
            source.match(
                // Whatever Prettier does to a long assertion: line breaks, a trailing comma. Never across a `;`.
                /expect\(\(await request\.post\(['"`][^'"`]*\/e2e\/[^'"`]*['"`],\s*\{[^;]*?\}\s*\)\)\.ok\(\)\)\.toBe\(\s*true\s*,?\s*\)/g,
            ) ?? [];

        expect(checked.length).toBe(posts.length);
    });

    it.each(files)('%s names no server port: the slot decides', (file) => {
        const source = fs.readFileSync(path.join(e2eDir, file), 'utf8');

        expect(source).not.toMatch(/localhost:\d{4}/);
    });
});
