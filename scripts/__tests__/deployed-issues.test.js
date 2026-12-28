// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURL_REQUEST, JOURNAL, callsIn, fillPath, locate, runSandboxed } from './support/sandbox.js';
import { git as gitIn } from './support/site.js';

/**
 * The real script, the real jira-transition.sh and the real git, on a repository made for each test with an
 * origin of its own. Only JIRA is played, by a stand-in for curl that remembers where each issue stands.
 */
const SCRIPT = fileURLToPath(new URL('../deployed-issues.sh', import.meta.url));
const MARKER = 'refs/deploy/preprod-verified';
const APPROVED = 'PR approuvée';
const PREPROD = 'En préproduction';

// Plays JIRA. One file per issue holds the name of its status; no file, no such issue. Only an approved issue
// is offered transition 6. STUB_DOWN names an issue JIRA refuses to answer for, and STUB_MEANWHILE a commit
// another run puts the marker on while this one moves an issue.
const CURL = `${JOURNAL}
${CURL_REQUEST}
rest="\${url#*/issue/}"; key="\${rest%%[/?]*}"; file="$STUB_ISSUES/$key"
answer() { printf '%s' "$2" > "$out"; printf '%s' "$1"; exit 0; }
[[ "$key" == "$STUB_DOWN" ]] && answer 401 ''
[[ -f "$file" ]] || answer 404 '{}'
status="$(< "$file")"
case "$method $rest" in
  "GET $key?fields=status")
    id=10040; [[ "$status" == '${PREPROD}' ]] && id=10042; [[ "$status" == '${APPROVED}' ]] && id=10041
    answer 200 "{\\"fields\\":{\\"status\\":{\\"id\\":\\"$id\\",\\"name\\":\\"$status\\"}}}" ;;
  "GET $key/transitions")
    offered=''; [[ "$status" == '${APPROVED}' ]] && offered='{"id":"6","to":{"id":"10042","name":"${PREPROD}"}}'
    answer 200 "{\\"transitions\\":[$offered]}" ;;
  "POST $key/transitions")
    [[ -n "$STUB_MEANWHILE" ]] && git push --quiet --force origin "$STUB_MEANWHILE:${MARKER}"
    printf '%s' '${PREPROD}' > "$file"; answer 204 '' ;;
esac
exit 3
`;

