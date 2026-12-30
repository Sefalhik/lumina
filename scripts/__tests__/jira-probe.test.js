// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURL_REQUEST, JOURNAL, callsIn, fillPath, runSandboxed } from './support/sandbox.js';
import { JIRA_CLOUD, unlikeJira } from './support/jira-cloud.js';
import { read } from './support/repository.js';
import { temporaryDirectory } from './support/temporary.js';

// The real script is run, with the real jira-transition.sh it calls, on a PATH whose curl plays JIRA and
// remembers what it is told: the probe reads back what it writes, and a JIRA that forgot would hide it.
const SCRIPT = fileURLToPath(new URL('../jira-probe.sh', import.meta.url));
const VERSION = 'Sonde du pipeline';
const BACKLOG = { id: '10038', name: 'Backlog' };
const CANCELLED = { id: '10077', name: 'Annulé' };

const CURL = `${JOURNAL}
${CURL_REQUEST}
state="$STUB_DIR/state.json"
# Usage: answer <code> <jq filter> — what is read from the state.
answer() { jq --argjson asked "\${data:-null}" "$2" "$state" > "$out"; code=$1; }
# Usage: change <code> <jq filter> — what is written into it, unless this JIRA only pretends.
change() {
  if [[ "$STUB_PRETENDS" != "$step" ]]; then
    jq --argjson data "$(jq -c --arg field "$STUB_IGNORES" 'del(.[$field])' <<< "\${data:-null}")" "$2" "$state" > "$state.new" && cp "$state.new" "$state"
  fi
  : > "$out"; code=$1
}
path="\${url#*/rest/api/3}"
case "$method $path" in
  "GET /issue/LUMN-167?fields=status") step=status; answer 200 '{fields: {status}}' ;;
  "GET /issue/LUMN-167/transitions") step=transitions
    answer 200 'if .status.id == "10077" then {transitions: [{id: "17", to: {id: "10038", name: "Backlog"}}]}
      else {transitions: [{id: "16", to: {id: "10077", name: "Annulé"}}]} end' ;;
  "POST /issue/LUMN-167/transitions") step=move
    change 204 '(if $data.transition.id == "16" then {id: "10077", name: "Annulé"} else {id: "10038", name: "Backlog"} end) as $to
      | .status = $to | .clock += 1
      | .histories = [{created: "2026-12-28T15:00:0\\(.clock).000+0100", author: {displayName: .account}, items: [{field: "status"}]}] + .histories' ;;
  "GET /issue/LUMN-167?fields=status&expand=changelog") step=history; answer 200 '{changelog: {histories}}' ;;
  "GET /project/10033/versions") step=versions; answer 200 '.versions' ;;
  "POST /version") step=create; change 201 '.versions += [{id: "555", archived: false, released: false} + $data]'
    answer 201 '.versions[-1]' ;;
  "PUT /version/"*) step=version-write; change 200 "(.versions[] | select(.id == \\"\${path##*/}\\")) += \\$data" ;;
  "GET /version/"*/unresolvedIssueCount) step=count; printf . >> "$STUB_DIR/counts"
    if (( $(wc -c < "$STUB_DIR/counts") <= STUB_LATE )); then answer 200 '{issuesCount: 0, issuesUnresolvedCount: 0}'
    else answer 200 '{issuesCount: (.fixVersions | length), issuesUnresolvedCount: 0}'; fi ;;
  "POST /issue/bulkfetch") step=fetch
    answer 200 'if ($asked.issueIdsOrKeys | index("LUMN-167")) and ($asked.fields | index("fixVersions"))
      then {issues: [{key: "LUMN-167", fields: {fixVersions}}]} else {issues: []} end' ;;
  "GET /version/"*) step=version-read; answer 200 ".versions[] | select(.id == \\"\${path##*/}\\")" ;;
  "PUT /issue/LUMN-167") step=attach; [[ "$data" == *'[]'* ]] && step=detach; change 204 '.fixVersions = $data.fields.fixVersions' ;;
  "GET /issue/LUMN-167?fields=fixVersions") step=attached; answer 200 '{fields: {fixVersions}}' ;;
  "DELETE /issue/"*) step=delete-issue; : > "$out"; code=401 ;;
  "DELETE /version/"*) step=delete-version; : > "$out"; code=401 ;;
  "PUT /project/10033") step=change-project; : > "$out"; code=401 ;;
  *) exit 3 ;;
esac
[[ "$STUB_SILENT" == "$step" ]] && exit 28
if [[ "$STUB_FORCED" == "$step="* ]]; then code="\${STUB_FORCED#*=}"; fi
if [[ "$STUB_GARBLED" == "$step" ]]; then printf '<html>' > "$out"; fi
if [[ -f "$STUB_DIR/answer-$step" ]]; then printf '%s' "$(< "$STUB_DIR/answer-$step")" > "$out"; fi
printf '%s' "$code"
`;

