// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    REGISTRY,
    REQUEST_TIMEOUT_MS,
    cli,
    composerVersions,
    gitIn,
    instant,
    measure,
    npmTimes,
    npmVersions,
    requiredDays,
} from '../lock-ages.js';
import { GIT_ENV, git } from './support/site.js';

// The release age, measured on what a pull request adds to the lock files (LUMN-165). Nothing here
// reaches the network, and every "now" is written: no result depends on the day the suite runs.
const AT = '2026-12-19T12:00:00Z';
const THREE_DAYS_BEFORE = '2026-12-16T12:00:00.000Z';

const npmLock = (packages) => ({ lockfileVersion: 3, packages: { '': { name: 'lumina' }, ...packages } });
// An entry as npm writes it: registry.npmjs.org, the name without its scope in the file name.
const entry = (name, version, more = {}) => ({
    version,
    resolved: `${REGISTRY}${name}/-/${name.split('/').pop()}-${version}.tgz`,
    ...more,
});
// The two dates Packagist gives league/commonmark 2.10.15, read in composer.lock on 2026-12-19.
const COMMONMARK = {
    name: 'league/commonmark',
    version: '2.10.15',
    time: '2026-12-18T04:09:16+00:00',
    'published-time': '2026-12-18T04:16:28+00:00',
};
const composerLock = (packages = [], dev = []) => ({ packages, 'packages-dev': dev });

describe('instant', () => {
    it.each([
        ['npm, with milliseconds', '2026-12-18T17:26:21.695Z', Date.UTC(2026, 11, 18, 17, 26, 21, 695)],
        ['Packagist, with an offset', '2026-12-18T04:16:28+00:00', Date.UTC(2026, 11, 18, 4, 16, 28)],
        ['another offset', '2026-12-18T04:16:28+02:00', Date.UTC(2026, 11, 18, 2, 16, 28)],
    ])('reads the date of %s', (_case, text, expected) => {
        expect(instant(text)).toBe(expected);
    });

    it.each([
        ['nothing', undefined],
        ['null', null],
        ['a number', 1797110258],
        ['an empty text', ''],
        ['a day without an hour', '2026-12-18'],
        ['an hour without a zone, which would be the reader\u2019s', '2026-12-18T04:16:28'],
        ['a month that does not exist', '2026-13-18T04:16:28Z'],
        ['something before the date', 'on 2026-12-18T04:16:28Z'],
        ['something after the date', '2026-12-18T04:16:28Z or so'],
        ['words', 'yesterday'],
        // What Date.parse() alone would have read without a word.
        ['a list that holds a date', ['2026-12-18T04:16:28Z']],
        ['a year of six digits', '+002026-12-18T04:16:28Z'],
        ['a remark after the date', '2026-12-18T04:16:28Z (soon)'],
    ])('refuses %s', (_case, value) => {
        expect(instant(value)).toBeNull();
    });
});

describe('requiredDays', () => {
    it.each([
        ['min-release-age=3\n', 3],
        ['# a comment\nmin-release-age=14\nfund=false\n', 14],
        ['min-release-age=0', 0],
    ])('reads %j', (npmrc, days) => {
        expect(requiredDays(npmrc)).toBe(days);
    });

    it.each([
        ['an empty file', ''],
        ['a commented line', '# min-release-age=3'],
        ['a number it cannot read', 'min-release-age=three'],
        ['a unit', 'min-release-age=3d'],
        ['a negative number', 'min-release-age=-3'],
        ['two declarations', 'min-release-age=3\nmin-release-age=0\n'],
    ])('refuses %s, rather than measure against nothing', (_case, npmrc) => {
        expect(() => requiredDays(npmrc)).toThrow('.npmrc should declare min-release-age exactly once');
    });
});