const sandboxes = [];
afterEach(() => sandboxes.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

/**
 * A repository whose commits carry these titles, oldest first, and its origin, whose marker is on the first.
 *
 * @param {string[]} titles
 * @param {{issues?: Record<string, string>, bodies?: Record<string, string>}} [world]  where each issue stands
 */
function repository(titles, { issues = {}, bodies = {} } = {}) {
    const root = mkdtempSync(join(tmpdir(), 'deployed-issues-'));
    sandboxes.push(root);
    const [bin, home, clone, origin, jira] = ['bin', 'home', 'clone', 'origin', 'issues'].map((name) =>
        join(root, name),
    );
    [home, jira].forEach((directory) => mkdirSync(directory));
    fillPath(bin, {
        real: ['bash', 'sh', 'git', 'jq', 'mktemp', 'rm', 'tee'],
        standins: { curl: CURL },
    });
    const git = (...args) => gitIn(clone, ...args);
    mkdirSync(clone);
    git('init', '--quiet', '--initial-branch=main');
    git('init', '--quiet', '--bare', origin);
    git('remote', 'add', 'origin', origin);
    const commit = (title) => {
        git('commit', '--quiet', '--allow-empty', '-m', title, ...(bodies[title] ? ['-m', bodies[title]] : []));
        return git('rev-parse', 'HEAD');
    };
    const commits = titles.map(commit);
    git('push', '--quiet', 'origin', 'main', `${commits[0]}:${MARKER}`);
    Object.entries(issues).forEach(([key, status]) => writeFileSync(join(jira, key), status));

    const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
    const log = join(root, 'calls.log');
    const summary = join(root, 'summary.md');
    return {
        git,
        commit,
        commits,
        origin,
        move: (key, status) => writeFileSync(join(jira, key), status),
        /** From now on, the script's git fails at one command, as it does on a damaged repository. */
        break(command) {
            rmSync(join(bin, 'git'));
            const broken = `#!${locate('bash')}\n[[ "$1" == ${command} ]] && exit 128\nexec ${locate('git')} "$@"\n`;
            writeFileSync(join(bin, 'git'), broken, { mode: 0o755 });
        },
        marker: () => git('ls-remote', 'origin', MARKER).split('\t')[0],
        run(args = [commits.at(-1)], overrides = {}) {
            [log, summary].forEach((path) => rmSync(path, { force: true }));
            const result = runSandboxed(join(bin, 'bash'), [SCRIPT, ...args], {
                cwd: clone,
                encoding: 'utf8',
                env: {
                    PATH: bin,
                    // Nothing of the developer's own git.
                    HOME: home,
                    GIT_CONFIG_NOSYSTEM: '1',
                    TMPDIR: root,
                    STUB_LOG: log,
                    STUB_ISSUES: jira,
                    STUB_DOWN: '',
                    STUB_MEANWHILE: '',
                    GITHUB_STEP_SUMMARY: summary,
                    JIRA_EMAIL: 'pipeline@example.org',
                    JIRA_API_TOKEN: 'token-123',
                    ...overrides,
                },
            });
            const requests = callsIn(log).filter(([tool]) => tool === 'curl');
            const keyOf = (call) => /\/issue\/([A-Z]+-\d+)/.exec(call.at(-1))[1];
            return {
                ...result,
                summary: read(summary),
                errors: result.stdout.split('\n').filter((line) => line.startsWith('::error')),
                asked: [...new Set(requests.map(keyOf))],
                moved: requests.filter((call) => call[call.indexOf('-X') + 1] === 'POST').map(keyOf),
            };
        },
    };
}

const short = (sha) => sha.slice(0, 7);
const ERROR = '::error title=JIRA — preprod::';

describe('deployed-issues.sh — a deployment that was verified', () => {
    it('moves each issue delivered since the last one, oldest first, then the marker', () => {
        const site = repository(['[LUMN-1] Before', '[LUMN-12] One', '[LUMN-7] Two', '[LUMN-120] Three'], {
            issues: { 'LUMN-1': APPROVED, 'LUMN-12': APPROVED, 'LUMN-7': APPROVED, 'LUMN-120': APPROVED },
        });

        const result = site.run();

        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        // LUMN-1 went with the deployment before: the marker is on its commit.
        expect(result.moved).toEqual(['LUMN-12', 'LUMN-7', 'LUMN-120']);
        expect(site.marker()).toBe(site.commits[3]);
        const [from, to] = [site.commits[0], site.commits[3]].map(short);
        expect(result.summary).toBe(
            [
                '### JIRA — preprod',
                '',
                `${from}..${to} delivers 3 issue(s).`,
                '- ✓ LUMN-12: PR approuvée → En préproduction (transition 6).',
                '- ✓ LUMN-7: PR approuvée → En préproduction (transition 6).',
                '- ✓ LUMN-120: PR approuvée → En préproduction (transition 6).',
                `${MARKER} is now on ${to}.`,
                '',
            ].join('\n'),
        );
        expect(result.stdout).toContain('✓ LUMN-7: PR approuvée → En préproduction');
    });

    it('reads the key at the head of the title, never in a body or further in the title', () => {
        const title = '[LUMN-2] Like LUMN-3 and [LUMN-4]';
        const site = repository(['[LUMN-1] Before', title], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED, 'LUMN-4': APPROVED, 'LUMN-5': APPROVED },
            bodies: { [title]: '[LUMN-5] A line that looks like a title\nSee [LUMN-5] too' },
        });

        expect(site.run().asked).toEqual(['LUMN-2']);
    });

    it('asks once for an issue delivered by several commits', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Other', '[LUMN-2] Again'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED },
        });

        const result = site.run();

        expect(result.moved).toEqual(['LUMN-2', 'LUMN-3']);
        expect(result.summary).toContain('delivers 2 issue(s).');
    });

    it('moves the marker over commits that carry no key, without asking JIRA', () => {
        const site = repository([
            '[LUMN-1] Before',
            '[HORS-TICKET] A repair, see LUMN-2',
            'Update npm (minor and patch) (#160)',
            'Lumina learns to count',
            'Revert "[LUMN-3] Something"',
        ]);

        // Not even the secrets are needed.
        const result = site.run(undefined, { JIRA_EMAIL: '', JIRA_API_TOKEN: '' });

        expect(result.status).toBe(0);
        expect(result.asked).toEqual([]);
        expect(site.marker()).toBe(site.commits[4]);
    });

    it('delivers up to the commit deployed, whatever main has received since', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Not deployed yet'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED },
        });

        const result = site.run([site.commits[1]]);

        expect(result.asked).toEqual(['LUMN-2']);
        expect(site.marker()).toBe(site.commits[1]);
    });

    it('leaves alone an issue that has moved already', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': PREPROD } });

        const result = site.run();

        expect(result.status).toBe(0);
        expect(result.moved).toEqual([]);
        expect(result.summary).toContain('- ✓ LUMN-2 is already in En préproduction: nothing to do.');
        expect(site.marker()).toBe(site.commits[1]);
    });

    it('takes a title as it is written: nothing in it runs, or is read as another commit', () => {
        const site = repository(['Start', '[LUMN-2] $(id) `id` %s \\n * "quoted"  twice'], {
            issues: { 'LUMN-2': APPROVED },
        });

        expect(site.run().status).toBe(0);
        expect(site.marker()).toBe(site.commits[1]);
    });

    it('works without a page to write on', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });

        expect(site.run(undefined, { GITHUB_STEP_SUMMARY: '' }).status).toBe(0);
        expect(site.marker()).toBe(site.commits[1]);
    });
});

