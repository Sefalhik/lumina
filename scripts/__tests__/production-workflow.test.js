// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { actionPins } from '../pinned-actions.js';
import { eventsOf, jobLimits, jobOf, read, stepScriptOf } from './support/repository.js';
import { BASH, JOURNAL, callsIn, fillPath, runSandboxed } from './support/sandbox.js';
import { temporaryDirectory } from './support/temporary.js';

// .github/workflows/production.yml looks at a site and writes to JIRA. It is read as text, for what a later edit
// could drop in silence; and its one script is run, as the runner would. The scripts it calls have their own tests.
const WORKFLOW = read('.github/workflows/production.yml');
const job = (name) => jobOf(WORKFLOW, name);

describe('production.yml — what it declares', () => {
    it('starts by hand, and from nothing a stranger can cause', () => {
        expect(eventsOf(WORKFLOW)).toEqual(['workflow_dispatch']);
    });

    it('asks for a version, and has none to propose', () => {
        expect(WORKFLOW).toMatch(/^ {6}version:\n(?: {8}.*\n)*? {8}type: string\n {8}required: true\n\n/m);
        expect(WORKFLOW).not.toMatch(/^\s*default:/m);
    });

    it('looks first, and writes to JIRA only if what it saw was green', () => {
        expect(jobLimits(WORKFLOW)).toEqual([
            { job: 'probe', minutes: 10 },
            { job: 'issues', minutes: 20 },
        ]);
        expect(job('issues')).toMatch(/^ {4}needs: \[probe\]$/m);
        // Without a condition of its own, a job waits for the success of those it needs.
        expect(WORKFLOW).not.toMatch(/^\s*if:|continue-on-error|always\(\)|\|\|/m);
    });

    it('knows nothing of the server: neither its key, nor its address, nor the environment that holds them', () => {
        expect(WORKFLOW).not.toMatch(/DEPLOY_SSH|\bssh\b|alwaysdata/);
        expect(job('probe')).toMatch(/^ {4}environment:\n {6}name: production-probes\n {6}deployment: false$/m);
        expect(job('issues')).not.toMatch(/environment:/);
    });

    it('gives the password of the site to the job that looks, the token of JIRA to the one that writes', () => {
        const secrets = (name) => [...job(name).matchAll(/secrets\.(\w+)/g)].map(([, secret]) => secret);

        expect(secrets('probe')).toEqual(['SMOKE_BASIC_USER', 'SMOKE_BASIC_PASSWORD']);
        expect(secrets('issues')).toEqual(['JIRA_PIPELINE_EMAIL', 'JIRA_PIPELINE_TOKEN']);
    });

    it('reads the repository, and no more, without leaving a credential behind', () => {
        expect(WORKFLOW).toMatch(/^permissions: \{\}$/m);
        ['probe', 'issues'].forEach((name) => {
            expect(job(name), name).toMatch(/^ {4}permissions:\n {6}contents: read\n\n {4}steps:$/m);
            // The commit of a version is in its tag, and what it contains in the history.
            expect(job(name), name).toMatch(/^ {8}with:\n {10}persist-credentials: false\n {10}fetch-depth: 0$/m);
        });
    });

    it('never runs twice at once, and is never stopped halfway by another', () => {
        expect(WORKFLOW).toMatch(/^concurrency:\n {2}group: production-in-jira\n {2}cancel-in-progress: false$/m);
    });

    it('uses the very actions CI does: no pull request runs this workflow', () => {
        const exercised = actionPins(read('.github/workflows/ci.yml'));
        const used = actionPins(WORKFLOW);

        expect(used).toHaveLength(3);
        used.forEach((pin) => expect(exercised).toContainEqual(pin));
    });

    it('hands every value to a script through the environment, never as text', () => {
        const expressions = WORKFLOW.split('\n').filter((line) => line.includes('${{'));

        expect(expressions.map((line) => line.trim())).toEqual([
            'run-name: Production — ${{ inputs.version }}',
            'VERSION: ${{ inputs.version }}',
            'SITE_URL: ${{ vars.SITE_URL }}',
            'SMOKE_BASIC_USER: ${{ secrets.SMOKE_BASIC_USER }}',
            'SMOKE_BASIC_PASSWORD: ${{ secrets.SMOKE_BASIC_PASSWORD }}',
            'VERSION: ${{ inputs.version }}',
            'JIRA_EMAIL: ${{ secrets.JIRA_PIPELINE_EMAIL }}',
            'JIRA_API_TOKEN: ${{ secrets.JIRA_PIPELINE_TOKEN }}',
        ]);
    });

    it('moves the issues of the version it was asked about', () => {
        expect(job('issues')).toMatch(/^ {8}run: bash scripts\/released-issues\.sh "\$VERSION"$/m);
    });

    it('installs what the probes need, without the tools of development', () => {
        expect(job('probe')).toMatch(/^ {10}php-version-file: \.php-version$/m);
        expect(job('probe')).toMatch(/^ {8}run: composer install --no-dev --no-interaction --prefer-dist$/m);
    });
});

describe('production.yml — the probes', () => {
    /** Runs the step the way the runner does, the scripts it calls replaced. */
    function probe({ known = true, verdict = 0, flags = ['-e'] } = {}) {
        const root = temporaryDirectory('production-workflow');
        const bin = join(root, 'bin');
        // The step starts `bash scripts/<name>.sh`: the stand-in for bash plays both.
        const bash = `${JOURNAL}
if [[ "$1" == scripts/version-commit.sh ]]; then
  [[ "$STUB_KNOWN" == true ]] || { printf 'Error: no such version\\n' >&2; exit 1; }
  printf 'the-commit-of-%s\\n' "$2"; exit 0
fi
exit "$STUB_VERDICT"
`;
        fillPath(bin, { standins: { bash } });
        writeFileSync(join(root, 'step.sh'), stepScriptOf(WORKFLOW, 'Probe the site'));
        const result = runSandboxed(BASH, [...flags, join(root, 'step.sh')], {
            cwd: root,
            encoding: 'utf8',
            env: {
                PATH: bin,
                STUB_LOG: join(root, 'calls.log'),
                STUB_KNOWN: String(known),
                STUB_VERDICT: String(verdict),
                VERSION: '2026.12.1; id',
                SITE_URL: 'https://example.org',
            },
        });
        return { ...result, calls: callsIn(join(root, 'calls.log')).map(([, ...args]) => args) };
    }

    it('look at the address of the environment, and expect the commit of the version', () => {
        const result = probe();

        expect(result.status).toBe(0);
        expect(result.calls).toEqual([
            // One word, whatever was typed: refusing it is the script's work.
            ['scripts/version-commit.sh', '2026.12.1; id'],
            ['scripts/probe-site.sh', 'production', 'https://example.org', 'the-commit-of-2026.12.1; id'],
        ]);
    });

    it.each([1, 2])('end the job with their verdict: %i', (verdict) => {
        expect(probe({ verdict }).status).toBe(verdict);
    });

    it.each([
        ['the flags of the runner', ['-e']],
        ['none', []],
    ])('look at nothing for a version nobody cut, with %s', (_, flags) => {
        const result = probe({ known: false, flags });

        expect(result.status).toBe(1);
        expect(result.calls).toHaveLength(1);
    });
});
