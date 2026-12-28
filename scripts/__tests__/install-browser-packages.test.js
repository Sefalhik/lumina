// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOURNAL, callsIn, fillPath, runSandboxed } from './support/sandbox.js';

/**
 * The real script, on a PATH where sudo runs what it is given as the test's own user, and where nothing is
 * installed: apt-get and Playwright are played, with the answers of the real ones. Those were heard on Ubuntu
 * 26.04, in a container, on 2026-12-28 — docs/testing/playwright-environments.md. A first version of this script
 * passed tests written before listening, and broke packages.
 */
const SCRIPT = fileURLToPath(new URL('../install-browser-packages.sh', import.meta.url));

const SUDO = `${JOURNAL}\nexec "$@"\n`;
const SLEEP = `${JOURNAL}\n`;
// `timeout` itself is not real: a test that waits forty seconds is a test nobody runs.
const TIMEOUT = `${JOURNAL}\nshift 2\nexec "$@"\n`;
// Each kind of call takes its own turns: the statuses the test chose, in order, then success.
const TURN = `
turn() {
  local file="$STUB_DIR/$1" n
  n=$(cat "$file" 2>/dev/null || echo 0); echo $((n + 1)) > "$file"
  read -ra planned <<< "$2"
  ANSWER=\${planned[n]:-$3}
}`;
const APT = `${JOURNAL}${TURN}
case " $* " in
  *" update "*) turn update "$STUB_UPDATE" 0; [[ -f "$APT_MIRRORS" ]] && cp "$APT_MIRRORS" "$STUB_DIR/mirrors" ;;
  *" --download-only "*) turn download "$STUB_DOWNLOAD" 0; ((ANSWER == 0)) && : > "$STUB_DIR/received" ;;
  *" --no-download "*)
    turn install "$STUB_INSTALL" 0
    [[ -f "$STUB_DIR/received" ]] || ANSWER=100
    ((ANSWER == 0)) && : > "$STUB_DIR/installed" ;;
  *) ANSWER=99 ;;
esac
exit "$ANSWER"
`;
// What Playwright answers: "missing" until the installation, unless the test has it say something else.
const NPX = `${JOURNAL}${TURN}
default=missing; [[ -f "$STUB_DIR/installed" ]] && default=nothing
turn npx "$STUB_PLAYWRIGHT" "$default"
case "$ANSWER" in
  nothing) echo 'All system dependencies are installed.' ;;
  missing) printf 'Missing system dependencies (3):\\n  gstreamer1.0-libav\\n  libavif16\\n  libstdc++6\\n'; exit 1 ;;
  empty-lists) printf "Failed to install browser dependencies\\nError: 'apt-get install -s' exited with code 100:\\nE: Unable to locate package gstreamer1.0-libav\\n"; exit 1 ;;
  killed) echo 'Killed'; exit 137 ;;
  unknown-system) echo 'Cannot install dependencies for ubuntu28.04-x64 with Playwright 1.66.1!' ;;
esac
`;

const AZURE = 'http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\n';
const OTHERS = 'https://archive.ubuntu.com/ubuntu/\tpriority:2\nhttps://security.ubuntu.com/ubuntu/\tpriority:3\n';
const PACKAGES = ['gstreamer1.0-libav', 'libavif16', 'libstdc++6'];
const APT_GET = ['apt-get', '--yes', '--no-install-recommends', '-o', 'DPkg::Lock::Timeout=30'];