describe('deployed-issues.sh — nothing left to do', () => {
    it('says so for the commit the marker is on', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });
        site.run();

        const again = site.run();

        expect(again.status).toBe(0);
        expect(again.asked).toEqual([]);
        expect(again.summary).toContain(
            `Every issue up to ${short(site.commits[1])} has moved already: nothing to do.`,
        );
    });

    it('never takes the marker back: an older run started again', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Two'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED },
        });
        site.run();

        const older = site.run([site.commits[1]]);

        expect(older.status).toBe(0);
        expect(older.asked).toEqual([]);
        expect(site.marker()).toBe(site.commits[2]);
    });
});

describe('deployed-issues.sh — an issue that is not where it should be', () => {
    it('is named with its real status, the others move, and the marker stays', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Two', '[LUMN-99] Unknown', '[LUMN-4] Three'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': 'En cours', 'LUMN-4': APPROVED },
        });

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2', 'LUMN-4']);
        expect(result.errors).toEqual([
            `${ERROR}LUMN-3 is in En cours: transition 6 is not available from there.`,
            `${ERROR}JIRA knows no issue LUMN-99, or does not let these credentials see it (HTTP 404).`,
            `${ERROR}2 to set right by hand, then start this job again. The marker stays on ${short(site.commits[0])}.`,
        ]);
        expect(result.summary).toContain('- ❌ LUMN-3 is in En cours: transition 6 is not available from there.\n');
        expect(result.summary).toContain('- ❌ 2 to set right by hand');
        expect(site.marker()).toBe(site.commits[0]);
    });

    it('passes once set right by hand, on the same run started again', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Two'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': 'En review' },
        });
        site.run();
        site.move('LUMN-3', APPROVED);

        const again = site.run();

        expect(again.status).toBe(0);
        expect(again.moved).toEqual(['LUMN-3']);
        expect(site.marker()).toBe(site.commits[2]);
    });

    it.each([
        '[LUMN-2]No space',
        '[lumn-2] Lower case',
        '[LUMN-] No number',
        '[LUMN-02] A zero',
        'LUMN-2 No bracket, \\d',
        '[ LUMN-2] A space',
    ])('refuses a title meant to carry a key, and that carries none: "%s"', (title) => {
        const site = repository(['Start', title, '[LUMN-3] Fine'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED },
        });

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-3']);
        expect(result.errors[0]).toBe(`${ERROR}${short(site.commits[1])}: no key can be read in « ${title} ».`);
        expect(site.marker()).toBe(site.commits[0]);
    });
});

