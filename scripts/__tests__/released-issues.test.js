// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { issueScript } from './support/issue-script.js';
import { JIRA_CLOUD, unlikeJira } from './support/jira-cloud.js';
import { inRepository, read } from './support/repository.js';
import { CURL_REQUEST, JOURNAL, runSandboxed } from './support/sandbox.js';

const PREPROD = { id: '10042', name: 'En préproduction' };
const PRODUCTION = { id: '10043', name: 'En production' };
const DONE = { id: '10000', name: 'Done' };
const TODAY = '2027-01-02';
const ERROR = '::error title=JIRA — production::';
const NOTHING_RELEASED = 'What has moved stays, and no version was released';

// Plays JIRA, from a file it reads and writes: the versions, and the issues each holds. `unlikeJira` holds what it
// answers to what JIRA Cloud really does. STUB_HIDES is an issue it counts and leaves out, STUB_LATE a version whose
// count is one issue late, STUB_PRETENDS a step it accepts and does nothing of, STUB_OPEN a transition that closes
// nothing, STUB_SILENT a step that never answers; STUB_FORCED one that answers STUB_CODE and STUB_BODY instead.
const CURL = `${JOURNAL}
${CURL_REQUEST}
state="$STUB_STATE"; path="\${url#*/rest/api/3}"; body=''; filter=''
key="\${path#/issue/}"; key="\${key%%[/?]*}"; id="\${path#/version/}"; id="\${id%%/*}"
case "$method $path" in
  "GET /project/10033/versions") step=versions; code=200; body='.versions' ;;
  "GET /version/"*/unresolvedIssueCount) step=count; code=200
    body='[.issues[] | select(any(.versions[]?; . == $id))]
      | {issuesCount: (length - (if $id == $late then 1 else 0 end)), issuesUnresolvedCount: (map(select(.resolution == null)) | length)}' ;;
  "GET /version/"*) step=version-read; code=200; body='.versions[] | select(.id == $id)' ;;
  "PUT /version/"*) step=release; code=200; filter='(.versions[] | select(.id == $id)) += $data'
    [[ "$STUB_PRETENDS" == release-date ]] && filter="\${filter/\\$data/(\\$data | del(.releaseDate))}" ;;
  "POST /issue/bulkfetch") step=fetch; code=200
    body='. as $jira | {issueErrors: [], issues: [$data.issueIdsOrKeys[] | select(. != $hides and $jira.issues[.]) as $k
      | {key: $k, fields: ($jira.issues[$k] | {status, resolution} + (if .versions then {fixVersions: (.versions | map({id: .}))} else {} end))}] | reverse}' ;;
  "GET /issue/$key?fields=status") step=$key; code=200; body='{fields: {status: .issues[$key].status}}' ;;
  "GET /issue/$key/transitions") step=transitions; code=200
    body='{transitions: (if .issues[$key].status.id == "10042" then [{id: "7", to: {id: "10043", name: "En production"}}] else [] end)}' ;;
  "POST /issue/$key/transitions") step=move; code=204
    filter='.issues[$key] += {status: {id: "10043", name: "En production"}} + (if $open then {} else {resolution: {id: "10000", name: "Done"}} end)' ;;
  *) exit 3 ;;
esac
[[ "$STUB_SILENT" == "$step" ]] && exit 28
if [[ "$STUB_FORCED" == "$step" ]]; then printf '%s' "$STUB_BODY" > "$out"; printf '%s' "$STUB_CODE"; exit 0; fi
play() {
  jq --arg key "$key" --arg id "$id" --arg hides "$STUB_HIDES" --arg late "$STUB_LATE" --argjson open "\${STUB_OPEN:-false}" --argjson data "\${data:-null}" "$1" "$state"
}
if [[ -n "$filter" && "$STUB_PRETENDS" != "$step" ]]; then play "$filter" > "$state.new"; cp "$state.new" "$state"; fi
if [[ -n "$body" ]]; then play "$body" > "$out"; else : > "$out"; fi
printf '%s' "$code"
`;

// The day is given: what the test finds in JIRA does not depend on when it runs. In Paris, or not at all.
const DATE = `${JOURNAL}
[[ "$TZ $*" == 'Europe/Paris +%F' && -z "$STUB_NO_DAY" ]] && printf '${TODAY}\\n'
`;