describe('npmVersions', () => {
    const read = (packages) => npmVersions(npmLock(packages));

    it('names each package by its real name: nested, scoped, or installed under an alias', () => {
        const versions = read({
            'node_modules/vue': entry('vue', '3.5.48'),
            'node_modules/a/node_modules/@babel/parser': entry('@babel/parser', '7.29.21'),
            'node_modules/short': entry('a-long-name', '1.0.0', { name: 'a-long-name' }),
        });

        expect([...versions.keys()]).toEqual(['vue@3.5.48', '@babel/parser@7.29.21', 'a-long-name@1.0.0']);
        expect([...versions.values()].map(({ problem }) => problem)).toEqual([null, null, null]);
    });

    it('counts once a version installed at several places', () => {
        const versions = read({
            'node_modules/ws': entry('ws', '8.23.4'),
            'node_modules/a/node_modules/ws': entry('ws', '8.23.4'),
            'node_modules/b/node_modules/ws': entry('ws', '7.5.16'),
        });

        expect([...versions.keys()]).toEqual(['ws@8.23.4', 'ws@7.5.16']);
    });

    it('leaves out the project, a link to a local folder, and what another package ships inside itself', () => {
        expect(
            read({
                'node_modules/local': { resolved: 'packages/local', link: true },
                'node_modules/a/node_modules/tslib': { version: '2.8.1', inBundle: true },
            }).size,
        ).toBe(0);
    });

    it.each([
        ['no version', { resolved: `${REGISTRY}a/-/a-1.0.0.tgz` }],
        ['no source', { version: '1.0.0' }],
        ['a git repository', { version: '1.0.0', resolved: 'git+ssh://git@github.com/a/a.git#0123' }],
        ['another registry', { version: '1.0.0', resolved: 'https://registry.example.org/a/-/a-1.0.0.tgz' }],
        [
            'a registry whose name only begins like npm\u2019s',
            { version: '1.0.0', resolved: 'https://registry.npmjs.org.example.org/a.tgz' },
        ],
    ])('keeps a package with %s, and says it cannot be dated', (_case, value) => {
        const [found] = read({ 'node_modules/a': value }).values();

        expect(found.problem).toContain('does not come from');
    });

    it.each([
        ['nothing', null],
        ['an empty object', {}],
        ['a lock file of npm 6', { lockfileVersion: 1, dependencies: {} }],
    ])('refuses %s', (_case, lock) => {
        expect(() => npmVersions(lock)).toThrow('Not a package-lock.json');
    });
});

describe('composerVersions', () => {
    it('reads the packages and the development ones, each with the day it was published', () => {
        const versions = composerVersions(
            composerLock([COMMONMARK], [{ ...COMMONMARK, name: 'rector/rector', version: '2.9.7' }]),
        );

        expect([...versions.keys()]).toEqual(['league/commonmark@2.10.15', 'rector/rector@2.9.7']);
        // Not `time`: it is the date of the commit, which its author chooses.
        expect(versions.get('league/commonmark@2.10.15').published).toBe('2026-12-18T04:16:28+00:00');
    });

    it.each([
        ['nothing', null],
        ['no list of packages', { 'packages-dev': [] }],
        ['no list of development packages', { packages: [] }],
        ['packages that are not a list', { packages: {}, 'packages-dev': [] }],
    ])('refuses a lock file with %s', (_case, lock) => {
        expect(() => composerVersions(lock)).toThrow('Not a composer.lock');
    });
});