describe('deployed-issues.sh — what keeps it from its work', () => {
    it('stops at the first issue JIRA does not answer for: the next would only wait in turn', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Two', '[LUMN-4] Three'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED, 'LUMN-4': APPROVED },
        });

        const result = site.run(undefined, { STUB_DOWN: 'LUMN-3' });

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2']);
        expect(result.asked).toEqual(['LUMN-2', 'LUMN-3']);
        expect(result.errors).toEqual([
            `${ERROR}JIRA refused the credentials for LUMN-3 (HTTP 401). The marker stays on ${short(site.commits[0])}: start this job again.`,
        ]);
        expect(site.marker()).toBe(site.commits[0]);
    });

    it('takes the same commits again at the next deployment', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED } });
        site.run(undefined, { STUB_DOWN: 'LUMN-2' });
        const next = site.commit('[LUMN-3] Two');

        const result = site.run([next]);

        expect(result.moved).toEqual(['LUMN-2', 'LUMN-3']);
        expect(site.marker()).toBe(next);
    });

    it('never takes a missing marker for the beginning', () => {
        const site = repository(['[LUMN-2] One', '[LUMN-3] Two'], {
            issues: { 'LUMN-2': APPROVED, 'LUMN-3': APPROVED },
        });
        site.git('push', '--quiet', 'origin', `:${MARKER}`);

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.asked).toEqual([]);
        expect(result.errors[0]).toContain(`${MARKER} does not exist`);
        expect(site.marker()).toBe('');
    });

    it('fails when origin does not answer', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });
        site.git('remote', 'set-url', 'origin', `${site.origin}-gone`);

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.asked).toEqual([]);
        expect(result.errors).toEqual([`${ERROR}origin could not be asked for ${MARKER}.`]);
    });

    it('fails on a marker its history does not hold', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });
        const other = repository(['Elsewhere']);
        other.git('push', '--quiet', '--force', site.origin, `${other.commits[0]}:${MARKER}`);

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.asked).toEqual([]);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain('is the whole history here?');
    });

    it('fails on a marker the commit does not come from', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });
        site.git('switch', '--quiet', '--orphan', 'elsewhere');
        const elsewhere = site.commit('Elsewhere');
        site.git('push', '--quiet', '--force', 'origin', `${elsewhere}:${MARKER}`);

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.asked).toEqual([]);
        expect(result.errors[0]).toContain(`which ${short(site.commits[1])} does not come from.`);
        expect(site.marker()).toBe(elsewhere);
    });

    it('never takes a history git cannot read for one that delivers nothing', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });
        site.break('log');

        const result = site.run();

        expect(result.status).not.toBe(0);
        expect(result.asked).toEqual([]);
        expect(site.marker()).toBe(site.commits[0]);
    });

    it('leaves the marker where another run has put it meanwhile', () => {
        const site = repository(['Start', '[LUMN-2] One', '[LUMN-3] Two'], { issues: { 'LUMN-2': APPROVED } });

        const result = site.run([site.commits[1]], { STUB_MEANWHILE: site.commits[2] });

        expect(result.status).toBe(1);
        expect(site.marker()).toBe(site.commits[2]);
    });

    it('says the issues have moved when the marker could not', () => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });
        const hook = join(site.origin, 'hooks', 'pre-receive');
        mkdirSync(join(site.origin, 'hooks'), { recursive: true });
        writeFileSync(hook, `#!${locate('bash')}\nexit 1\n`, { mode: 0o755 });

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2']);
        expect(result.errors[0]).toContain(`The issues have moved, and ${MARKER} could not be`);
        expect(site.marker()).toBe(site.commits[0]);
    });

    // Of a commit that is there: what is refused is the way it is named.
    const FULL = (sha) => sha;
    const SHORT = (sha) => sha.slice(0, 12);
    const CAPITALS = (sha) => sha.toUpperCase();

    it.each([
        ['nothing', []],
        ['an empty argument', ['']],
        ['a short SHA', [SHORT]],
        ['a branch', ['main']],
        ['capitals', [CAPITALS]],
        ['a commit nobody knows', ['0123456789abcdef0123456789abcdef01234567']],
        ['two commits', [FULL, FULL]],
    ])('refuses %s in place of the full SHA of a commit', (_, args) => {
        const site = repository(['Start', '[LUMN-2] One'], { issues: { 'LUMN-2': APPROVED } });

        const result = site.run(args.map((arg) => (typeof arg === 'string' ? arg : arg(site.commits[1]))));

        expect(result.status).toBe(1);
        expect(result.errors[0]).toContain('Usage:');
        expect(result.asked).toEqual([]);
        expect(site.marker()).toBe(site.commits[0]);
    });
});