const sandboxes = [];
afterEach(() => sandboxes.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

/** Runs the script where each command answers as told: statuses, one a turn. */
function run({
    args = ['webkit'],
    update = '',
    download = '',
    install = '',
    playwright = '',
    mirrors = AZURE + OTHERS,
} = {}) {
    const root = mkdtempSync(join(tmpdir(), 'browser-packages-'));
    sandboxes.push(root);
    const [bin, stub] = ['bin', 'stub'].map((name) => join(root, name));
    mkdirSync(stub);
    fillPath(bin, {
        real: ['bash', 'env', 'grep', 'sed', 'cat', 'cp'],
        standins: { sudo: SUDO, timeout: TIMEOUT, sleep: SLEEP, 'apt-get': APT, npx: NPX },
    });
    const list = join(root, 'apt-mirrors.txt');
    if (mirrors !== null) writeFileSync(list, mirrors);

    const result = runSandboxed(join(bin, 'bash'), [SCRIPT, ...args], {
        encoding: 'utf8',
        env: {
            PATH: bin,
            STUB_DIR: stub,
            STUB_LOG: join(root, 'calls.log'),
            STUB_UPDATE: update,
            STUB_DOWNLOAD: download,
            STUB_INSTALL: install,
            STUB_PLAYWRIGHT: playwright,
            APT_MIRRORS: list,
        },
    });
    const calls = callsIn(join(root, 'calls.log'));
    const apt = calls.filter(([tool]) => tool === 'apt-get');
    return {
        ...result,
        calls,
        apt,
        steps: apt.map((call) =>
            call.includes('update')
                ? 'lists'
                : call.includes('--download-only')
                  ? 'receive'
                  : call.includes('--no-download')
                    ? 'install'
                    : '?',
        ),
        warnings: result.stdout.split('\n').filter((line) => line.startsWith('::warning')),
        errors: result.stdout.split('\n').filter((line) => line.startsWith('::error')),
        mirrorsLastUsed: existsSync(join(stub, 'mirrors')) ? readFileSync(join(stub, 'mirrors'), 'utf8') : null,
        mirrors: existsSync(list) ? readFileSync(list, 'utf8') : null,
    };
}

const ATTEMPT = ['lists', 'receive'];

describe('install-browser-packages.sh — the mirror is well', () => {
    it('receives what Playwright says is missing, installs it, and asks again', () => {
        const result = run();

        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(result.stdout).toContain('webkit has all the system packages it needs.\n');
        expect(result.apt).toEqual([
            [...APT_GET, 'update'],
            [...APT_GET, 'install', '--download-only', ...PACKAGES],
            [...APT_GET, 'install', '--no-download', ...PACKAGES],
        ]);
        expect(result.warnings).toEqual([]);
        expect(result.mirrors).toBe(AZURE + OTHERS);
        const asked = result.calls.filter(([tool]) => tool === 'npx');
        expect(asked).toEqual(Array(2).fill(['npx', 'playwright', 'install-deps', '--dry-run', 'webkit']));
    });

    it('gives a limit to what uses the network, and never to the installation', () => {
        // Cut while it installs, apt leaves packages "in a mess": the first version of this script did that.
        const bounded = run().calls.filter(([tool]) => tool === 'timeout');

        expect(bounded.map((call) => call.slice(0, 3))).toEqual(Array(2).fill(['timeout', '--kill-after=5', '40']));
        expect(bounded.some((call) => call.includes('--no-download'))).toBe(false);
    });

    it('does all of it as root, and asks nobody anything', () => {
        const asRoot = run().calls.filter(([tool]) => tool === 'sudo');

        expect(asRoot.map(([, command]) => command)).toEqual(['timeout', 'timeout', 'env']);
        expect(asRoot[2]).toEqual([
            'sudo',
            'env',
            'DEBIAN_FRONTEND=noninteractive',
            ...APT_GET,
            'install',
            '--no-download',
            ...PACKAGES,
        ]);
    });

    it('installs nothing for a browser that lacks nothing', () => {
        const result = run({ args: ['firefox'], playwright: 'nothing' });

        expect(result.status).toBe(0);
        expect(result.steps).toEqual(['lists']);
        expect(result.stdout).toBe('firefox has all the system packages it needs.\n');
    });
});

describe('install-browser-packages.sh — the mirror is not', () => {
    it.each([
        [
            'the lists are cut',
            { update: '124' },
            ['lists'],
            'apt-get update ended with status 124 (124: cut after 40 seconds)',
        ],
        ['the lists are killed', { update: '137' }, ['lists'], 'apt-get update ended with status 137'],
        ['the packages are cut', { download: '124' }, ATTEMPT, 'apt-get install ended with status 124'],
        // A package replaced since, a corrupted one, a lock on the lists: apt says 100 to all of them.
        ['a package is refused', { download: '100' }, ATTEMPT, 'apt-get install ended with status 100'],
        // `update` says 0 when no mirror answered: only the packages tell.
        [
            'the lists are empty and said to be fine',
            { playwright: 'empty-lists' },
            ['lists'],
            'Unable to locate package',
        ],
    ])('tries again, lists included, when %s', (_, world, firstAttempt, why) => {
        const result = run(world);

        expect(result.status).toBe(0);
        expect(result.steps).toEqual([...firstAttempt, ...ATTEMPT, 'install']);
        expect(result.warnings).toHaveLength(1);
        expect(result.warnings[0]).toMatch(/^::warning title=System packages::Attempt 1 of 3: /);
        expect(result.warnings[0]).toContain(why);
        expect(result.mirrorsLastUsed).toBe(OTHERS);
    });

    it('waits a little before it tries again: a failure can be over in a second', () => {
        const { calls } = run({ update: '100 100' });

        expect(calls.filter(([tool]) => tool === 'sleep')).toEqual([
            ['sleep', '5'],
            ['sleep', '5'],
        ]);
    });

    it('succeeds on the third attempt', () => {
        const result = run({ update: '124', download: '100' });

        expect(result.status).toBe(0);
        expect(result.steps).toEqual(['lists', ...ATTEMPT, ...ATTEMPT, 'install']);
        expect(result.warnings).toHaveLength(2);
        expect(result.warnings[1]).toContain('Attempt 2 of 3');
    });

    it.each([
        ['cut', { download: '124 124 124' }, 'apt-get install ended with status 124'],
        ['out of reach', { playwright: 'empty-lists empty-lists empty-lists' }, 'Unable to locate package'],
    ])('gives up after the third, says why, and installs nothing: %s', (_, world, why) => {
        const result = run(world);

        expect(result.status).toBe(1);
        expect(result.steps.filter((step) => step === 'lists')).toHaveLength(3);
        expect(result.steps).not.toContain('install');
        expect(result.warnings).toHaveLength(2);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain('::error title=System packages::Tried 3 times. The last: ');
        // On one line: GitHub shows nothing of an annotation past its first.
        expect(result.errors[0]).toContain(why);
    });

    it.each([
        ['there is no list', null],
        ['the slow mirror is alone in it', AZURE],
        ['the rest of it is no mirror', `# mirrors\n${AZURE}\n`],
    ])('keeps the mirror it has when %s', (_, mirrors) => {
        const result = run({ update: '124', mirrors });

        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(result.mirrors).toBe(mirrors);
    });
});

describe('install-browser-packages.sh — the installation', () => {
    it('is not tried again when it fails: nothing says what state it left', () => {
        const result = run({ install: '100' });

        expect(result.status).toBe(100);
        expect(result.steps).toEqual([...ATTEMPT, 'install']);
        expect(result.stdout).not.toContain('has all');
    });

    it('is not believed on its word: what is still missing fails, by name', () => {
        const result = run({ playwright: 'missing missing' });

        expect(result.status).toBe(1);
        expect(result.errors).toEqual([`::error title=System packages::webkit still lacks: ${PACKAGES.join(' ')}`]);
    });

    it('fails when Playwright, asked again, does not answer', () => {
        const result = run({ playwright: 'missing empty-lists' });

        expect(result.status).toBe(1);
        expect(result.errors[0]).toContain('Playwright does not say what webkit lacks: Failed to install');
    });
});

describe('install-browser-packages.sh — what it must not take for an answer', () => {
    it('a system Playwright does not know: it exits 0, and lists nothing', () => {
        const result = run({ playwright: 'unknown-system unknown-system unknown-system' });

        expect(result.status).toBe(1);
        expect(result.errors[0]).toContain('Cannot install dependencies for ubuntu28.04-x64');
        expect(result.steps).toEqual(['lists', 'lists', 'lists']);
    });

    it('a word that is no package: Playwright killed before it could answer', () => {
        const result = run({ playwright: 'killed killed killed' });

        expect(result.status).toBe(1);
        expect(result.errors[0]).toContain('Playwright does not say what webkit lacks: Killed');
        expect(result.steps).toEqual(['lists', 'lists', 'lists']);
    });

    it.each([[[]], [['']], [['webkit', 'firefox']]])('a call for %j', (args) => {
        const result = run({ args });

        expect(result.status).toBe(1);
        expect(result.errors).toEqual([
            '::error title=System packages::Usage: bash scripts/install-browser-packages.sh <browser>',
        ]);
        expect(result.calls).toEqual([]);
    });
});

describe('install-browser-packages.sh — in the step that runs it', () => {
    it('has the time for its worst day, and for saying what went wrong', () => {
        const script = readFileSync(SCRIPT, 'utf8');
        const workflow = readFileSync(
            fileURLToPath(new URL('../../.github/workflows/ci.yml', import.meta.url)),
            'utf8',
        );
        const [attempts, limit, grace, pause, lock] = ['ATTEMPTS', 'LIMIT', 'GRACE', 'PAUSE', 'LOCK_WAIT'].map((name) =>
            Number(new RegExp(`^${name}=(\\d+)$`, 'm').exec(script)[1]),
        );
        const minutes = Number(
            /timeout-minutes: (\d+)\n {8}run: bash scripts\/install-browser-packages\.sh/.exec(workflow)[1],
        );

        // The network, twice an attempt, then the installation: under a minute, once it has the lock.
        const worst = attempts * 2 * (limit + grace) + (attempts - 1) * pause + lock + 60;
        expect(worst).toBeLessThanOrEqual(minutes * 60);
        // Waiting for a lock is not being slow: it must be over before the limit cuts it.
        expect(lock).toBeLessThan(limit);
    });
});
