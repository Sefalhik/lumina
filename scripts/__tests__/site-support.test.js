// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASH, fillPath, pause, runSandboxed } from './support/sandbox.js';
import { GIT_ENV, LOCK_STATE, git, holdLock, isLocked, knows, loosen, paths } from './support/site.js';

// The deployment lock as the tests of the deployment scripts read it. A check that could not run
// once read as a lock held: a test that expected one passed whatever the truth was.
const directories = [];
const releases = [];

afterEach(() => {
    releases.splice(0).forEach((release) => release());
    directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));
});

function scratch() {
    const directory = mkdtempSync(join(tmpdir(), 'site-support-'));
    directories.push(directory);
    return directory;
}

// A site with nothing but the directory its lock lives in.
function site() {
    const root = scratch();
    mkdirSync(join(root, 'shared'));
    return root;
}

function held(site) {
    releases.push(holdLock(site));
}

describe('isLocked', () => {
    it('answers false for a lock nobody holds, and true while one is held', () => {
        const free = site();
        expect(isLocked(free)).toBe(false);

        const taken = site();
        held(taken);
        expect(isLocked(taken)).toBe(true);
    });

    it('fails, naming the lock, when flock cannot open it', () => {
        const missing = join(scratch(), 'missing');
        const lock = paths(missing).lock;

        expect(() => isLocked(missing)).toThrow(`flock could not tell whether ${lock} is held: flock: `);
        expect(() => isLocked(missing)).toThrow(lock + ':');
    });

    it('fails, naming the lock, when flock cannot be started', () => {
        const free = site();
        const path = GIT_ENV.PATH;
        GIT_ENV.PATH = scratch();
        try {
            expect(() => isLocked(free)).toThrow(
                `flock could not tell whether ${paths(free).lock} is held: spawnSync flock ENOENT`,
            );
        } finally {
            GIT_ENV.PATH = path;
        }
    });
});

describe('LOCK_STATE', () => {
    // A stand-in reduced to the line, on a PATH that holds flock or nothing.
    function stateOf(lock, { flock = true } = {}) {
        const bin = join(scratch(), 'bin');
        fillPath(bin, { real: flock ? ['flock'] : [] });
        const script = `${LOCK_STATE}\nprintf '%s' "$lock_state"`;
        return runSandboxed(BASH, ['-c', script], { encoding: 'utf8', env: { PATH: bin, STUB_LOCK: lock } }).stdout;
    }

    it('says free for a lock nobody holds, and held while one is', () => {
        const free = site();
        expect(stateOf(paths(free).lock)).toBe('free');

        const taken = site();
        held(taken);
        expect(stateOf(paths(taken).lock)).toBe('held');
    });

    it('says unknown, never held, when the lock file cannot be opened', () => {
        expect(stateOf(paths(join(scratch(), 'missing')).lock)).toBe('unknown');
    });

    it('says unknown, never held, when flock cannot run', () => {
        expect(stateOf(paths(site()).lock, { flock: false })).toBe('unknown');
    });

    it('lets go of the lock it asked for: the stand-in does not hold it afterwards', () => {
        const lock = paths(site()).lock;
        const bin = join(scratch(), 'bin');
        fillPath(bin, { real: ['flock'] });
        const script = `${LOCK_STATE}\nexec 9>> "$STUB_LOCK"\nflock --nonblock 9 && printf '%s, then free' "$lock_state"`;

        const result = runSandboxed(BASH, ['-c', script], { encoding: 'utf8', env: { PATH: bin, STUB_LOCK: lock } });

        expect(result.stdout).toBe('free, then free');
    });
});

describe('git', () => {
    it('returns what git printed, trimmed', () => {
        const repository = scratch();
        git(repository, 'init', '--quiet');

        expect(git(repository, 'rev-parse', '--is-inside-work-tree')).toBe('true');
    });

    it('fails, naming the command and what git said, where git refuses', () => {
        expect(() => git(scratch(), 'rev-parse', 'HEAD')).toThrow(/^git rev-parse HEAD failed: fatal/);
    });
});

describe('holdLock', () => {
    it('fails within its limit when another process holds the lock, and leaves no holder behind', () => {
        const taken = site();
        const release = holdLock(taken);
        const started = Date.now();

        expect(() => holdLock(taken, { timeoutMs: 200 })).toThrow(
            'The deployment lock could not be taken for the test.',
        );
        expect(Date.now() - started).toBeLessThan(2000);

        // A holder left behind would be waiting on the lock, and take it as soon as the first lets go.
        release();
        const deadline = Date.now() + 2000;
        while (isLocked(taken) && Date.now() < deadline) {
            pause(20);
        }
        pause(200);
        expect(isLocked(taken)).toBe(false);
    });
});

describe('holdLock — how it waits', () => {
    // It once asked again and again, without a pause, for up to 5 s: under load, it took the
    // processor from the very process it was waiting for. The time of this thread alone is
    // measured, so that other tests running meanwhile do not count; a loaded machine can only give
    // the loop less of it, never make this test fail.
    it('waits without spinning: 400 ms of waiting cost far less than 400 ms of processor', () => {
        const taken = site();
        held(taken);
        const before = process.threadCpuUsage();

        expect(() => holdLock(taken, { timeoutMs: 400 })).toThrow('could not be taken');

        const { user, system } = process.threadCpuUsage(before);
        expect((user + system) / 1000).toBeLessThan(200);
    });
});

describe('holdLock — what it leaves behind', () => {
    it('leaves nothing in the temporary directory, whether it took the lock or not', () => {
        const temporary = scratch();
        const taken = site();
        vi.stubEnv('TMPDIR', temporary);
        try {
            const letGo = holdLock(taken);
            expect(readdirSync(temporary)).toHaveLength(1);
            expect(() => holdLock(taken, { timeoutMs: 100 })).toThrow('could not be taken');
            expect(readdirSync(temporary)).toHaveLength(1);
            letGo();

            expect(readdirSync(temporary)).toEqual([]);
        } finally {
            vi.unstubAllEnvs();
        }
    });
});

describe('loosen', () => {
    // A bare repository whose objects are all in one pack.
    function packed() {
        const root = scratch();
        const work = join(root, 'work');
        mkdirSync(work);
        git(work, 'init', '--quiet');
        writeFileSync(join(work, 'page.txt'), 'first\n');
        git(work, 'add', 'page.txt');
        git(work, 'commit', '--quiet', '-m', 'first');
        git(root, 'clone', '--quiet', '--bare', 'work', 'repo.git');
        const repository = join(root, 'repo.git');
        git(repository, 'repack', '-a', '-d', '-q');
        return repository;
    }
    const packsOf = (repository) =>
        readdirSync(join(repository, 'objects', 'pack')).filter((file) => file.endsWith('.pack'));

    it('turns every pack into loose objects, and loses none', () => {
        const repository = packed();
        const head = git(repository, 'rev-parse', 'HEAD');
        expect(packsOf(repository)).toHaveLength(1);

        loosen(repository);

        expect(packsOf(repository)).toEqual([]);
        expect(knows(repository, head)).toBe(true);
        expect(knows(repository, `${head}^{tree}`)).toBe(true);
    });

    it('fails, saying git refused, on a pack it cannot read', () => {
        const repository = packed();
        // git leaves its packs read-only.
        const pack = join(repository, 'objects', 'pack', packsOf(repository)[0]);
        chmodSync(pack, 0o644);
        writeFileSync(pack, 'not a pack');

        expect(() => loosen(repository)).toThrow(/^git unpack-objects failed: /);
    });
});