describe('npmTimes', () => {
    const answering = (body, init) => async () =>
        new Response(typeof body === 'string' ? body : JSON.stringify(body), init);

    it('asks the registry for the package, its scope escaped, and bounds the wait', async () => {
        const asked = [];
        const times = await npmTimes('@babel/parser', async (url, options) => {
            asked.push([url, options.signal instanceof AbortSignal]);
            return new Response('{"time": {"7.29.21": "2026-12-18T19:00:00.000Z"}}');
        });

        expect(asked).toEqual([['https://registry.npmjs.org/%40babel%2Fparser', true]]);
        expect(times).toEqual({ '7.29.21': '2026-12-18T19:00:00.000Z' });
        expect(REQUEST_TIMEOUT_MS).toBeLessThanOrEqual(60_000);
    });

    it.each([
        ['404', answering('{"error":"Not found"}', { status: 404 }), 'answered 404'],
        ['500', answering('', { status: 500 }), 'answered 500'],
        ['a page that is not JSON', answering('<html></html>'), 'JSON'],
        ['JSON without dates', answering({ name: 'a' }), 'no publication dates'],
        ['null', answering('null'), 'no publication dates'],
        ['dates that are null', answering({ time: null }), 'no publication dates'],
        ['dates that are a list', answering({ time: [] }), 'no publication dates'],
        ['dates that are a text', answering({ time: 'today' }), 'no publication dates'],
    ])('fails on %s', async (_case, request, reason) => {
        await expect(npmTimes('a', request)).rejects.toThrow(reason);
    });

    // The name is read in a lock file, which a pull request writes: it must never choose the address.
    it.each([
        ['two slashes', 'a/b/c', 'https://registry.npmjs.org/a%2Fb%2Fc'],
        ['a way up', '@a/../-/whoami', 'https://registry.npmjs.org/%40a%2F..%2F-%2Fwhoami'],
        ['a question mark', 'ws?write=true', 'https://registry.npmjs.org/ws%3Fwrite%3Dtrue'],
        ['a hash sign', 'ws#readme', 'https://registry.npmjs.org/ws%23readme'],
    ])('keeps a name with %s inside one segment of the address', async (_case, name, expected) => {
        const asked = [];
        await npmTimes(name, async (url) => {
            asked.push(new URL(url).href);
            return new Response('{"time": {}}');
        });

        expect(asked).toEqual([expected]);
    });

    it('fails when nothing answers', async () => {
        const silent = async () => {
            throw new TypeError('fetch failed');
        };

        await expect(npmTimes('a', silent)).rejects.toThrow('fetch failed');
    });
});

