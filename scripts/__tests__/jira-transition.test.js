// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JIRA_CLOUD, unlikeJira } from './support/jira-cloud.js';
import { workflows } from './support/repository.js';
import { CURL_REQUEST, JOURNAL, callsIn, fillPath, runSandboxed } from './support/sandbox.js';
import { temporaryDirectory } from './support/temporary.js';

// The real script is run, never a copy of its logic, with a PATH that holds nothing but bash, jq,
// mktemp, rm and a stand-in for curl that plays JIRA. Nothing reaches the network.
const SCRIPT = fileURLToPath(new URL('../jira-transition.sh', import.meta.url));
const BASE = 'https://cardascia-it.atlassian.net';
const ISSUE = `${BASE}/rest/api/3/issue/LUMN-17`;
const IN_PROGRESS = { id: '10039', name: 'En cours' };
const IN_REVIEW = { id: '10040', name: 'En review' };
const APPROVED = { id: '10041', name: 'PR approuvée' };

// Plays JIRA. The answer depends on the method and the address; each one's status code, body, or
// failure to answer at all, is chosen by the test.
const CURL = `${JOURNAL}
${CURL_REQUEST}
case "$method $url" in
  "GET "*"?fields=status") step=issue ;;
  "GET "*/transitions) step=transitions ;;
  "POST "*/transitions) step=move ;;
  *) exit 3 ;;
esac
[[ "$STUB_SILENT" == "$step" ]] && exit 28
if [[ -f "$STUB_DIR/$step.json" ]]; then cp "$STUB_DIR/$step.json" "$out"; else : > "$out"; fi
code_var="STUB_CODE_$step"
printf '%s' "\${!code_var}"
`;

const issueAt = (status) => JSON.stringify({ key: 'LUMN-17', fields: { status } });
const offering = (...transitions) =>
    JSON.stringify({ transitions: transitions.map(([id, to]) => ({ id, name: `Transition ${id}`, to })) });

/**
 * Runs the script against a JIRA the test describes.
 *
 * @param {{args?: string[], env?: object, issue?: string, transitions?: string, codes?: object, silent?: string, tools?: string[], withCurl?: boolean}} [world]
 */
function run({
    args = ['LUMN-17', '4', IN_REVIEW.id],
    env = {},
    issue = issueAt(IN_PROGRESS),
    transitions = offering(['4', IN_REVIEW], ['16', { id: '10077', name: 'Annulé' }]),
    codes = {},
    silent = '',
    tools = ['bash', 'jq', 'mktemp', 'rm', 'cp'],
    withCurl = true,
} = {}) {
    const root = temporaryDirectory('jira-transition');
    const bin = join(root, 'bin');
    const stub = join(root, 'stub');
    const tmp = join(root, 'tmp');
    mkdirSync(stub);
    mkdirSync(tmp);
    fillPath(bin, { real: tools, standins: withCurl ? { curl: CURL } : {} });
    writeFileSync(join(stub, 'issue.json'), issue);
    writeFileSync(join(stub, 'transitions.json'), transitions);

    const result = runSandboxed(join(bin, 'bash'), [SCRIPT, ...args], {
        encoding: 'utf8',
        env: {
            PATH: bin,
            TMPDIR: tmp,
            STUB_DIR: stub,
            STUB_LOG: join(root, 'calls.log'),
            STUB_SILENT: silent,
            STUB_CODE_issue: '200',
            STUB_CODE_transitions: '200',
            STUB_CODE_move: '204',
            ...Object.fromEntries(Object.entries(codes).map(([step, code]) => [`STUB_CODE_${step}`, String(code)])),
            JIRA_BASE_URL: BASE,
            JIRA_EMAIL: 'pipeline@example.org',
            JIRA_API_TOKEN: 'token-123',
            ...env,
        },
    });
    const requests = callsIn(join(root, 'calls.log')).filter(([tool]) => tool === 'curl');
    return {
        status: result.status,
        stdout: result.stdout,
        stderr: result.stderr,
        requests,
        urls: requests.map((call) => call.at(-1)),
        posts: requests.filter((call) => call[call.indexOf('-X') + 1] === 'POST'),
        leftovers: readdirSync(tmp),
    };
}

// What the script exits with when JIRA answered, and the matter is this issue alone (LUMN-53).
const THIS_ISSUE = 2;