const issue = (versions, status = PREPROD, resolution = null) => ({ versions: [versions].flat(), status, resolution });
/** JIRA answers this at one step, instead of what it should. */
const instead = (step, code, body) => ({
    STUB_FORCED: step,
    STUB_CODE: String(code),
    STUB_BODY: typeof body === 'string' ? body : JSON.stringify(body),
});
const refused = (step) => instead(step, 401, {});

/**
 * A repository with three versions, one commit each, the last one not in production; and a JIRA that knows them.
 *
 * @param {{issues?: object, versions?: object[]}} [jira]
 */
function world({ issues = { 'LUMN-2': issue('1'), 'LUMN-9': issue('2') }, versions } = {}) {
    const { root, git, breakGit, commit, run } = issueScript(inRepository('scripts/released-issues.sh'), {
        name: 'released-issues',
        curl: CURL,
        real: ['cp', 'seq'],
        standins: { date: DATE },
    });
    // Ten comes after nine, which the alphabet does not say.
    ['2026.12.9', '2026.12.10', '2027.01.0'].forEach((version) => {
        commit(`Cut ${version}`);
        git('tag', '-a', version, '-m', version);
    });
    const file = join(root, 'jira.json');
    const known = versions ?? [
        { id: '1', name: '2026.12.9', released: true, releaseDate: '2026-12-25' },
        { id: '2', name: '2026.12.10', released: false },
        { id: '3', name: '2027.01.0', released: false },
        { id: '4', name: 'Sonde du pipeline', released: false, archived: true },
    ];
    writeFileSync(file, JSON.stringify({ versions: known, issues }));
    const jira = () => JSON.parse(readFileSync(file, 'utf8'));
    return {
        git,
        breakGit,
        jira,
        change: (edit) => {
            const state = jira();
            edit(state);
            writeFileSync(file, JSON.stringify(state));
        },
        statusOf: (key) => jira().issues[key].status.name,
        version: (name) => jira().versions.find((version) => version.name === name),
        /** What the played JIRA answers, asked without the script. */
        ask(method, path, data) {
            const answer = join(root, 'answer.json');
            const body = data ? ['--data', JSON.stringify(data)] : [];
            const asked = ['-o', answer, '-X', method, ...body, `https://jira.example.org/rest/api/3${path}`];
            runSandboxed(join(root, 'bin', 'curl'), asked, {
                env: { PATH: join(root, 'bin'), STUB_LOG: join(root, 'asked.log'), STUB_STATE: file },
            });
            return JSON.parse(readFileSync(answer, 'utf8'));
        },
        run: (args = ['2026.12.10'], env = {}) =>
            run(args, {
                STUB_STATE: file,
                STUB_PRETENDS: '',
                STUB_HIDES: '',
                STUB_LATE: '',
                STUB_SILENT: '',
                STUB_FORCED: '',
                ...env,
            }),
    };
}

const released = ({ requests }) => requests.filter(({ method }) => method === 'PUT').map(({ path }) => path);

/** The run is red, says this, and has neither moved an issue nor released a version. */
function expectNothingDone(result, message) {
    expect(result.status).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain(`${ERROR}${message}`);
    expect(result.moved).toEqual([]);
    expect(released(result)).toEqual([]);
}

