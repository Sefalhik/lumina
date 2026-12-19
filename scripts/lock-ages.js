// Lock ages — how long ago was each version that a pull request adds to the lock files published?
// Usage: node scripts/lock-ages.js <base> <head> [--at=<date>]
//
//   git fetch origin pull/<number>/head && node scripts/lock-ages.js origin/main FETCH_HEAD
//
// The project installs no version younger than its release age. The weekly maintenance of the lock
// files did not apply it, and nothing said so: 51 of the 85 versions it added on 2026-12-19 were
// younger (LUMN-165). This measures it, on any two commits. The number of days is read in .npmrc.
//
// --at is the moment to judge from, now by default. Give the date the lock files were built to check
// what applied the delay: measured later, every version has had time to grow old.
//
// Three outcomes:
//   0   every version added is old enough, or none is added
//   1   at least one is too young
//   2   the question has no answer — a commit, a file or a date that cannot be read
// The third is never taken for the first: what cannot be dated is reported, not passed over.
//
// It reads, and changes nothing. npm's dates come from its registry: package-lock.json has none.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameAt, packagesOf } from './lock-requirers.js';

export const REGISTRY = 'https://registry.npmjs.org/';
export const REQUEST_TIMEOUT_MS = 30_000;

const USAGE = 'Usage: node scripts/lock-ages.js <base> <head> [--at=<date>]';
const DAY_MS = 86_400_000;
// A whole date, with its zone: without one, it would be read in the zone of the machine. What follows
// the zone is not looked at here: Date.parse() refuses it.
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/;

/**
 * @typedef {{name: string, version: string, published?: unknown, problem: string|null}} Added
 * @typedef {{npm: unknown, composer: unknown}} Locks
 */

/**
 * The moment a text names, in milliseconds, or null when it names none.
 *
 * @param {unknown} text
 * @returns {number|null}
 */
export function instant(text) {
    const moment = typeof text === 'string' && INSTANT.test(text) ? Date.parse(text) : NaN;
    return Number.isNaN(moment) ? null : moment;
}

/**
 * The release age of the project, in days, from the content of .npmrc.
 *
 * @param {string} npmrc
 * @returns {number}
 */
export function requiredDays(npmrc) {
    const declared = [...npmrc.matchAll(/^min-release-age=(\d+)$/gm)];
    if (declared.length !== 1) throw new Error('.npmrc should declare min-release-age exactly once, in days.');
    return Number(declared[0][1]);
}

/**
 * The versions package-lock.json installs, keyed `name@version`. Left out: a link to a local folder,
 * which downloads nothing, and a package another one ships inside its own archive — it has no archive
 * of its own, and is as old as the one that carries it, which is measured.
 *
 * @param {unknown} lock
 * @returns {Map<string, Added>}
 */
export function npmVersions(lock) {
    return new Map(
        Object.entries(packagesOf(lock))
            .filter(([path, entry]) => path !== '' && !entry.link && !entry.inBundle)
            .map(([path, entry]) => {
                // Under an alias, the folder carries another name than the package.
                const name = String(entry.name ?? nameAt(path));
                const version = String(entry.version);
                const known = entry.version !== undefined && String(entry.resolved).startsWith(REGISTRY);
                const problem = known ? null : `it does not come from ${REGISTRY}, which is what dates a version`;
                return [`${name}@${version}`, { name, version, problem }];
            }),
    );
}

/**
 * The versions composer.lock installs, keyed `name@version`, each with the day Packagist published it.
 * `time` is not read: it is the date of the commit, which its author chooses.
 *
 * @param {unknown} lock
 * @returns {Map<string, Added>}
 */
export function composerVersions(lock) {
    const lists = [lock?.packages, lock?.['packages-dev']];
    if (!lists.every(Array.isArray)) throw new Error('Not a composer.lock: no lists of packages.');
    return new Map(
        lists
            .flat()
            .map((entry) => [
                `${entry.name}@${entry.version}`,
                { name: entry.name, version: entry.version, published: entry['published-time'], problem: null },
            ]),
    );
}

/**
 * The publication date of every version of an npm package, as its registry gives them.
 *
 * @param {string} name
 * @param {typeof fetch} [request]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function npmTimes(name, request = fetch) {
    // Read in a lock file, the name must not be able to point anywhere else in the registry.
    const url = `${REGISTRY}${encodeURIComponent(name)}`;
    const response = await request(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`the registry answered ${response.status}`);
    const times = (await response.json())?.time;
    if (times === null || typeof times !== 'object' || Array.isArray(times)) {
        throw new Error('the registry gave no publication dates');
    }
    return times;
}

/**
 * The entries of `head` that `base` does not have.
 *
 * @param {Map<string, Added>} base
 * @param {Map<string, Added>} head
 * @returns {Added[]}
 */
const added = (base, head) => [...head].filter(([key]) => !base.has(key)).map(([, entry]) => entry);

/**
 * Judges every version `head` adds to `base`, from the moment `at`.
 *
 * @param {{base: Locks, head: Locks, days: number, at: number, timesOf: (name: string) => Promise<Record<string, unknown>>}} options
 * @returns {Promise<{added: number, young: {manager: string, package: string, days: number}[], unreadable: string[]}>}
 */