// A failure: said on stderr, exit 1, nothing moved, nothing left behind — and never a warning that
// would let the run pass.
function expectFailed(result, message, status = 1) {
    expect(result.status).toBe(status);
    expect(result.stderr).toContain('Error:');
    expect(result.stderr).toContain(message);
    expect(result.posts).toEqual([]);
    expect(result.leftovers).toEqual([]);
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/warning/i);
}

describe('jira-transition.sh — the move', () => {
    it('reads the status, then the transitions, then applies the one asked, and says where the issue went', () => {
        const result = run();

        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(result.stdout).toBe('✓ LUMN-17: En cours → En review (transition 4).\n');
        expect(result.urls).toEqual([`${ISSUE}?fields=status`, `${ISSUE}/transitions`, `${ISSUE}/transitions`]);
        const [post] = result.posts;
        expect(post[post.indexOf('--data') + 1]).toBe('{"transition":{"id":"4"}}');
        // JIRA refuses a JSON body announced as anything else.
        expect(post).toContain('Content-Type: application/json');
        expect(result.leftovers).toEqual([]);
    });

    it('applies the transition asked, whichever it is', () => {
        const result = run({
            args: ['LUMN-17', '5', APPROVED.id],
            issue: issueAt(IN_REVIEW),
            transitions: offering(['5', APPROVED]),
        });

        expect(result.stdout).toBe('✓ LUMN-17: En review → PR approuvée (transition 5).\n');
        const [post] = result.posts;
        expect(post[post.indexOf('--data') + 1]).toBe('{"transition":{"id":"5"}}');
    });

    it.each(['1004', '100400'])('does not take status %s for the one asked, 10040', (id) => {
        const result = run({ issue: issueAt({ id, name: 'Ailleurs' }) });

        expect(result.stdout).toBe('✓ LUMN-17: Ailleurs → En review (transition 4).\n');
        expect(result.posts).toHaveLength(1);
    });

    it('sends the credentials, bounds every request in time, and asks for JSON', () => {
        for (const call of run().requests) {
            expect(call[call.indexOf('-u') + 1]).toBe('pipeline@example.org:token-123');
            expect(call[call.indexOf('--max-time') + 1]).toBe('20');
            expect(call).toContain('Accept: application/json');
        }
    });

    it('does not double the slash of a base address that ends with one', () => {
        const result = run({ env: { JIRA_BASE_URL: `${BASE}/` } });

        expect(result.urls[0]).toBe(`${ISSUE}?fields=status`);
    });

    it('does nothing, green and without a warning, when the issue is already where the transition leads', () => {
        // Criterion 1: a transition already applied — a PR reopened, a workflow run twice.
        const result = run({ issue: issueAt(IN_REVIEW) });

        expect(result.status).toBe(0);
        expect(result.stdout).toBe('✓ LUMN-17 is already in En review: nothing to do.\n');
        expect(result.stderr).toBe('');
        expect(result.urls).toEqual([`${ISSUE}?fields=status`]);
        expect(result.stdout).not.toMatch(/warning/i);
    });
});

describe('jira-transition.sh — an issue where it should not be', () => {
    it('fails, naming the status it read, when the transition is not available from there', () => {
        // Criteria 2 and 5: the status read is reported, and no guess about where it "probably" was.
        const result = run({ issue: issueAt(APPROVED), transitions: offering(['17', IN_PROGRESS]) });

        expectFailed(result, 'LUMN-17 is in PR approuvée: transition 4 is not available from there.', THIS_ISSUE);
        expect(result.stderr).toContain('→ JIRA and GitHub disagree on where the issue stands: set it right by hand.');
        expect(result.stderr).not.toMatch(/probabl/i);
    });

    it('fails when the transition leads to another status than the one asked', () => {
        const result = run({ transitions: offering(['4', APPROVED]) });

        expectFailed(result, `transition 4 leads LUMN-17 to status ${APPROVED.id}, not to ${IN_REVIEW.id}`);
    });

    it('does not take a transition of another id for the one asked', () => {
        const result = run({ transitions: offering(['44', IN_REVIEW], ['14', IN_REVIEW]) });

        expectFailed(result, 'transition 4 is not available from there', THIS_ISSUE);
    });
});