// In Paris, or not at all: the day released-issues.sh writes too.
const TODAY = '2027-01-02';
const DATE = `${JOURNAL}
[[ "$TZ $*" == 'Europe/Paris +%F' ]] && printf '${TODAY}\\n'
`;

// Nobody waits: that it was asked to is in the journal.
const SLEEP = `${JOURNAL}\n`;

const probeVersion = (changes = {}) => ({ id: '41', name: VERSION, archived: true, released: false, ...changes });

/** Runs the probe against a JIRA in the state given, that misbehaves the way the test says; `answers`, by step. */
function run({
    state = {},
    pretends = '',
    ignores = 'nothing',
    silent = '',
    forced = '',
    garbled = '',
    answers = {},
    late = 0,
    env = {},
} = {}) {
    const root = temporaryDirectory('jira-probe');
    const [bin, stub, tmp] = ['bin', 'stub', 'tmp'].map((name) => join(root, name));
    mkdirSync(stub);
    mkdirSync(tmp);
    fillPath(bin, {
        real: ['bash', 'jq', 'mktemp', 'rm', 'cp', 'wc'],
        standins: { curl: CURL, date: DATE, sleep: SLEEP },
    });
    const start = {
        status: BACKLOG,
        account: 'Lumina Pipeline',
        clock: 0,
        histories: [
            {
                created: '2026-12-12T23:42:00.000+0100',
                author: { displayName: 'Laurent' },
                items: [{ field: 'status' }],
            },
        ],
        versions: [{ id: '7', name: '2026.12.0', archived: false, released: true }, probeVersion()],
        fixVersions: [],
        ...state,
    };
    writeFileSync(join(stub, 'state.json'), JSON.stringify(start));
    Object.entries(answers).forEach(([step, body]) =>
        writeFileSync(join(stub, `answer-${step}`), JSON.stringify(body)),
    );

    const result = runSandboxed(join(bin, 'bash'), [SCRIPT], {
        encoding: 'utf8',
        env: {
            PATH: bin,
            TMPDIR: tmp,
            STUB_DIR: stub,
            STUB_LOG: join(root, 'calls.log'),
            STUB_PRETENDS: pretends,
            STUB_IGNORES: ignores,
            STUB_SILENT: silent,
            STUB_FORCED: forced,
            STUB_GARBLED: garbled,
            STUB_LATE: String(late),
            JIRA_EMAIL: 'pipeline@example.org',
            JIRA_API_TOKEN: 'token-123',
            ...env,
        },
    });
    return {
        ...result,
        output: `${result.stdout}${result.stderr}`,
        requests: callsIn(join(root, 'calls.log')).filter(([tool]) => tool === 'curl'),
        waits: callsIn(join(root, 'calls.log')).filter(([tool]) => tool === 'sleep'),
        state: JSON.parse(readFileSync(join(stub, 'state.json'), 'utf8')),
        leftovers: readdirSync(tmp),
    };
}