export async function measure({ base, head, days, at, timesOf }) {
    const npm = added(npmVersions(base.npm), npmVersions(head.npm));
    const composer = added(composerVersions(base.composer), composerVersions(head.composer));

    // One request per package, however many of its versions are added.
    const names = new Set(npm.filter(({ problem }) => problem === null).map(({ name }) => name));
    const answers = new Map(
        await Promise.all(
            [...names].map(async (name) => {
                try {
                    return [name, { times: await timesOf(name), problem: null }];
                } catch (error) {
                    return [name, { times: {}, problem: error.message }];
                }
            }),
        ),
    );

    const dated = [
        ...npm.map((entry) => {
            const answer = answers.get(entry.name);
            return {
                ...entry,
                manager: 'npm',
                published: answer?.times[entry.version],
                problem: entry.problem ?? answer.problem,
            };
        }),
        ...composer.map((entry) => ({ ...entry, manager: 'composer' })),
    ].map(({ manager, name, version, published, problem }) => {
        const moment = instant(published);
        return {
            manager,
            package: `${name}@${version}`,
            days: (at - (moment ?? NaN)) / DAY_MS,
            problem: problem ?? (moment === null ? 'no readable publication date' : null),
        };
    });

    return {
        added: dated.length,
        young: dated
            .filter((entry) => entry.problem === null && entry.days < days)
            .sort((a, b) => a.days - b.days)
            .map(({ manager, package: name, days: age }) => ({ manager, package: name, days: age })),
        unreadable: dated
            .filter(({ problem }) => problem !== null)
            .map((entry) => `${entry.manager} ${entry.package}: ${entry.problem}`),
    };
}

/**
 * Builds the function that runs git in the project. A lock file is larger than the output Node keeps
 * by default, which it would cut without failing the command.
 *
 * @param {string} root
 * @param {typeof spawnSync} [run]
 * @returns {(args: string[]) => {status: number|null, stdout: string, stderr: string}}
 */
export function gitIn(root, run = spawnSync) {
    return (args) => run('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

/**
 * The two lock files of a commit.
 *
 * @param {(args: string[]) => {status: number|null, stdout: string, stderr: string}} git
 * @param {string} ref
 * @returns {Locks}
 */
function locksAt(git, ref) {
    const commit = git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]);
    if (commit.status !== 0) throw new Error(`git does not know the commit ${ref}.`);

    const [npm, composer] = ['package-lock.json', 'composer.lock'].map((file) => {
        const shown = git(['show', `${commit.stdout.trim()}:${file}`]);
        if (shown.status !== 0) throw new Error(`${file} could not be read at ${ref}: ${shown.stderr}`);
        try {
            return JSON.parse(shown.stdout);
        } catch (error) {
            throw new Error(`${file} is not JSON at ${ref}: ${error.message}`, { cause: error });
        }
    });
    return { npm, composer };
}

/**
 * The command line: measures, prints the verdict, returns the exit code.
 *
 * @param {{
 *   args: string[],
 *   npmrc: string,
 *   now: number,
 *   git: (args: string[]) => {status: number|null, stdout: string, stderr: string},
 *   timesOf: (name: string) => Promise<Record<string, unknown>>,
 *   out: (line: string) => void,
 *   err: (line: string) => void,
 * }} options
 * @returns {Promise<number>}
 */
export async function cli({ args, npmrc, now, git, timesOf, out, err }) {
    const given = args.find((argument) => argument.startsWith('--at='))?.slice('--at='.length);
    const refs = args.filter((argument) => !argument.startsWith('--at='));
    if (refs.length !== 2 || refs.some((ref) => ref.startsWith('-'))) {
        err(USAGE);
        return 2;
    }

    try {
        const at = given === undefined ? now : instant(given);
        if (at === null) throw new Error(`--at=${given} is not a date like 2026-12-21T08:00:00Z.`);
        const days = requiredDays(npmrc);
        const [base, head] = refs.map((ref) => locksAt(git, ref));
        const { added: total, young, unreadable } = await measure({ base, head, days, at, timesOf });
        const moment = new Date(at).toISOString();

        if (young.length > 0) {
            err(`Less than ${days} days old on ${moment} — ${young.length} of the ${total} added:`);
            // Rounded down: a version refused at 2.96 days must not read as "3.0 days".
            young.forEach((entry) =>
                err(`  ${(Math.floor(entry.days * 10) / 10).toFixed(1)} days  ${entry.manager}  ${entry.package}`),
            );
        }
        if (unreadable.length > 0) {
            err(`Impossible to date — ${unreadable.length} of the ${total} added:`);
            unreadable.forEach((line) => err(`  ${line}`));
            return 2;
        }
        if (young.length > 0) return 1;

        out(
            total === 0
                ? 'The lock files add no version.'
                : `Versions added: ${total}. None is less than ${days} days old on ${moment}.`,
        );
        return 0;
    } catch (error) {
        err(`The age of the versions could not be measured: ${error.message}`);
        return 2;
    }
}

// Run as a child process by the test suite, as audit-advisories.js is: coverage, collected in the
// test process, cannot see this block.
/* v8 ignore next 6 */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const npmrc = readFileSync(join(root, '.npmrc'), 'utf8');
    const io = { now: Date.now(), timesOf: npmTimes, out: console.log, err: console.error };
    process.exitCode = await cli({ args: process.argv.slice(2), npmrc, git: gitIn(root), ...io });
}