describe('jira-transition.sh — what JIRA answers', () => {
    it.each([
        ['issue', 401],
        ['issue', 403],
        ['transitions', 401],
        ['move', 403],
    ])('fails on credentials refused when reading the %s (HTTP %i)', (step, code) => {
        // Criterion 3: an invalid secret.
        const result = run({ codes: { [step]: code } });

        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`JIRA refused the credentials for LUMN-17 (HTTP ${code}).`);
        expect(result.stderr).toContain('expired, revoked, or without access to the project');
    });

    it('fails on an issue JIRA does not know', () => {
        // Criterion 4.
        const result = run({ codes: { issue: 404 } });

        expectFailed(
            result,
            'JIRA knows no issue LUMN-17, or does not let these credentials see it (HTTP 404).',
            THIS_ISSUE,
        );
        expect(result.stderr).toContain('→ Check the key in the branch name and the title.');
    });

    it('states a failure once, then its hints', () => {
        const { stderr } = run({ codes: { issue: 401 } });
        const message = 'JIRA refused the credentials for LUMN-17 (HTTP 401).';

        expect(stderr.split(message)).toHaveLength(2);
        expect(stderr.match(/^ {2}→ /gm)).toHaveLength(2);
    });

    it.each([
        ['a bare list', "At least one issue 'ID' or 'key' is required."],
        ['an object', "Could not find version for id '999999999'"],
        [
            'an object without its second half',
            'There was an error parsing JSON. Check that your request body is valid.',
        ],
        ['gateway', 'Unauthorized'],
    ])('gives the words of JIRA, in each shape it was seen to give them: %s', (what, words) => {
        const { status, body } = JIRA_CLOUD.refusals.find((refusal) => refusal.what === what);

        expect(run({ issue: JSON.stringify(body), codes: { issue: status } }).stderr).toContain(words);
    });

    it.each([
        [
            'a field',
            { errorMessages: [], errors: { resolution: 'It is required.' } },
            'HTTP 400 for LUMN-17: resolution: It is required.\n',
        ],
        ['several, the first three', { errorMessages: ['A', 'B', 'C', 'D'] }, 'for LUMN-17: A B C.\n'],
        ['two lines, the second one a command', ['One\n::error::Two'], 'for LUMN-17: One ::error::Two.\n'],
        ['none', {}, 'HTTP 400 for LUMN-17.\n'],
        ['a number', 12, 'HTTP 400 for LUMN-17.\n'],
        ['no text among them', { errorMessages: [null, 3], message: { a: 1 } }, 'HTTP 400 for LUMN-17.\n'],
    ])('keeps them on one line, and says nothing in their place: %s', (_, body, message) => {
        expect(run({ issue: JSON.stringify(body), codes: { issue: 400 } }).stderr).toContain(message);
    });

    it('says what a page, or an empty answer, does not', () => {
        ['<html>', ''].forEach((issue) =>
            expect(run({ issue, codes: { issue: 403 } }).stderr).toContain('  → JIRA says: nothing\n'),
        );
    });

    it('says that JIRA is asked too much, and what to do of it', () => {
        const { stderr, status } = run({ codes: { issue: 429 } });

        expect(status).toBe(1);
        expect(stderr).toContain('refuses to go on with LUMN-17 (HTTP 429).\n  → Wait a minute, and start again.');
    });

    it('is seen on the page of the run when GitHub runs it, and there alone', () => {
        const annotation = '::error title=JIRA::JIRA refused the credentials for LUMN-17 (HTTP 401).\n';

        expect(run({ codes: { issue: 401 }, env: { GITHUB_ACTIONS: 'true' } }).stderr).toContain(annotation);
        expect(run({ codes: { issue: 401 } }).stderr).not.toContain('::error');
    });

    it('is tried on a JIRA that answers nothing JIRA Cloud would not', () => {
        expect(unlikeJira(JSON.parse(issueAt(IN_PROGRESS)), JIRA_CLOUD.status)).toEqual([]);
        expect(unlikeJira(JSON.parse(offering(['4', IN_REVIEW])), JIRA_CLOUD.transitions)).toEqual([]);
    });

    it.each([
        ['issue', 500],
        ['issue', 302],
        ['transitions', 502],
        ['transitions', 204],
        ['move', 400],
        ['move', 200],
        ['move', 500],
    ])('fails on any other answer to the %s (HTTP %i)', (step, code) => {
        const result = run({ codes: { [step]: code } });

        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`JIRA answered HTTP ${code} for LUMN-17.`);
        expect(result.stdout).not.toContain('✓');
    });

    it.each(['issue', 'transitions', 'move'])('fails when JIRA does not answer the %s', (step) => {
        // A third party that does not answer: curl gives up after --max-time, and so does the script.
        const result = run({ silent: step });

        expect(result.status).toBe(1);
        expect(result.stderr).toContain('JIRA could not be reached for LUMN-17.');
        expect(result.stdout).not.toContain('✓');
    });

    it.each([
        ['an answer that is not JSON', '<html>Bad gateway</html>'],
        ['no status', JSON.stringify({ fields: {} })],
        ['a status without an id', JSON.stringify({ fields: { status: { name: 'En cours' } } })],
        ['a status id that is not a string', JSON.stringify({ fields: { status: { id: 10039, name: 'En cours' } } })],
        ['a status without a name', JSON.stringify({ fields: { status: { id: '10039' } } })],
        ['an empty answer', ''],
    ])('fails on an issue answer with %s', (_, issue) => {
        // What the script cannot read must fail, not pass for empty.
        expectFailed(run({ issue }), "JIRA's answer for LUMN-17 carries no status");
    });

    it.each([
        ['an answer that is not JSON', '<html>Bad gateway</html>'],
        ['no list of transitions', JSON.stringify({})],
        ['a list that is not one', JSON.stringify({ transitions: 'none' })],
        // jq's .[] walks the values of an object too: one holding the transition must not pass for a list.
        [
            'an object holding the transition',
            JSON.stringify({ transitions: { open: { id: '4', name: 'Ouvrir PR', to: IN_REVIEW } } }),
        ],
        ['an empty answer', ''],
    ])('fails on a transitions answer with %s, rather than read it as "not available"', (_, transitions) => {
        expectFailed(
            run({ transitions }),
            "JIRA's answer for LUMN-17 carries no list of transitions this script reads.",
        );
    });

    it('fails when the transition offered names no status to go to', () => {
        const transitions = JSON.stringify({ transitions: [{ id: '4', name: 'Ouvrir PR', to: { id: IN_REVIEW.id } }] });

        expectFailed(run({ transitions }), "JIRA's answer for LUMN-17 carries no name for the status it leads to");
    });
});