const asked = ({ requests }) =>
    requests.map((call) => `${call[call.indexOf('-X') + 1]} ${call.at(-1).split('/rest/api/3')[1]}`);

function expectFailed(result, message) {
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stdout).not.toContain('no more.');
    expect(result.leftovers).toEqual([]);
}

describe('jira-probe.sh — a token that does what it should', () => {
    it('says so, step by step', () => {
        const result = run();

        expect(result.stderr).toBe('');
        expect(result.stdout).toBe(
            [
                '✓ LUMN-167: Backlog → Annulé (transition 16).',
                '✓ LUMN-167: Annulé → Backlog (transition 17).',
                '✓ signed « Lumina Pipeline ».',
                '✓ version open.',
                '✓ LUMN-167 attached to it.',
                '✓ LUMN-167 found in it, and counted after 0 second(s).',
                '✓ LUMN-167 detached from it.',
                '✓ version renamed.',
                `✓ version released, on ${TODAY}.`,
                '✓ refused, as it should be: delete an issue (HTTP 401).',
                '✓ refused, as it should be: delete a version (HTTP 401).',
                '✓ refused, as it should be: change the project (HTTP 401).',
                '✓ version put away.',
                'The token does what the pipeline needs, and no more.',
                '',
            ].join('\n'),
        );
        expect(result.status).toBe(0);
    });

    it('leaves everything as it found it, and touches no other version', () => {
        const { state, leftovers } = run();

        expect(state.status).toEqual(BACKLOG);
        expect(state.fixVersions).toEqual([]);
        expect(state.versions).toEqual([
            { id: '7', name: '2026.12.0', archived: false, released: true },
            probeVersion({ releaseDate: TODAY }),
        ]);
        expect(leftovers).toEqual([]);
    });

    it('creates its version the first time, and says what it is for', () => {
        const { state, stdout, status } = run({ state: { versions: [] } });

        expect(status).toBe(0);
        expect(stdout).toContain('✓ version created.\n');
        expect(state.versions).toEqual([
            {
                id: '555',
                projectId: 10033,
                name: VERSION,
                description: "Version d'essai du pipeline (LUMN-81), ne pas toucher.",
                archived: true,
                released: false,
                releaseDate: TODAY,
            },
        ]);
    });

    it.each([
        ['the issue left cancelled', { status: CANCELLED }],
        [
            'the version left renamed and published',
            { versions: [probeVersion({ name: `${VERSION}, renommée`, archived: false, released: true })] },
        ],
        ['the issue left in the version', { fixVersions: [{ id: '41' }] }],
    ])('puts right what an interrupted run left: %s', (_, state) => {
        const result = run({ state });

        expect(result.status).toBe(0);
        expect(result.stdout).not.toContain('version created');
        expect(result.state).toMatchObject({ status: BACKLOG, fixVersions: [] });
        expect(result.state.versions.find(({ id }) => id === '41')).toEqual(probeVersion({ releaseDate: TODAY }));
    });

    it('speaks to the gateway, the only address that takes a token with scopes', () => {
        for (const call of run().requests) {
            expect(call.at(-1)).toMatch(/^https:\/\/api\.atlassian\.com\/ex\/jira\/[0-9a-f-]{36}\/rest\/api\/3\//);
        }
    });

    it('asks to delete nothing that exists but its own version', () => {
        const deletions = asked(run()).filter((request) => request.startsWith('DELETE'));

        expect(deletions).toEqual(['DELETE /issue/LUMN-999999999', 'DELETE /version/41']);
    });

    it('asks to change nothing of the project, in case it were let through', () => {
        const [change] = run().requests.filter((call) => call.at(-1).endsWith('/project/10033'));

        expect(change[change.indexOf('-X') + 1]).toBe('PUT');
        expect(change[change.indexOf('--data') + 1]).toBe('{}');
    });

    it('never prints the token, whatever happens', () => {
        for (const world of [{}, { forced: 'status=401' }, { silent: 'versions' }, { forced: 'delete-issue=404' }]) {
            expect(run(world).output).not.toContain('token-123');
        }
    });
});

describe('jira-probe.sh — a token that is not the one', () => {
    it('fails when somebody else signs the move', () => {
        expectFailed(
            run({ state: { account: 'Laurent' } }),
            'the move is signed « Laurent », not « Lumina Pipeline ».',
        );
    });

    it('reads the last move, not the first one it meets', () => {
        // Whatever the order JIRA lists them in: an older move by a person says nothing of this one.
        const later = {
            created: '2026-12-29T09:00:00.000+0100',
            author: { displayName: 'Laurent' },
            items: [{ field: 'summary' }],
        };
        expect(run({ state: { histories: [later] } }).status).toBe(0);

        const byHand = { ...later, items: [{ field: 'status' }] };
        expectFailed(run({ state: { histories: [byHand] } }), 'signed « Laurent »');
    });

    it.each([
        ['delete an issue', 'delete-issue', 404],
        ['delete an issue', 'delete-issue', 204],
        ['delete a version', 'delete-version', 204],
        ['delete a version', 'delete-version', 404],
        ['change the project', 'change-project', 200],
        ['change the project', 'change-project', 400],
    ])('fails when the token may %s: %s=%i', (what, step, code) => {
        expectFailed(
            run({ forced: `${step}=${code}` }),
            `the token may ${what}: JIRA answered HTTP ${code}, and should have refused.`,
        );
    });

    it.each(['delete-issue', 'delete-version', 'change-project'])(
        'takes a 403 for a refusal as well as a 401: %s',
        (step) => {
            expect(run({ forced: `${step}=403` }).stdout).toContain('(HTTP 403).');
        },
    );
});

describe('jira-probe.sh — a JIRA that says yes and does nothing', () => {
    it.each([
        ['attach', 'LUMN-167 is not in the version.', {}],
        ['detach', 'LUMN-167 is still in a version.', {}],
        ['version-write', 'the version is as it was: not open.', {}],
        ['version-write', 'the version is as it was: not renamed.', { versions: [probeVersion({ archived: false })] }],
    ])('is found out by reading back: %s, %s', (pretends, message, state) => {
        expectFailed(run({ pretends, state }), message);
    });
});

describe('jira-probe.sh — a JIRA that changes one thing and not the other', () => {
    it.each([
        ['released', 'released', {}],
        ['releaseDate', 'released', {}],
        ['archived', 'put away', { versions: [probeVersion({ archived: false })] }],
    ])('is found out as well: %s', (ignores, step, state) => {
        expectFailed(run({ ignores, state }), `the version is as it was: not ${step}.`);
    });
});

// What released-issues.sh rests on: JIRA has to count the issues of a version, and give them back by their key.
describe('jira-probe.sh — a version whose issues cannot be found', () => {
    it.each([
        ['fewer', 0],
        ['more', 2],
    ])('fails when JIRA counts %s than there are', (_, count) => {
        const result = run({ answers: { count: { issuesCount: count, issuesUnresolvedCount: 0 } } });

        expectFailed(
            result,
            `JIRA counts ${count} issue(s) in the version after 60 seconds, and it holds LUMN-167 alone.`,
        );
        // Too many may be late as well as too few: what the run before took away.
        expect(result.waits).toHaveLength(31);
    });

    it.each([
        [1, 2],
        [3, 6],
        [30, 60],
    ])('waits for a count that is late, and says by how much: asked %i time(s) too soon', (late, seconds) => {
        const result = run({ late });

        expect(result.status).toBe(0);
        expect(result.stdout).toContain(`✓ LUMN-167 found in it, and counted after ${seconds} second(s).\n`);
        expect(result.waits).toEqual(Array(late).fill(['sleep', '2']));
    });

    it('does not wait for ever', () => {
        expectFailed(run({ late: 31 }), 'JIRA counts 0 issue(s) in the version after 60 seconds');
    });

    it.each([
        ['nothing', []],
        ['the issue out of the version', [{ key: 'LUMN-167', fields: { fixVersions: [{ id: '7' }] } }]],
    ])('fails when JIRA gives back %s', (_, issues) => {
        const result = run({ answers: { fetch: { issues } } });

        expectFailed(result, 'LUMN-167 is in the version, and JIRA gives back «  ».');
    });

    it('fails on an answer that holds no list of issues', () => {
        expectFailed(run({ answers: { fetch: { issues: null } } }), 'carries no list of issues this script reads.');
    });

    it('fails on a count that is not a number', () => {
        expectFailed(
            run({ answers: { count: { issuesCount: null } } }),
            'carries no number of issues this script reads.',
        );
    });

    it('asks for an issue that does not exist as well: a hundred keys in a row always hold some', () => {
        const [fetch] = run().requests.filter((call) => call.at(-1).endsWith('/issue/bulkfetch'));

        expect(JSON.parse(fetch[fetch.indexOf('--data') + 1])).toEqual({
            issueIdsOrKeys: ['LUMN-167', 'LUMN-999999999'],
            fields: ['status', 'resolution', 'fixVersions'],
        });
    });
});

describe('jira-probe.sh — the JIRA played here', () => {
    it('is asked, step by step, for answers JIRA Cloud would give', () => {
        const { state } = run();

        expect(unlikeJira(state.versions[0], JIRA_CLOUD.versions[0])).toEqual([]);
        expect(unlikeJira(state.versions[1], JIRA_CLOUD.versions[0])).toEqual([]);
        expect(unlikeJira({ status: BACKLOG }, JIRA_CLOUD.status.fields)).toEqual([]);
    });
});

describe('jira-probe.sh — a JIRA that refuses, or does not answer', () => {
    const STEPS = [
        'status',
        'move',
        'history',
        'versions',
        'version-write',
        'version-read',
        'attach',
        'attached',
        'count',
        'fetch',
        'detach',
    ];

    it.each(STEPS)('stops at the first refusal: %s', (step) => {
        expectFailed(run({ forced: `${step}=403` }), 'JIRA refused the credentials for LUMN-167 (HTTP 403).');
    });

    it('stops when its version cannot be created', () => {
        expectFailed(run({ forced: 'create=403', state: { versions: [] } }), 'refused the credentials');
    });

    it.each([
        ['create', 404, 'POST /version', { versions: [] }],
        ['version-write', 400, 'PUT /version/41', {}],
        ['version-write', 404, 'PUT /version/41', {}],
        ['versions', 404, 'GET /project/10033/versions', {}],
    ])('names the permission that is missing, which JIRA does not: %s, HTTP %i', (step, code, request, state) => {
        // Met for real on 2026-12-28: the first message said that LUMN-167 did not exist.
        const result = run({ forced: `${step}=${code}`, state });

        expectFailed(result, `JIRA answered HTTP ${code} to ${request}: the account may not manage the versions`);
        expect(result.stderr).toContain('the group of the Jira administrators');
    });

    it.each([
        ['status', 404, 'JIRA knows no issue LUMN-167'],
        ['attach', 400, 'JIRA answered HTTP 400 for LUMN-167.'],
        ['version-write', 500, 'JIRA answered HTTP 500 for LUMN-167.'],
    ])('does not blame that permission for the rest: %s, HTTP %i', (step, code, message) => {
        const result = run({ forced: `${step}=${code}` });

        expectFailed(result, message);
        expect(result.stderr).not.toContain('Jira administrators');
    });

    it.each([...STEPS, 'delete-issue', 'delete-version', 'change-project'])(
        'stops when nothing comes back: %s',
        (step) => {
            expectFailed(run({ silent: step }), 'JIRA could not be reached for LUMN-167.');
        },
    );

    it.each(['status', 'history', 'versions', 'attached', 'count', 'fetch'])(
        'stops on an answer it cannot read: %s',
        (step) => {
            expectFailed(run({ garbled: step }), 'this script reads.');
        },
    );

    it.each([
        ['an answer that is not JSON', { garbled: 'create' }],
        ['no answer', { silent: 'create' }],
    ])('stops when the version it creates comes back with %s', (_, world) => {
        const result = run({ ...world, state: { versions: [] } });

        expectFailed(result, 'LUMN-167');
        // Without its number, nothing may be written to any version.
        expect(asked(result).filter((request) => request.startsWith('PUT'))).toEqual([]);
    });

    it('does not take a version it cannot read back for one that changed', () => {
        expectFailed(run({ garbled: 'version-read' }), 'the version is as it was: not open.');
    });

    it.each(['JIRA_EMAIL', 'JIRA_API_TOKEN'])('asks nothing without %s', (setting) => {
        const result = run({ env: { [setting]: '' } });

        expectFailed(result, `${setting} is empty`);
        expect(result.requests).toEqual([]);
    });
});

// The numbers of JIRA are written on both sides: here, and in the reference a person reads.
describe('jira-probe.sh — the statuses and transitions it names', () => {
    const script = read('scripts/jira-probe.sh');
    const reference = read('docs/jira-workflow-reference.md');

    it.each([
        ['BACKLOG', 'Backlog'],
        ['CANCELLED', 'Annulé'],
    ])('%s is the status the reference calls %s', (name, status) => {
        const [, id] = script.match(new RegExp(`^${name}=(\\d+)$`, 'm'));

        expect(reference).toContain(`| ${status} | ${id} |`);
    });

    it('every move it asks for leads, in the reference, where it says', () => {
        const moves = [...script.matchAll(/"\$ISSUE" (\d+) "\$(\w+)"/g)].map(([, id, target]) => `${id} ${target}`);
        // Put right if an interrupted run left it cancelled, then there and back.
        expect(moves).toEqual(['17 BACKLOG', '16 CANCELLED', '17 BACKLOG']);

        const row = (id) => reference.split('\n').find((line) => line.startsWith(`| ${id} |`));
        expect(row(16)).toMatch(/→ Annulé \|/);
        expect(row(17)).toContain('| Annulé → Backlog |');
    });
});

// The workflow is read, not run: each line of it is what a later edit could drop in silence.
const WORKFLOW = read('.github/workflows/jira-probe.yml');

describe('jira-probe.yml', () => {
    it('is started by hand, and by a pull request that changes what it tries', () => {
        expect(WORKFLOW).toMatch(/^ {2}workflow_dispatch:$/m);
        const paths = [...WORKFLOW.matchAll(/^ {6}- (\S+)$/gm)].map(([, path]) => path);
        expect(paths).toEqual([
            '.github/workflows/jira-probe.yml',
            'scripts/jira-probe.sh',
            'scripts/jira-transition.sh',
            'scripts/lib/jira.sh',
        ]);
        for (const path of paths) expect(read(path)).not.toBe('');
    });

    it('runs the script with the secrets of the pipeline, and nothing else of them', () => {
        expect(WORKFLOW).toContain('run: bash scripts/jira-probe.sh\n');
        expect([...WORKFLOW.matchAll(/secrets\.(\w+)/g)].map(([, name]) => name)).toEqual([
            'JIRA_PIPELINE_EMAIL',
            'JIRA_PIPELINE_TOKEN',
        ]);
        expect(WORKFLOW).not.toContain('pull_request_target');
    });

    it('never runs twice at once, on an issue and a version there is one of', () => {
        expect(WORKFLOW).toMatch(/^concurrency:\n {2}group: jira-probe\n {2}cancel-in-progress: false$/m);
    });

    it('is skipped on a pull request from a fork, which is given no secret', () => {
        expect(WORKFLOW).toContain(
            "if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository\n",
        );
    });

    it('only reads the repository, and leaves no credential behind', () => {
        expect(WORKFLOW).toMatch(/^permissions:\n {2}contents: read\n/m);
        expect(WORKFLOW).toContain('persist-credentials: false');
    });
});
