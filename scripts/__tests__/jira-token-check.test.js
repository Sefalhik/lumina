// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOURNAL, callsIn, fillPath, locate, runSandboxed } from './support/sandbox.js';

const SCRIPT = fileURLToPath(new URL('../jira-token-check.sh', import.meta.url));

const CURL = `${JOURNAL}
[[ -n "$STUB_SILENT" ]] && exit 28
printf '%s' "$STUB_CODE"
`;
// The real date, on a day that does not move: the verdict must not depend on when the suite runs.
const DATE = `#!/usr/bin/env bash
if [[ "$*" == "-u +%s" ]]; then exec ${locate('date')} -u -d 2027-06-01T12:00:00Z +%s; fi
exec ${locate('date')} "$@"
`;

const sandboxes = [];
afterEach(() => sandboxes.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

function run({ script = SCRIPT, args = ['2027-12-28'], code = 200, silent = '', env = {} } = {}) {
    const root = mkdtempSync(join(tmpdir(), 'jira-token-'));
    sandboxes.push(root);
    const [bin, tmp] = ['bin', 'tmp'].map((name) => join(root, name));
    mkdirSync(tmp);
    fillPath(bin, { real: ['bash', 'jq', 'mktemp', 'rm'], standins: { curl: CURL, date: DATE } });

    const result = runSandboxed(join(bin, 'bash'), [script, ...args], {
        encoding: 'utf8',
        env: {
            PATH: bin,
            TMPDIR: tmp,
            STUB_LOG: join(root, 'calls.log'),
            STUB_CODE: String(code),
            STUB_SILENT: silent,
            JIRA_EMAIL: 'pipeline@example.org',
            JIRA_API_TOKEN: 'token-123',
            ...env,
        },
    });
    return {
        ...result,
        requests: callsIn(join(root, 'calls.log')).filter(([tool]) => tool === 'curl'),
        leftovers: readdirSync(tmp),
    };
}

function expectFailed(result, message) {
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stdout).toBe('');
    expect(result.leftovers).toEqual([]);
}

describe('jira-token-check.sh', () => {
    it('says how long the token has left, once JIRA has answered to it', () => {
        const result = run();

        expect(result.stderr).toBe('');
        expect(result.stdout).toBe('✓ the JIRA token answers, and expires on 2027-12-28: 209 days left.\n');
        expect(result.status).toBe(0);
        expect(result.requests).toHaveLength(1);
        expect(result.requests[0].at(-1)).toMatch(
            /^https:\/\/api\.atlassian\.com\/ex\/jira\/[^/]+\/rest\/api\/3\/project\/10033\/versions$/,
        );
        expect(result.leftovers).toEqual([]);
    });

    it('is content with thirty whole days, and not with less', () => {
        // Criterion 6. It is noon: the 2nd of July begins in thirty days and a half, the 1st in twenty-nine and a half.
        expect(run({ args: ['2027-07-02'] }).status).toBe(0);
        expectFailed(run({ args: ['2027-07-01'] }), 'the JIRA token expires on 2027-07-01: 29 days left.');
    });

    it('fails on a token whose date is past, without asking JIRA', () => {
        const result = run({ args: ['2027-05-01'] });

        expectFailed(result, 'the JIRA token expires on 2027-05-01: -31 days left.');
        expect(result.stderr).toContain('→ Renew it: docs/jira-pipeline-identity.md.');
        expect(result.requests).toEqual([]);
    });

    it.each([
        [[]],
        [['']],
        [['28/12/2027']],
        [['2027-13-01']],
        [['2027-02-30']],
        [['2027-12-28 or so']],
        [['tomorrow']],
        // What `date` reads, and as another day: the last of January.
        [['2027-02-1A']],
        [['２027-12-28']],
    ])('fails on %j, which is no date, rather than believe there is time', (args) => {
        const result = run({ args, env: { LC_ALL: 'en_US.UTF-8' } });

        expectFailed(result, 'is not the date the token expires.');
        expect(result.stderr).toContain('JIRA_PIPELINE_TOKEN_EXPIRES');
        expect(result.requests).toEqual([]);
    });

    it.each([401, 403])('fails on a token revoked before its date (HTTP %i)', (code) => {
        expectFailed(run({ code }), `JIRA refused the credentials for the project (HTTP ${code}).`);
    });

    it('fails when JIRA is broken, or silent', () => {
        expectFailed(run({ code: 500 }), 'JIRA answered HTTP 500 for the project.');
        expectFailed(run({ silent: 'yes' }), 'JIRA could not be reached for the project.');
    });

    it('fails when what it shares with the other scripts is gone, rather than find nothing to say', () => {
        const alone = mkdtempSync(join(tmpdir(), 'jira-token-alone-'));
        sandboxes.push(alone);
        copyFileSync(SCRIPT, join(alone, 'jira-token-check.sh'));
        const result = run({ script: join(alone, 'jira-token-check.sh') });

        expect(result.status).not.toBe(0);
        expect(result.stdout).toBe('');
    });

    it('fails without the credentials', () => {
        expectFailed(run({ env: { JIRA_API_TOKEN: '' } }), 'JIRA_API_TOKEN is empty');
    });
});