describe('jira-transition.sh — refused before any request', () => {
    it.each(['JIRA_EMAIL', 'JIRA_API_TOKEN'])('fails when %s is empty, naming it', (setting) => {
        // Criterion 3: the defect of 2026-06-07, two secrets that did not exist.
        const result = run({ env: { [setting]: '' } });

        expectFailed(result, `${setting} is empty: the JIRA secrets of this repository are not all set.`);
        expect(result.requests).toEqual([]);
    });

    it('speaks to the gateway when it is given no address: a token with scopes is taken nowhere else', () => {
        const result = run({ env: { JIRA_BASE_URL: '' } });

        expect(result.status).toBe(0);
        for (const url of result.urls) {
            expect(url).toMatch(
                /^https:\/\/api\.atlassian\.com\/ex\/jira\/[0-9a-f-]{36}\/rest\/api\/3\/issue\/LUMN-17/,
            );
        }
    });

    it('fails on a base address that is not https, before the credentials travel', () => {
        const result = run({ env: { JIRA_BASE_URL: 'http://cardascia-it.atlassian.net' } });

        expectFailed(result, 'JIRA_BASE_URL is not an https:// address.');
        expect(result.requests).toEqual([]);
    });

    it.each([[[]], [['LUMN-17', '4']], [['LUMN-17', '4', '10040', 'extra']]])(
        'fails on %j, which is not three arguments',
        (args) => {
            const result = run({ args });

            expectFailed(result, `expected three arguments, got ${args.length}.`);
            expect(result.requests).toEqual([]);
        },
    );

    it.each([
        'lumn-17',
        'LUMN-0',
        'LUMN-017',
        'LUMN17',
        'LUMN-17 ',
        ' LUMN-17',
        'L-17',
        '17',
        'LUMN-17\nLUMN-18',
        'LUMN-１７',
        'LUMN-1７',
    ])('fails on %j, which is not an issue key', (key) => {
        const result = run({ args: [key, '4', IN_REVIEW.id], env: { LC_ALL: 'en_US.UTF-8' } });

        expectFailed(result, 'is not an issue key.');
        expect(result.requests).toEqual([]);
    });

    it.each(['', '0', '04', 'four', '4 ', '-4', '４', '1４'])(
        'fails on %j, which is not a transition id',
        (transition) => {
            const result = run({ args: ['LUMN-17', transition, IN_REVIEW.id], env: { LC_ALL: 'en_US.UTF-8' } });

            expectFailed(result, 'is not a transition id.');
            expect(result.requests).toEqual([]);
        },
    );

    it.each(['', '0', '010040', 'review', '１００４０', '1００４０'])(
        'fails on %j, which is not a status id',
        (target) => {
            const result = run({ args: ['LUMN-17', '4', target], env: { LC_ALL: 'en_US.UTF-8' } });

            expectFailed(result, 'is not a status id.');
            expect(result.requests).toEqual([]);
        },
    );

    it('fails when jq is not installed, saying so, before any request', () => {
        const result = run({ tools: ['bash', 'mktemp', 'rm', 'cp'] });

        expectFailed(result, 'jq is not installed.');
        expect(result.requests).toEqual([]);
    });

    it('fails when curl is not installed, saying so', () => {
        expectFailed(run({ withCurl: false }), 'curl is not installed.');
    });

    it('accepts a project key made of letters and digits', () => {
        const result = run({ args: ['LUMN2-7', '4', IN_REVIEW.id] });

        expect(result.status).toBe(0);
        expect(result.urls[0]).toBe(`${BASE}/rest/api/3/issue/LUMN2-7?fields=status`);
    });
});