describe('released-issues.sh — a version production was seen serving', () => {
    it('moves its issues and those of the versions before it, closes them, then releases it', () => {
        const site = world({
            issues: { 'LUMN-2': issue('1'), 'LUMN-30': issue('2'), 'LUMN-4': issue('2'), 'LUMN-5': issue('3') },
        });

        const result = site.run();

        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
        expect(result.leftovers).toEqual([]);
        expect(result.moved).toEqual(['LUMN-2', 'LUMN-4', 'LUMN-30']);
        ['LUMN-2', 'LUMN-4', 'LUMN-30'].forEach((key) =>
            expect(site.jira().issues[key]).toMatchObject({ status: PRODUCTION, resolution: DONE }),
        );
        expect(result.summary).toBe(
            [
                '### JIRA — production',
                '',
                'Production serves 2026.12.9 2026.12.10: 3 issue(s), 3 to move.',
                '- ✓ LUMN-2: En préproduction → En production (transition 7).',
                '- ✓ LUMN-4: En préproduction → En production (transition 7).',
                '- ✓ LUMN-30: En préproduction → En production (transition 7).',
                'Version 2026.12.9 is released already.',
                `Version 2026.12.10 is released, on ${TODAY}.`,
                '',
            ].join('\n'),
        );
    });

    it('leaves alone the issues of a later version, and those of none', () => {
        const site = world({
            issues: { 'LUMN-2': issue('1'), 'LUMN-3': issue('2'), 'LUMN-5': issue('3'), 'LUMN-6': issue([]) },
        });

        expect(site.run().status).toBe(0);
        expect([site.statusOf('LUMN-5'), site.statusOf('LUMN-6')]).toEqual([PREPROD.name, PREPROD.name]);
        expect(site.version('2027.01.0').released).toBe(false);
    });

    it('releases the version on the day it is in Paris, and leaves to another the date it has', () => {
        const site = world();

        const result = site.run();

        expect(released(result)).toEqual(['/version/2']);
        expect(site.version('2026.12.10')).toMatchObject({ released: true, releaseDate: TODAY });
        expect(site.version('2026.12.9').releaseDate).toBe('2026-12-25');
    });

    it('changes nothing the second time, and passes', () => {
        const site = world();
        site.run();

        const again = site.run();

        expect(again.status).toBe(0);
        expect(again.moved).toEqual([]);
        expect(released(again)).toEqual([]);
        expect(again.summary).toContain('2 issue(s), 0 to move.');
    });

    it('reads the whole project, a hundred at a time, to a hundred keys that name no issue', () => {
        const site = world({ issues: { 'LUMN-100': issue('1'), 'LUMN-101': issue('2'), 'LUMN-200': issue([]) } });

        const result = site.run();
        const asked = result.requests
            .filter(({ path }) => path === '/issue/bulkfetch')
            .map(({ data }) => data.issueIdsOrKeys);
        const project = [
            [100, 'LUMN-1', 'LUMN-100'],
            [100, 'LUMN-101', 'LUMN-200'],
            [100, 'LUMN-201', 'LUMN-300'],
        ];

        expect(result.moved).toEqual(['LUMN-100', 'LUMN-101']);
        // Twice: to know what to move, and to see what it gave.
        expect(asked.map((keys) => [keys.length, keys[0], keys.at(-1)])).toEqual([...project, ...project]);
    });

    it('is not stopped by an issue that has no versions at all: some kinds of issue have no such field', () => {
        const site = world({
            issues: { 'LUMN-2': issue('1'), 'LUMN-6': { status: PREPROD, resolution: null }, 'LUMN-9': issue('2') },
        });

        const result = site.run();

        expect(result.status).toBe(0);
        expect(result.moved).toEqual(['LUMN-2', 'LUMN-9']);
    });

    it('goes on past a hundred that holds none of them', () => {
        const site = world({ issues: { 'LUMN-5': issue([]), 'LUMN-101': issue('1'), 'LUMN-120': issue('2') } });

        const result = site.run();

        expect(result.status).toBe(0);
        expect(result.moved).toEqual(['LUMN-101', 'LUMN-120']);
    });

    it('moves once an issue that two of these versions hold, and still looks for the others', () => {
        const site = world({ issues: { 'LUMN-2': issue(['1', '2']), 'LUMN-150': issue('2') } });

        const result = site.run();

        expect(result.moved).toEqual(['LUMN-2', 'LUMN-150']);
        expect(result.status).toBe(0);
    });
});

describe('released-issues.sh — an issue that is not where it should be', () => {
    it('is named with its real status, the others move, and no version is released', () => {
        const site = world({
            issues: {
                'LUMN-2': issue('1'),
                'LUMN-3': issue('2', { id: '10044', name: 'Bloqué' }),
                'LUMN-4': issue('2'),
            },
        });

        const result = site.run();

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2', 'LUMN-4']);
        expect(result.errors).toEqual([
            `${ERROR}LUMN-3 is in Bloqué: transition 7 is not available from there.`,
            `${ERROR}1 to set right by hand, then start this job again. ${NOTHING_RELEASED}.`,
        ]);
        expect(released(result)).toEqual([]);
    });

    it('passes once set right by hand, on the same run started again', () => {
        const site = world({ issues: { 'LUMN-2': issue('1'), 'LUMN-3': issue('2', { id: '10044', name: 'Bloqué' }) } });
        site.run();
        site.change(({ issues }) => (issues['LUMN-3'].status = PREPROD));

        const again = site.run();

        expect(again.status).toBe(0);
        expect(again.moved).toEqual(['LUMN-3']);
        expect(site.version('2026.12.10').released).toBe(true);
    });
});

