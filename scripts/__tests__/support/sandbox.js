// Shared by the tests that run a real shell script: a PATH that contains nothing but what the test
// put there, and stand-ins that keep a journal of how they were called.
//
// A script under test can then only reach the real tools it was given and the stand-ins: nothing
// leaves the machine, nothing is installed, and a tool the script starts calling without it being
// listed fails the suite instead of quietly running the developer's own.
import { spawnSync } from 'node:child_process';
import {
    accessSync,
    chmodSync,
    closeSync,
    constants,
    existsSync,
    mkdirSync,
    mkdtempSync,
    openSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

export function isExecutable(path) {
    try {
        accessSync(path, constants.X_OK);
        return true;
    } catch {
        return false;
    }
}

/**
 * The absolute path of a real tool, looked up on the PATH of the test process.
 *
 * @param {string} tool
 * @returns {string}
 */
export function locate(tool) {
    const found = process.env.PATH.split(delimiter)
        .map((directory) => join(directory, tool))
        .find(isExecutable);
    if (!found) {
        throw new Error(`${tool} is needed by a script under test and was not found on PATH.`);
    }
    return found;
}

export const BASH = locate('bash');
const SETSID = locate('setsid');

/** How long a script under test may run before its test fails: a hang ends the test, not the suite. */
export const SANDBOX_TIMEOUT_SECONDS = 30;

/**
 * Runs a script under test as spawnSync does, with two differences that keep the developer's
 * machine out of the verdict and the suite out of a hang (LUMN-154).
 *
 * Its standard input is a file, never the socket Node gives by default. A non-interactive bash whose
 * stdin is a socket believes sshd started it, and loads ~/.bashrc: the developer's PATH ahead of the
 * sandbox's, and under Fedora /etc/bashrc, whose command_not_found_handle looped without end on a
 * reduced PATH. The file is inherited by every process the script starts, so none of them loads it.
 *
 * It runs in a session of its own, for a bounded time, and what it started is part of the run: the
 * copies of its output that finish a file once it has returned, say. The run ends when the last
 * process of the session does, never cut short; whatever is still running at the limit is killed,
 * and the test fails. Nothing outlives the test, and the script is not changed by being tested.
 *
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').SpawnSyncOptions & {timeoutSeconds?: number}} [options]
 *        `input` is what the script reads on stdin
 * @returns {import('node:child_process').SpawnSyncReturns<string>}
 */
export function runSandboxed(command, args, { input = '', timeoutSeconds = SANDBOX_TIMEOUT_SECONDS, ...options } = {}) {
    const directory = mkdtempSync(join(tmpdir(), 'sandboxed-stdin-'));
    const file = join(directory, 'stdin');
    writeFileSync(file, input);
    const stdin = openSync(file, 'r');
    const deadline = Date.now() + timeoutSeconds * 1000;
    try {
        // setsid makes the script the leader of a new session and process group, then becomes it:
        // the pid Node sees is the group's, and killing the group reaches everything it started.
        const result = spawnSync(SETSID, [command, ...args], {
            ...options,
            stdio: [stdin, 'pipe', 'pipe'],
            timeout: timeoutSeconds * 1000,
            killSignal: 'SIGKILL',
        });
        // A pid of 0 means nothing was started — a missing cwd, no task left under a cap — and
        // killing group -0 would be killing the caller's own: the test runner and whatever ran it.
        if (!(result.pid > 0)) {
            return result;
        }
        const returned = result.error?.code !== 'ETIMEDOUT';
        if (returned && groupEndsBy(result.pid, deadline)) {
            return result;
        }
        signalGroup(result.pid, 'SIGKILL');
        waitForGroup(result.pid);
        throw new Error(
            returned
                ? `${command} returned, but what it started still ran after ${timeoutSeconds} s: it was stopped.`
                : `${command} did not return within ${timeoutSeconds} s: it was stopped, with every process it started.`,
        );
    } finally {
        closeSync(stdin);
        rmSync(directory, { recursive: true, force: true });
    }
}

/**
 * Blocks the caller for a time, without spinning.
 *
 * @param {number} milliseconds
 */
export const pause = (milliseconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);

// Whether a group has no process left by a deadline, asked every 20 ms until then.
function groupEndsBy(pgid, deadline) {
    while (signalGroup(pgid, 0)) {
        if (Date.now() > deadline) {
            return false;
        }
        pause(20);
    }
    return true;
}

/**
 * Waits until no process of a group is left. A group killed outright ends one process at a time,
 * and its leader may be gone before what it started: a build that still holds a lock, say. What a
 * test then reads is only settled once the whole group is.
 *
 * @param {number} pgid
 * @param {number} [timeoutMs]
 */
export function waitForGroup(pgid, timeoutMs = 10000) {
    if (!groupEndsBy(pgid, Date.now() + timeoutMs)) {
        throw new Error(`Process group ${pgid} still had a process after ${timeoutMs} ms.`);
    }
}

// Sends a signal to every process of a group — 0 sends none, and only asks whether one is left.
// False when none is: the usual case, everything the group started has ended.
function signalGroup(pgid, signal) {
    try {
        process.kill(-pgid, signal);
        return true;
    } catch (error) {
        // Only ESRCH means the group is gone. Anything else — EPERM, a group of another user — is
        // a state nobody knows, and must not read as gone. No test causes one: that would take a
        // process the test does not own. Kept without a test, by decision (LUMN-154, 2026-12-07).
        if (error.code !== 'ESRCH') {
            throw error;
        }
        return false;
    }
}

// First lines of every stand-in: its name and arguments, appended to the journal named by
// STUB_LOG, one call per line.
export const JOURNAL = `#!${BASH}
{ printf '%s' "\${0##*/}"; printf '\\x1f%s' "$@"; printf '\\n'; } >> "$STUB_LOG"`;

// What a stand-in for curl was asked, the way the scripts ask it: where the answer goes, the method, the address
// and the body, in $out, $method, $url and $data. To follow JOURNAL. The address comes last, after options this
// passes over.
export const CURL_REQUEST = `out=""; method=GET; url=""; data=""
while (( $# )); do
  case "$1" in
    -o) out="$2"; shift ;;
    -X) method="$2"; shift ;;
    --data) data="$2"; shift ;;
    *) url="$1" ;;
  esac
  shift
done`;

/**
 * Fills a directory meant to be the whole PATH of a script under test.
 *
 * @param {string} directory
 * @param {{real?: string[], standins?: Record<string, string>}} tools  real tools are linked, stand-ins are written
 */
export function fillPath(directory, { real = [], standins = {} }) {
    mkdirSync(directory, { recursive: true });
    real.forEach((tool) => symlinkSync(locate(tool), join(directory, tool)));
    Object.entries(standins).forEach(([tool, source]) => {
        writeFileSync(join(directory, tool), source);
        chmodSync(join(directory, tool), 0o755);
    });
}

/**
 * The calls the stand-ins recorded, in order, each as [tool, ...arguments].
 *
 * @param {string} journal
 * @returns {string[][]}
 */
export function callsIn(journal) {
    if (!existsSync(journal)) {
        return [];
    }
    return readFileSync(journal, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => line.split('\x1f'));
}

/**
 * A tool that does its work, except at one call the test chooses, where it fails the way a full
 * disk makes it fail. STUB_FULL names that call — `cp#2` is the second time cp is run — and
 * STUB_DIR is where the calls are counted.
 *
 * One stand-in per tool lets a test walk a script write by write, and ask after each failure what
 * state it left behind.
 *
 * @param {string} tool
 * @returns {string}
 */
export function failingWhenFull(tool) {
    return `#!${BASH}
count=0
[[ -f "$STUB_DIR/${tool}.calls" ]] && read -r count < "$STUB_DIR/${tool}.calls"
count=$((count + 1))
printf '%s\\n' "$count" > "$STUB_DIR/${tool}.calls"
if [[ "\${STUB_FULL:-}" == "${tool}#$count" ]]; then
  printf '${tool}: write error: No space left on device\\n' >&2
  exit 1
fi
exec ${locate(tool)} "$@"
`;
}
