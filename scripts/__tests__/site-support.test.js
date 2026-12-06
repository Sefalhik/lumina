// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASH, fillPath, runSandboxed } from './support/sandbox.js';
import { GIT_ENV, LOCK_STATE, holdLock, isLocked, paths } from './support/site.js';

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