describe('measure', () => {
    const EMPTY = { npm: npmLock({}), composer: composerLock() };
    const run = (head, { base = EMPTY, times = {}, days = 3 } = {}) =>
        measure({
            base,
            head: { ...EMPTY, ...head },
            days,
            at: Date.parse(AT),
            timesOf: async (name) => {
                if (!(name in times)) throw new Error('the registry answered 404');
                return times[name];
            },
        });
    const withWs = { npm: npmLock({ 'node_modules/ws': entry('ws', '8.23.4') }) };
    const published = (date) => ({ times: { ws: { '8.23.4': date } } });

    it.each([
        ['exactly three days', THREE_DAYS_BEFORE, 0],
        ['a millisecond more', '2026-12-16T11:59:59.999Z', 0],
        ['a millisecond less', '2026-12-16T12:00:00.001Z', 1],
        ['a day that has not come yet', '2026-12-20T12:00:00.000Z', 1],
    ])('judges a version of %s', async (_case, date, young) => {
        const result = await run(withWs, published(date));

        expect(result.young).toHaveLength(young);
        expect(result).toMatchObject({ added: 1, unreadable: [] });
    });

    it('applies the number of days it is given', async () => {
        expect((await run(withWs, { ...published(THREE_DAYS_BEFORE), days: 4 })).young).toHaveLength(1);
        expect((await run(withWs, { ...published('2026-12-19T11:59:59Z'), days: 0 })).young).toHaveLength(0);
    });

    it('measures what the pull request adds or lowers, never what it leaves or removes', async () => {
        const base = {
            npm: npmLock({
                'node_modules/ws': entry('ws', '8.23.4'),
                'node_modules/vue': entry('vue', '3.5.48'),
                'node_modules/gone': entry('gone', '1.0.0'),
            }),
            composer: composerLock([COMMONMARK]),
        };
        const head = {
            npm: npmLock({ 'node_modules/ws': entry('ws', '8.23.4'), 'node_modules/vue': entry('vue', '3.5.47') }),
            composer: composerLock([COMMONMARK]),
        };
        const result = await run(head, { base, times: { vue: { '3.5.47': '2026-12-01T00:00:00Z' } } });

        // ws and commonmark are young and were already there: asking about them would fail here.
        expect(result).toEqual({ added: 1, young: [], unreadable: [] });
    });

    it('reads both lock files, and puts the youngest first', async () => {
        const head = {
            npm: npmLock({ 'node_modules/older': entry('older', '1.0.0'), 'node_modules/ws': entry('ws', '8.23.4') }),
            composer: composerLock([
                COMMONMARK,
                { ...COMMONMARK, name: 'old/one', 'published-time': '2026-12-01T00:00:00+00:00' },
            ]),
        };
        const { added, young } = await run(head, {
            times: { ws: { '8.23.4': '2026-12-18T17:26:21.695Z' }, older: { '1.0.0': '2026-12-17T00:00:00Z' } },
        });

        expect(added).toBe(4);
        expect(young.map(({ manager, package: name }) => `${manager} ${name}`)).toEqual([
            'npm ws@8.23.4',
            'composer league/commonmark@2.10.15',
            'npm older@1.0.0',
        ]);
        expect(young[1].days).toBeCloseTo(1.32, 2);
    });

    it('asks the registry once for a package added at two versions', async () => {
        const asked = [];
        await measure({
            base: EMPTY,
            head: {
                ...EMPTY,
                npm: npmLock({
                    'node_modules/ws': entry('ws', '8.23.4'),
                    'node_modules/a/node_modules/ws': entry('ws', '7.5.16'),
                }),
            },
            days: 3,
            at: Date.parse(AT),
            timesOf: async (name) => {
                asked.push(name);
                return { '8.23.4': THREE_DAYS_BEFORE, '7.5.16': THREE_DAYS_BEFORE };
            },
        });

        expect(asked).toEqual(['ws']);
    });

    it.each([
        ['a registry that fails', withWs, {}, 'npm ws@8.23.4: the registry answered 404'],
        [
            'a version the registry does not know',
            withWs,
            { times: { ws: { '1.0.0': AT } } },
            'npm ws@8.23.4: no readable publication date',
        ],
        ['a date it cannot read', withWs, published('soon'), 'npm ws@8.23.4: no readable publication date'],
        [
            'a source that is not npm',
            { npm: npmLock({ 'node_modules/a': { version: '1.0.0' } }) },
            {},
            'npm a@1.0.0: it does not come from',
        ],
        [
            'a Composer package that only has the date of its commit',
            { composer: composerLock([{ ...COMMONMARK, 'published-time': undefined }]) },
            {},
            'composer league/commonmark@2.10.15: no readable publication date',
        ],
    ])('never passes over %s', async (_case, head, options, reason) => {
        const result = await run(head, options);

        expect(result.young).toEqual([]);
        expect(result.unreadable).toHaveLength(1);
        expect(result.unreadable[0]).toContain(reason);
    });

    it('still reports the others when one cannot be read', async () => {
        const result = await run({ ...withWs, composer: composerLock([COMMONMARK]) });

        expect(result.young).toHaveLength(1);
        expect(result.unreadable).toHaveLength(1);
    });

    it('does not date a package from elsewhere by what npm says of the same name', async () => {
        const fork = { version: '7.5.16', resolved: 'git+ssh://git@github.com/someone/ws.git#0123' };
        const result = await run(
            { npm: npmLock({ 'node_modules/ws': entry('ws', '8.23.4'), 'node_modules/a/node_modules/ws': fork }) },
            { times: { ws: { '8.23.4': THREE_DAYS_BEFORE, '7.5.16': '2026-12-18T17:28:10.094Z' } } },
        );

        expect(result.young).toEqual([]);
        expect(result.unreadable).toEqual([expect.stringContaining('npm ws@7.5.16: it does not come from')]);
    });
});

