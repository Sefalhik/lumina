// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { BASH, locate, runSandboxed, waitForGroup } from './support/sandbox.js';

// runSandboxed is what every test of a shell script runs it through (LUMN-154). Under Fedora, a
// bash started by Node loaded ~/.bashrc, then /etc/bashrc, whose command_not_found_handle looped
// without end on a reduced PATH: about 2,400 processes, the machine at a load of 780, the suite
// never answering.
const SLEEP = locate('sleep');

const directories = [];

afterEach(() => {
    directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));
});

function scratch() {
    const directory = mkdtempSync(join(tmpdir(), 'sandbox-support-'));
    directories.push(directory);
    return directory;
}

// Gone, or a zombie waiting to be reaped: in either case, no longer running.
function hasEnded(pid) {
    try {
        process.kill(pid, 0);
    } catch (error) {
        if (error.code === 'ESRCH') {
            return true;
        }
        throw error;
    }
    try {
        return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].startsWith('Z');
    } catch (error) {
        // Reaped between the two questions.
        if (error.code === 'ENOENT') {
            return true;
        }
        throw error;
    }
}

describe('locate — the real tools a sandbox is given', () => {
    function onPath(...directories) {
        vi.stubEnv('PATH', directories.join(delimiter));
    }

    it('returns the first executable of that name on PATH, past a directory missing and a file it cannot run', () => {
        const [unrunnable, first, second] = [scratch(), scratch(), scratch()];
        writeFileSync(join(unrunnable, 'tool'), '', { mode: 0o644 });
        writeFileSync(join(first, 'tool'), '', { mode: 0o755 });
        writeFileSync(join(second, 'tool'), '', { mode: 0o755 });
        try {
            onPath(first, second);
            expect(locate('tool')).toBe(join(first, 'tool'));

            onPath(join(scratch(), 'missing'), unrunnable, second, first);
            expect(locate('tool')).toBe(join(second, 'tool'));
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it('fails, naming the tool, when no executable of that name is on PATH', () => {
        const directory = scratch();
        writeFileSync(join(directory, 'tool'), '', { mode: 0o644 });
        try {
            onPath(directory);

            expect(() => locate('tool')).toThrow('tool is needed by a script under test and was not found on PATH.');
        } finally {
            vi.unstubAllEnvs();
        }
    });
});

describe('runSandboxed — what it hands the script', () => {
    it('returns what spawnSync returns: the status and both streams', () => {
        const result = runSandboxed(BASH, ['-c', 'printf out; printf err >&2; exit 3'], { encoding: 'utf8' });

        expect(result).toMatchObject({ status: 3, stdout: 'out', stderr: 'err' });
    });

    it('gives it a file for standard input, never a socket', () => {
        const script = '[[ -S /dev/stdin ]] && printf socket || { [[ -f /dev/stdin ]] && printf file; }';

        expect(runSandboxed(BASH, ['-c', script], { encoding: 'utf8' }).stdout).toBe('file');
        // What it replaces, on this machine: without it, the same question answers "socket".
        // unsandboxed: the default spawnSync is what this test compares runSandboxed with.
        expect(spawnSync(BASH, ['-c', script], { encoding: 'utf8' }).stdout).toBe('socket');
    });

    it('hands it its input on standard input, and an empty one when there is none', () => {
        const read = 'IFS= read -r line; printf "[%s]" "$line"';

        expect(runSandboxed(BASH, ['-c', read], { encoding: 'utf8', input: 'yes\n' }).stdout).toBe('[yes]');
        expect(runSandboxed(BASH, ['-c', read], { encoding: 'utf8' }).stdout).toBe('[]');
    });
});

describe('runSandboxed — nothing of the user comes in', () => {
    // A ~/.bashrc that leaves a mark when it is read: in a HOME of the test's, not the developer's.
    function trappedHome() {
        const home = scratch();
        writeFileSync(join(home, '.bashrc'), 'printf "%s\\n" "$$" >> "$HOME/sprung"\n');
        return home;
    }

    it('loads no startup file of the user, in the script nor in the shells it starts', () => {
        const home = trappedHome();
        const result = runSandboxed(BASH, ['-c', `${BASH} -c :`], { env: { HOME: home } });

        expect(result.status).toBe(0);
        expect(existsSync(join(home, 'sprung'))).toBe(false);
    });

    it('is the reason: started as spawnSync starts it, the same bash springs the trap', () => {
        // Proof the trap works on this machine, without which the test above would prove nothing.
        const home = trappedHome();
        // unsandboxed: springing the trap is what this test proves possible.
        spawnSync(BASH, ['-c', ':'], { env: { HOME: home } });

        expect(existsSync(join(home, 'sprung'))).toBe(true);
    });
});

describe('runSandboxed — nothing outlives the test', () => {
    // It ignores TERM, as a script that traps it to clean up may: only SIGKILL stops it in time.
    it('fails a script that does not return, within its limit, and kills all it started', () => {
        const pids = join(scratch(), 'pids');
        const script = `trap '' TERM; ${SLEEP} 8 & printf '%s %s' "$$" "$!" > '${pids}'; wait`;
        const started = Date.now();

        expect(() => runSandboxed(BASH, ['-c', script], { timeoutSeconds: 1 })).toThrow(
            `${BASH} did not return within 1 s: it was stopped, with every process it started.`,
        );
        expect(Date.now() - started).toBeLessThan(5000);
        readFileSync(pids, 'utf8')
            .split(' ')
            .map(Number)
            .forEach((pid) => expect(hasEnded(pid), `process ${pid} still runs`).toBe(true));
    });

    // What a script starts is part of its run: release.sh returns while the copies of its output
    // still finish the file, and cutting them short changed what the test saw.
    it('waits for what a script that returned left running, and returns once it has ended', () => {
        const result = runSandboxed(BASH, ['-c', `${SLEEP} 1 > /dev/null 2>&1 & printf '%s' "$!"`], {
            encoding: 'utf8',
        });

        expect(result.status).toBe(0);
        expect(hasEnded(Number(result.stdout))).toBe(true);
    });

    it('fails a script whose leftovers still run at the limit, and kills them', () => {
        const pids = join(scratch(), 'pids');
        const script = `${SLEEP} 300 > /dev/null 2>&1 & printf '%s' "$!" > '${pids}'`;
        const started = Date.now();

        expect(() => runSandboxed(BASH, ['-c', script], { timeoutSeconds: 1 })).toThrow(
            `${BASH} returned, but what it started still ran after 1 s: it was stopped.`,
        );
        expect(Date.now() - started).toBeLessThan(5000);
        expect(hasEnded(Number(readFileSync(pids, 'utf8')))).toBe(true);
    });

    it('lets a script that returns in time return, its status unchanged', () => {
        const result = runSandboxed(BASH, ['-c', `${SLEEP} 0.2; exit 4`], { timeoutSeconds: 1 });

        expect(result.status).toBe(4);
    });
});

describe('waitForGroup — a group ends with its last process', () => {
    // A leader that returns at once and leaves a process of its own in the group: the shape of a
    // deployment killed outright, whose build outlives its bash by a moment.
    async function groupOutliving(seconds) {
        const leader = spawn(BASH, ['-c', `${SLEEP} ${seconds} > /dev/null & printf '%s' "$!"`], {
            detached: true,
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        let member = '';
        leader.stdout.on('data', (chunk) => (member += chunk));
        await new Promise((resolve) => leader.on('close', resolve));
        return { pgid: leader.pid, member: Number(member) };
    }

    it('returns once every process of the group has ended, not when its leader has', async () => {
        const { pgid, member } = await groupOutliving(1);
        expect(hasEnded(member)).toBe(false);

        waitForGroup(pgid);

        expect(hasEnded(member)).toBe(true);
    });

    it('fails, naming the group, when a process of it outlives the limit', async () => {
        const { pgid, member } = await groupOutliving(30);
        try {
            expect(() => waitForGroup(pgid, 200)).toThrow(`Process group ${pgid} still had a process after 200 ms.`);
            expect(hasEnded(member)).toBe(false);
        } finally {
            process.kill(-pgid, 'SIGKILL');
        }
    });
});

describe('runSandboxed — what it leaves to its caller', () => {
    it('kills no group when nothing could be started, and returns the error', () => {
        // Group -0 is the caller's own. Were it killed, this test would not get to its assertion.
        const result = runSandboxed(BASH, ['-c', ':'], { cwd: join(scratch(), 'missing') });

        expect(result.pid).toBe(0);
        expect(result.error?.code).toBe('ENOENT');
    });

    it('leaves no file and no open descriptor behind, whether the script returned or was stopped', () => {
        const temporary = scratch();
        vi.stubEnv('TMPDIR', temporary);
        try {
            const descriptors = readdirSync('/proc/self/fd').length;

            runSandboxed(BASH, ['-c', ':'], { input: 'something' });
            expect(() => runSandboxed(BASH, ['-c', `${SLEEP} 5`], { timeoutSeconds: 1 })).toThrow(
                'did not return within 1 s',
            );

            expect(readdirSync('/proc/self/fd')).toHaveLength(descriptors);
            expect(readdirSync(temporary)).toEqual([]);
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