describe('released-issues.sh — an issue left behind, or left open', () => {
    it.each(['LUMN-2', 'LUMN-9'])('moves nothing when JIRA counts an issue it does not give back: %s', (hidden) => {
        const result = world().run(undefined, { STUB_HIDES: hidden });

        expectNothingDone(result, 'JIRA counts 2 issue(s) in these versions, and gives back 1.');
    });

    it.each([
        ['the last one of the project', { 'LUMN-2': issue('1'), 'LUMN-9': issue('2'), 'LUMN-105': issue('2') }],
        ['one among the others', { 'LUMN-2': issue('1'), 'LUMN-9': issue('2'), 'LUMN-10': issue('2') }],
    ])('moves nothing when the count is late, rather than miss an issue: %s', (_, issues) => {
        const result = world({ issues }).run(undefined, { STUB_LATE: '2' });

        expectNothingDone(result, 'JIRA counts 2 issue(s) in these versions, and gives back 3.');
    });

    it('moves nothing when JIRA lists apart an issue it could not give back, under the same 200', () => {
        const errors = [{ id: 'LUMN-9', errorMessage: 'Try again later.' }];
        const result = world().run(undefined, instead('fetch', 200, { issues: [], issueErrors: errors }));

        expectNothingDone(result, 'JIRA could not give back every issue it was asked for: [{"id":"LUMN-9"');
    });

    it('releases nothing when the transition closes no issue any more: green on the board, open in the reports', () => {
        const result = world().run(undefined, { STUB_OPEN: 'true' });

        expect(result.status).toBe(1);
        expect(result.errors).toEqual([
            `${ERROR}LUMN-2 is in production, and still open: transition 7 has to set a resolution.`,
            `${ERROR}LUMN-9 is in production, and still open: transition 7 has to set a resolution.`,
            `${ERROR}2 to set right by hand, then start this job again. ${NOTHING_RELEASED}.`,
        ]);
        expect(released(result)).toEqual([]);
    });

    it('finds as well an issue that was in production before, and never closed', () => {
        const site = world({ issues: { 'LUMN-2': issue('1', PRODUCTION), 'LUMN-9': issue('2') } });

        const result = site.run();

        expect(result.errors).toEqual([
            `${ERROR}LUMN-2 is in production, and still open: transition 7 has to set a resolution.`,
            `${ERROR}1 to set right by hand, then start this job again. ${NOTHING_RELEASED}.`,
        ]);
        expect(released(result)).toEqual([]);
    });

    it('releases nothing when JIRA says an issue has moved, and it has not', () => {
        const result = world().run(undefined, { STUB_PRETENDS: 'move' });

        expect(result.status).toBe(1);
        expect(result.errors[0]).toBe(`${ERROR}LUMN-2 was moved, and is not in production.`);
        expect(released(result)).toEqual([]);
    });

    it.each([
        ['nothing', 'release'],
        ['the date aside', 'release-date'],
    ])('does not take for released a version JIRA says it changed, when it changed %s', (_, pretends) => {
        const result = world().run(undefined, { STUB_PRETENDS: pretends });

        expect(result.status).toBe(1);
        expect(result.errors).toEqual([
            `${ERROR}JIRA accepted the change, and the version is as it was: not released.`,
        ]);
        expect(result.summary).not.toContain('is released, on');
    });
});

describe('released-issues.sh — a version that is not ready to be told', () => {
    it.each(['2026.12.9', '2026.12.10'])('moves nothing when JIRA does not have it: %s', (missing) => {
        const site = world();
        site.change((state) => (state.versions = state.versions.filter(({ name }) => name !== missing)));

        expectNothingDone(site.run(), `JIRA has no version ${missing}: create it`);
    });

    it.each([
        ['2026.12.9', { 'LUMN-9': issue('2') }],
        ['2026.12.10', { 'LUMN-2': issue('1') }],
    ])('moves nothing when no issue was attached to it: %s', (version, issues) => {
        expectNothingDone(world({ issues }).run(), `JIRA holds no issue in version ${version}: attach them`);
    });

    it.each([
        ['a version nobody cut', ['2026.12.11'], 'no version 2026.12.11 was ever cut'],
        ['a branch', ['main'], "'main' is not a version"],
        ['nothing', [], "'' is not a version"],
        ['two versions', ['2026.12.9', '2026.12.10'], "'2026.12.9 2026.12.10' is not a version"],
    ])('asks JIRA nothing for %s', (_, args, message) => {
        const result = world().run(args);

        expectNothingDone(result, message);
        expect(result.requests).toEqual([]);
    });

    it('asks JIRA nothing when git cannot say what the version contains', () => {
        const site = world();
        site.breakGit('tag');

        const result = site.run();

        expectNothingDone(result, 'git cannot list the versions');
        expect(result.requests).toEqual([]);
    });
});