// The workflow is read, not run: each line of it is what a later edit could drop in silence. Its
// comments name the script too: what counts is the step that runs it.
const RUNS_SCRIPT = 'run: bash scripts/jira-transition.sh';
const workflow = readFileSync(fileURLToPath(new URL('../../.github/workflows/jira-sync.yml', import.meta.url)), 'utf8');

describe('jira-sync.yml — the two transitions of a pull request', () => {
    it.each([
        ['an opened pull request', '4', IN_REVIEW.id],
        ['a merged pull request', '5', APPROVED.id],
    ])('moves the issue of %s through the script, with its transition and the status it leads to', (_, id, status) => {
        // Criterion 6: both steps follow the same logic — the same script.
        expect(workflow).toContain(`run: bash scripts/jira-transition.sh "$JIRA_KEY" ${id} ${status}\n`);
    });

    it('calls JIRA nowhere but through the script, and warns nowhere', () => {
        expect(workflow).not.toMatch(/\bcurl\b/);
        expect(workflow).not.toContain('::warning::');
    });

    it('checks the repository out, pinned, before running the script, and may only read it', () => {
        const checkout = workflow.indexOf('uses: actions/checkout@');

        expect(checkout).toBeGreaterThan(-1);
        expect(workflow.slice(checkout)).toMatch(/^uses: actions\/checkout@[0123456789abcdef]{40} #/);
        expect(checkout).toBeLessThan(workflow.indexOf(RUNS_SCRIPT));
        expect(workflow).toMatch(/^permissions:\n {2}contents: read\n/m);
    });

    it('leaves no GitHub credential behind in the checkout, which nothing here pushes with', () => {
        const checkout = workflow.slice(workflow.indexOf('uses: actions/checkout@'));

        expect(checkout).toMatch(/^uses: actions\/checkout@\S+ # \S+\n {8}with:\n {10}persist-credentials: false\n/);
    });

    it('hands both steps the credentials of the service account, and those of nobody else', () => {
        // LUMN-81: the secrets of a person, JIRA_EMAIL and JIRA_API_TOKEN, are gone from every workflow.
        const steps = workflow.split(/\n {6}- name: /).filter((step) => step.includes(RUNS_SCRIPT));

        expect(steps).toHaveLength(2);
        for (const step of steps) {
            expect(step).toContain('JIRA_EMAIL: ${{ secrets.JIRA_PIPELINE_EMAIL }}');
            expect(step).toContain('JIRA_API_TOKEN: ${{ secrets.JIRA_PIPELINE_TOKEN }}');
        }
        for (const [name, content] of workflows()) {
            expect(content, name).not.toMatch(/secrets\.JIRA_(?!PIPELINE_)/);
        }
    });
});