describe('cli', () => {
    const SHA = { base: 'b'.repeat(40), head: 'c'.repeat(40) };
    const young = {
        'package-lock.json': npmLock({ 'node_modules/ws': entry('ws', '8.23.4') }),
        'composer.lock': composerLock([COMMONMARK]),
    };
    const none = { 'package-lock.json': npmLock({}), 'composer.lock': composerLock() };

    // Plays git: which names it knows, and what each commit holds.
    const start = async (
        args,
        {
            files = { [SHA.base]: none, [SHA.head]: young },
            npmrc = 'min-release-age=3\n',
            times = { '8.23.4': '2026-12-18T17:26:21.695Z' },
        } = {},
    ) => {
        const lines = { out: [], err: [], git: [] };
        const status = await cli({
            args,
            npmrc,
            now: Date.parse(AT),
            git: (parameters) => {
                lines.git.push(parameters);
                if (parameters[0] === 'rev-parse') {
                    const sha = SHA[parameters.at(-1).replace('^{commit}', '')];
                    return sha ? { status: 0, stdout: `${sha}\n` } : { status: 1, stdout: '' };
                }
                const [sha, file] = parameters[1].split(':');
                const content = files[sha][file];
                if (content === undefined)
                    return { status: 128, stdout: '', stderr: `fatal: path '${file}' does not exist` };
                return { status: 0, stdout: typeof content === 'string' ? content : JSON.stringify(content) };
            },
            timesOf: async () => times,
            out: (line) => lines.out.push(line),
            err: (line) => lines.err.push(line),
        });
        return { status, out: lines.out.join('\n'), err: lines.err.join('\n'), git: lines.git };
    };

    it('exits 1 and names what is too young, with its age rounded down', async () => {
        const { status, err } = await start(['base', 'head']);

        expect(status).toBe(1);
        expect(err).toContain('Less than 3 days old on 2026-12-19T12:00:00.000Z — 2 of the 2 added:');
        expect(err).toMatch(/0\.7 days {2}npm {2}ws@8\.23\.4\n.*1\.3 days {2}composer {2}league\/commonmark@2\.10\.15/);
    });

    it('never prints three days for a version it refuses', async () => {
        // 2.96 days: rounded to the nearest it would read "3.0 days", and look accepted.
        const { status, err } = await start(['base', 'head'], { times: { '8.23.4': '2026-12-16T13:00:00.000Z' } });

        expect(status).toBe(1);
        expect(err).toContain('2.9 days  npm  ws@8.23.4');
    });

    it('exits 0 when every version has waited, at the date it is given', async () => {
        const { status, out, err } = await start(['base', 'head', '--at=2026-12-22T12:00:00Z']);

        expect({ status, err }).toEqual({ status: 0, err: '' });
        expect(out).toBe('Versions added: 2. None is less than 3 days old on 2026-12-22T12:00:00.000Z.');
    });

    it('says so when nothing is added, instead of vouching for an age', async () => {
        const { status, out } = await start(['base', 'base']);

        expect(status).toBe(0);
        expect(out).toBe('The lock files add no version.');
    });

    it('exits 2 when a version cannot be dated, and still names the young ones', async () => {
        const { status, err } = await start(['base', 'head'], { times: {} });

        expect(status).toBe(2);
        expect(err).toContain('Impossible to date — 1 of the 2 added:\n  npm ws@8.23.4: no readable publication date');
        expect(err).toContain('league/commonmark@2.10.15');
    });

    it.each([
        ['no argument', []],
        ['one commit', ['base']],
        ['three commits', ['base', 'head', 'other']],
        ['an option it does not know', ['base', 'head', '--until=2026-12-22T12:00:00Z']],
        ['an option given as a commit', ['--all', 'head']],
    ])('exits 2 with its usage for %s', async (_case, args) => {
        const { status, err, git: asked } = await start(args);

        expect(status).toBe(2);
        expect(err).toContain('Usage: node scripts/lock-ages.js <base> <head> [--at=<date>]');
        expect(asked).toEqual([]);
    });

    it.each([
        ['a date it cannot read', ['base', 'head', '--at=monday'], {}, '--at'],
        ['a commit git does not know', ['base', 'nowhere'], {}, 'git does not know the commit nowhere'],
        ['a first commit git does not know', ['nowhere', 'head'], {}, 'git does not know the commit nowhere'],
        [
            'a lock file that is not there',
            ['base', 'head'],
            { files: { [SHA.base]: none, [SHA.head]: { 'package-lock.json': npmLock({}) } } },
            'composer.lock could not be read at head: fatal: path',
        ],
        [
            'a lock file that is not JSON',
            ['base', 'head'],
            { files: { [SHA.base]: none, [SHA.head]: { ...young, 'package-lock.json': '<<<<<<< HEAD' } } },
            'package-lock.json is not JSON at head',
        ],
        ['an .npmrc without the delay', ['base', 'head'], { npmrc: '' }, 'min-release-age'],
    ])('exits 2 and says why for %s', async (_case, args, options, reason) => {
        const { status, out, err } = await start(args, options);

        expect(status).toBe(2);
        expect(out).toBe('');
        expect(err).toContain('could not be measured');
        expect(err).toContain(reason);
    });

    it('asks git for a commit, so that no name is taken for an option', async () => {
        const { git: asked } = await start(['base', 'head']);

        expect(asked[0]).toEqual(['rev-parse', '--verify', '--quiet', '--end-of-options', 'base^{commit}']);
        expect(asked).toContainEqual(['show', `${SHA.head}:composer.lock`]);
    });
});