describe('released-issues.sh — a JIRA that refuses, does not answer, or that it cannot read', () => {
    const READS = ['versions', 'count', 'fetch'];

    it.each(READS)('moves nothing when the credentials are refused: %s', (step) => {
        const result = world().run(undefined, refused(step));

        expectNothingDone(result, 'JIRA refused the credentials for version 2026.12.10 (HTTP 401).');
        // What to look at, as every script that speaks to JIRA says it.
        expect(result.stdout).toContain('  → JIRA_EMAIL and JIRA_API_TOKEN');
        expect(result.stdout).not.toContain('  → JIRA refused');
    });

    // The refusals recorded, then those JIRA documents, and what stands before it on the way.
    it.each([
        ...JIRA_CLOUD.refusals.map(({ what, status, body }) => [what, status, body]),
        ['no right', 403, ''],
        ['too many requests', 429, ''],
        ['a failure of its own', 500, { errorMessages: ['Internal server error'], errors: {} }],
        ['a page', 503, '<html><body>Service Unavailable</body></html>'],
    ])('moves nothing on a refusal, whatever it is made of: %s, HTTP %i', (_, code, body) => {
        READS.forEach((step) => {
            const result = world().run(undefined, instead(step, code, body));

            expectNothingDone(result, 'JIRA ');
            expect(result.errors[0], step).toContain(`HTTP ${code}`);
        });
    });

    it.each(READS)('moves nothing when no answer comes: %s', (step) => {
        expectNothingDone(
            world().run(undefined, { STUB_SILENT: step }),
            'JIRA could not be reached for version 2026.12.10.',
        );
    });

    // Each under a 200: what a proxy, a cut connection or a change of the API would give.
    it.each([
        ['a page', '<html>'],
        ['nothing', ''],
        ['an answer cut halfway', '{"issues":[{"key":"LUMN-2","fie'],
        ['null', 'null'],
        ['a number', '12'],
        ['a text', '"maintenance"'],
        ['an object that says nothing', '{}'],
        ['the wrong kinds', '{"issues":{},"issuesCount":"12"}'],
    ])('moves nothing on an answer it cannot read: %s', (_, body) => {
        READS.forEach((step) => {
            const result = world().run(undefined, instead(step, 200, body));

            expectNothingDone(result, "JIRA's answer");
            expect(result.errors[0], step).toContain('this script');
        });
    });

    it('moves nothing when an issue comes back with a key that is none, rather than pass it over', () => {
        const issues = [{ key: 'nonsense', fields: { status: PREPROD, resolution: null, fixVersions: [{ id: '2' }] } }];
        const result = world().run(undefined, instead('fetch', 200, { issues }));

        expectNothingDone(result, "JIRA's answer for version 2026.12.10 carries an issue this script cannot read.");
    });

    it.each([
        ['refused', refused('LUMN-3'), 'JIRA refused the credentials for LUMN-3 (HTTP 401).'],
        ['out of reach', { STUB_SILENT: 'LUMN-3' }, 'JIRA could not be reached for LUMN-3.'],
    ])('stops at the first issue it does not answer for, and finishes the next time: %s', (_, env, message) => {
        const site = world({ issues: { 'LUMN-2': issue('1'), 'LUMN-3': issue('2'), 'LUMN-4': issue('2') } });

        const result = site.run(undefined, env);

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2']);
        expect(result.errors).toEqual([`${ERROR}${message} ${NOTHING_RELEASED}: start this job again.`]);
        expect(released(result)).toEqual([]);

        const again = site.run();
        expect(again.status).toBe(0);
        expect(again.moved).toEqual(['LUMN-3', 'LUMN-4']);
        expect(site.version('2026.12.10').released).toBe(true);
    });

    it.each([
        [
            'another change at the same moment',
            409,
            { errorMessages: ['Conflict'], errors: {} },
            'HTTP 409 for LUMN-2: Conflict.',
        ],
        [
            'a field it wants',
            400,
            { errorMessages: [], errors: { resolution: 'Resolution is required.' } },
            'HTTP 400 for LUMN-2: resolution: Resolution is required.',
        ],
        ['too many requests', 429, '', 'refuses to go on with LUMN-2 (HTTP 429).'],
    ])('stops when a move is refused, and says it in the words of JIRA: %s', (_, code, body, message) => {
        const result = world().run(undefined, instead('move', code, body));

        expect(result.status).toBe(1);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain(message);
        expect(released(result)).toEqual([]);
    });

    it.each([
        ['release', 400, 'JIRA answered HTTP 400 to PUT /version/2: the account may not manage the versions'],
        ['version-read', 503, 'JIRA answered HTTP 503 for version 2026.12.10.'],
    ])('says so when the issues have moved and the version could not be released: %s', (step, code, message) => {
        const site = world();

        const result = site.run(undefined, instead(step, code, ''));

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2', 'LUMN-9']);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain(message);
        // Nothing is lost: the next run has only the version left to release.
        expect(site.run()).toMatchObject({ status: 0, moved: [] });
        expect(site.version('2026.12.10').released).toBe(true);
    });

    it.each(['JIRA_EMAIL', 'JIRA_API_TOKEN'])('asks nothing without %s', (setting) => {
        const result = world().run(undefined, { [setting]: '' });

        expectNothingDone(result, `${setting} is empty`);
        expect(result.requests).toEqual([]);
    });

    it('says each thing once in GitHub, whichever script found it', () => {
        const inGitHub = { GITHUB_ACTIONS: 'true' };

        const byAnother = world().run(undefined, { ...inGitHub, ...refused('LUMN-2') });
        expect(`${byAnother.stdout}${byAnother.stderr}`.match(/^::error/gm)).toHaveLength(1);
        const byTheVersion = world().run(['main'], inGitHub);
        expect(`${byTheVersion.stdout}${byTheVersion.stderr}`.match(/::error/g)).toHaveLength(1);
    });
});

describe('released-issues.sh — a command that fails where nobody expected it', () => {
    // GitHub would show an exit status, and nothing else.
    const SILENT = `${ERROR}The script stopped without saying why (exit status 1): read the end of its log. ${NOTHING_RELEASED}.`;

    it('is said on the page of the run, before JIRA is asked anything', () => {
        const result = world().run(undefined, { GITHUB_STEP_SUMMARY: '/nonexistent/summary.md' });

        expect(result.status).toBe(1);
        expect(result.requests).toEqual([]);
        expect(result.errors).toEqual([SILENT]);
    });

    it('is said as well once the issues have moved, and the version is not released on no day', () => {
        const result = world().run(undefined, { STUB_NO_DAY: 'yes' });

        expect(result.status).toBe(1);
        expect(result.moved).toEqual(['LUMN-2', 'LUMN-9']);
        expect(result.errors).toEqual([SILENT]);
        expect(released(result)).toEqual([]);
    });
});

// A stand-in written from memory proves the memory of whoever wrote it.
describe('released-issues.sh — the JIRA played here', () => {
    it.each([
        ['versions', 'GET', '/project/10033/versions'],
        ['count', 'GET', '/version/2/unresolvedIssueCount'],
        ['fetch', 'POST', '/issue/bulkfetch', { issueIdsOrKeys: ['LUMN-2', 'LUMN-9', 'LUMN-3'] }],
        ['fetchNone', 'POST', '/issue/bulkfetch', { issueIdsOrKeys: ['LUMN-3'] }],
        ['status', 'GET', '/issue/LUMN-2?fields=status'],
        ['transitions', 'GET', '/issue/LUMN-2/transitions'],
    ])('answers nothing JIRA Cloud would not: %s', (name, method, path, data) => {
        const site = world({ issues: { 'LUMN-2': issue('1'), 'LUMN-9': issue('2', PRODUCTION, DONE) } });

        const played = site.ask(method, path, data);

        expect(played).not.toEqual({});
        expect(unlikeJira(played, JIRA_CLOUD[name], name)).toEqual([]);
    });
});

// The numbers of JIRA are written on both sides: here, and in the reference a person reads.
describe('released-issues.sh — the transition it names', () => {
    it('leads, in the reference, to the status it expects', () => {
        const reference = read('docs/jira-workflow-reference.md');
        const [transition, target] = ['TRANSITION', 'TARGET'].map(
            (name) => new RegExp(`^${name}=(\\d+)$`, 'm').exec(read('scripts/released-issues.sh'))[1],
        );

        expect(reference).toMatch(
            new RegExp(`^\\| ${transition} \\| Mettre en production \\| En préproduction → En production \\|`, 'm'),
        );
        expect(reference).toContain(`| En production | ${target} |`);
    });
});