describe('gitIn', () => {
    it('runs git in the project, with room for a whole lock file', () => {
        const calls = [];
        gitIn('/project', (...call) => calls.push(call))(['show', 'x']);

        const [command, args, options] = calls[0];
        expect([command, args]).toEqual(['git', ['show', 'x']]);
        expect(options).toMatchObject({ cwd: '/project', encoding: 'utf8' });
        // Node stops at 1 MB by default and cuts the output there.
        expect(options.maxBuffer).toBeGreaterThanOrEqual(64 * 1024 * 1024);
    });
});

// The assembly: the real script and the real git, in a repository of its own. The versions added are
// Composer's, whose dates are in the lock file: nothing here asks a registry.
describe('run as a process', () => {
    let root;
    const start = (...args) =>
        spawnSync(process.execPath, [join(root, 'scripts/lock-ages.js'), ...args], {
            cwd: tmpdir(),
            encoding: 'utf8',
            env: GIT_ENV,
        });

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'lock-ages-'));
        mkdirSync(join(root, 'scripts'));
        for (const name of ['lock-ages.js', 'lock-requirers.js']) {
            cpSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), join(root, 'scripts', name));
        }
        writeFileSync(join(root, 'package.json'), '{"type": "module"}');
        writeFileSync(join(root, '.npmrc'), 'min-release-age=3\n');
        const commit = (packages, message) => {
            writeFileSync(join(root, 'package-lock.json'), JSON.stringify(npmLock({})));
            writeFileSync(join(root, 'composer.lock'), JSON.stringify(composerLock(packages)));
            git(root, 'add', '.');
            git(root, 'commit', '-q', '-m', message);
        };
        git(root, 'init', '-q');
        commit([], 'base');
        commit([COMMONMARK], 'head');
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it.each([
        [1, ['HEAD~1', 'HEAD', '--at=2026-12-19T12:00:00Z'], 'league/commonmark@2.10.15'],
        [0, ['HEAD~1', 'HEAD', '--at=2026-12-22T12:00:00Z'], 'None is less than 3 days old'],
        // Today, whatever day it is: the version only gets older.
        [0, ['HEAD', 'HEAD'], 'add no version'],
        [2, ['HEAD~9', 'HEAD'], 'git does not know the commit HEAD~9'],
    ])('leaves with %i for %j', (status, args, words) => {
        const result = start(...args);

        expect(result.status).toBe(status);
        expect(result.stdout + result.stderr).toContain(words);
    });
});
