// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { actionPins } from '../pinned-actions.js';
import { eventsOf, jobLimits, jobOf } from './support/repository.js';
import { JOURNAL, callsIn, fillPath, locate, runSandboxed } from './support/sandbox.js';

// .github/workflows/deploy.yml holds the one credential that reaches a server. Two kinds of test:
// what the file declares, read as text; and what its step does, by running the very script the
// file contains against a stand-in for ssh. See LUMN-50, and LUMN-53 for what follows a deployment.
const inRepository = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const WORKFLOWS = '.github/workflows';
const WORKFLOW = readFileSync(inRepository(`${WORKFLOWS}/deploy.yml`), 'utf8');

const job = (name) => jobOf(WORKFLOW, name);

// The script of a step, as the runner would receive it: the block under its `run: |`, unindented.
function stepScript(step = 'Ask the server') {
    const lines = WORKFLOW.split('\n');
    const named = lines.flatMap((line, index) => (line === `      - name: ${step}` ? [index] : []));
    expect(named, `deploy.yml is expected to hold one step "${step}"`).toHaveLength(1);
    const start = lines.findIndex((line, index) => index > named[0] && /^\s*(run: \||- .*)$/.test(line));
    expect(lines[start], `"${step}" no longer has a \`run: |\``).toMatch(/run: \|$/);

    const indent = lines[start].match(/^\s*/)[0].length + 2;
    const body = [];
    for (const line of lines.slice(start + 1)) {
        if (line.trim() !== '' && line.match(/^\s*/)[0].length < indent) {
            break;
        }
        body.push(line.slice(indent));
    }
    return body.join('\n');
}

const KEY = '-----BEGIN OPENSSH PRIVATE KEY-----\nNOT-A-REAL-KEY\n-----END OPENSSH PRIVATE KEY-----';
const KNOWN_HOSTS = 'ssh-example.alwaysdata.net ssh-ed25519 AAAANOTAREALHOSTKEY';
const SHA = '0123456789abcdef0123456789abcdef01234567';

// Records how it was called, and what the two files it was pointed at held at that moment: they
// are gone by the time the step has ended, which is the point.
const SSH = `${JOURNAL}
while (( $# )); do
  case "$1" in
    -i) printf '%s' "$(< "$2")" > "$STUB_DIR/key-seen"; stat -c '%a' "$2" > "$STUB_DIR/key-mode"; shift ;;
    -o) [[ "$2" == UserKnownHostsFile=* ]] && printf '%s' "$(< "\${2#*=}")" > "$STUB_DIR/known-hosts-seen"; shift ;;
  esac
  shift
done
printf 'PHP 8.5.99\\n'
exit "$STUB_SSH_EXIT"
`;

// The real rm, which says it was called: a step that refuses must refuse before it has written
// anything, and a file written then removed leaves the same empty directory as no file at all.
const RM = `${JOURNAL}
exec ${locate('rm')} "$@"
`;

const sandboxes = [];

afterEach(() => {
    sandboxes.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

/**
 * Runs the step the way the runner does, with `ssh` replaced.
 *
 * @param {Record<string, string>} [overrides]  what the workflow's `env:` would hold
 * @param {{sshExit?: number, flags?: string[]}} [options]
 */
function runStep(overrides = {}, { sshExit = 0, flags = ['-e'] } = {}) {
    const root = mkdtempSync(join(tmpdir(), 'deploy-workflow-'));
    sandboxes.push(root);
    const box = { bin: join(root, 'bin'), runnerTemp: join(root, 'runner-temp'), log: join(root, 'calls.log') };
    mkdirSync(box.runnerTemp);
    fillPath(box.bin, { real: ['bash', 'stat'], standins: { ssh: SSH, rm: RM } });
    writeFileSync(join(root, 'step.sh'), stepScript());

    // What the runner does with a step that names no shell: `bash -e {0}`.
    const result = runSandboxed(join(box.bin, 'bash'), [...flags, join(root, 'step.sh')], {
        cwd: root,
        encoding: 'utf8',
        env: {
            PATH: box.bin,
            RUNNER_TEMP: box.runnerTemp,
            GITHUB_STEP_SUMMARY: join(root, 'summary.md'),
            STUB_LOG: box.log,
            STUB_DIR: root,
            STUB_SSH_EXIT: String(sshExit),
            REQUEST: 'deploy',
            RELEASE_SHA: SHA,
            DEPLOY_SSH_KEY: KEY,
            DEPLOY_SSH_KNOWN_HOSTS: KNOWN_HOSTS,
            DEPLOY_SSH_HOST: 'ssh-example.alwaysdata.net',
            DEPLOY_SSH_USER: 'example',
            ...overrides,
        },
    });
    const read = (name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : null);

    return {
        status: result.status,
        output: result.stdout + result.stderr,
        summary: read('summary.md'),
        connections: callsIn(box.log)
            .filter(([tool]) => tool === 'ssh')
            .map(([, ...args]) => args),
        removals: callsIn(box.log).filter(([tool]) => tool === 'rm'),
        keySeen: read('key-seen'),
        keyMode: read('key-mode')?.trim() ?? null,
        knownHostsSeen: read('known-hosts-seen'),
        leftOnRunner: readdirSync(box.runnerTemp),
    };
}

// Nothing was sent, and nothing was written: the key never left the environment variable.
function expectNothingSent(result) {
    expect(result.status).toBe(1);
    expect(result.connections).toEqual([]);
    expect(result.leftOnRunner).toEqual([]);
    // Refused before the cleanup was even armed: no file had been written for it to remove.
    expect(result.removals).toEqual([]);
    expect(result.output).not.toContain('NOT-A-REAL-KEY');
}

// Every key of the file with its indentation, the scripts aside.
const outline = () => {
    let script = null;
    return WORKFLOW.split('\n').flatMap((line) => {
        const indent = line.match(/^\s*/)[0].length;
        if (script !== null && (line.trim() === '' || indent > script)) return [];
        script = /^\s*run: \|$/.test(line) ? indent : null;
        const key = line.match(/^(\s*(?:- )?[\w-]+):/);
        return key ? [key[1]] : [];
    });
};

// What GitHub runs from that directory: the YAML files, and nothing else. A copy left beside one
// of them — the mutation pass keeps one while it works — is not a workflow.
const workflows = () => readdirSync(inRepository(WORKFLOWS)).filter((file) => /\.ya?ml$/.test(file));

describe('deploy.yml — what it declares', () => {
    it('has exactly the shape the tests below were written for', () => {
        // They read the file as text, by its indentation. A line that moves or disappears —
        // `env:`, `steps:`, `jobs:` — can leave each of them green in front of a file GitHub would
        // refuse, or run differently. This one cannot stay green.
        const nested = (indent, ...keys) => keys.map((key) => `${' '.repeat(indent)}${key}`);

        expect(outline()).toEqual([
            'name',
            'on',
            '  workflow_dispatch',
            '    inputs',
            '      request',
            ...nested(8, 'description', 'type', 'options', 'default'),
            'permissions',
            'concurrency',
            ...nested(2, 'group', 'cancel-in-progress'),
            'jobs',
            '  preprod',
            ...nested(4, 'name', 'runs-on', 'environment', 'timeout-minutes', 'env'),
            '      REQUEST',
            '    steps',
            '      - name',
            '        env',
            ...nested(
                10,
                'RELEASE_SHA',
                'DEPLOY_SSH_KEY',
                'DEPLOY_SSH_KNOWN_HOSTS',
                'DEPLOY_SSH_HOST',
                'DEPLOY_SSH_USER',
            ),
            '        run',
            '  probe',
            ...nested(4, 'name', 'runs-on', 'needs', 'if', 'environment'),
            ...nested(6, 'name', 'deployment'),
            '    timeout-minutes',
            '    permissions',
            '      contents',
            '    steps',
            '      - uses',
            '        with',
            '          persist-credentials',
            '      - name',
            ...nested(8, 'uses', 'with'),
            ...nested(10, 'php-version-file', 'coverage'),
            '      - name',
            '        run',
            '      - name',
            '        env',
            ...nested(10, 'RELEASE_SHA', 'SMOKE_BASIC_USER', 'SMOKE_BASIC_PASSWORD'),
            '        run',
            '  undo',
            ...nested(4, 'name', 'runs-on', 'needs', 'if', 'environment', 'timeout-minutes', 'env'),
            '      REQUEST',
            '    steps',
            '  issues',
            ...nested(4, 'name', 'runs-on', 'needs', 'if', 'timeout-minutes', 'permissions'),
            '      contents',
            '    steps',
            '      - uses',
            '        with',
            '          fetch-depth',
            '      - name',
            '        env',
            ...nested(10, 'RELEASE_SHA', 'JIRA_EMAIL', 'JIRA_API_TOKEN'),
            '        run',
        ]);
    });

    it('runs on a machine GitHub provides, in the shell GitHub chooses', () => {
        // A self-hosted runner would hold the key on a machine this project does not control, and
        // a `shell:` line can be `bash -x`, which prints every command — the key with them.
        const machines = WORKFLOW.match(/^\s*runs-on:.*$/gm);
        expect(machines).toEqual(Array(4).fill('    runs-on: ubuntu-latest'));
        expect(WORKFLOW).not.toMatch(/^\s*shell:/m);
    });

    it('proposes the request that changes nothing unless told otherwise', () => {
        expect(WORKFLOW).toMatch(/^ {8}default: php-version$/m);
    });

    it('starts by hand, and from nothing a stranger can cause', () => {
        // The repository is public. pull_request_target and workflow_run are how a pull request
        // from a fork reaches secrets; a push or a schedule would deploy without anyone asking.
        expect(eventsOf(WORKFLOW)).toEqual(['workflow_dispatch']);
    });

    it('offers three requests, as a closed list', () => {
        const options = WORKFLOW.match(
            /^ {6}request:\n(?: {8}.*\n)*? {8}type: choice\n {8}options:\n((?: {10}- .+\n)+)/m,
        );

        expect(options, 'the `request` input is no longer a choice').not.toBeNull();
        expect([...options[1].matchAll(/- (.+)/g)].map((match) => match[1])).toEqual([
            'php-version',
            'deploy',
            'rollback',
        ]);
        expect(WORKFLOW.match(/^ {6}\w+:$/gm)).toEqual(['      request:']);
    });

    it.each(['preprod', 'undo'])('uses no action next to the key, in the job %s', (name) => {
        // Not even a pinned one: whatever runs in a job can reach every secret of its environment.
        expect(job(name)).toMatch(/^ {4}environment: preprod$/m);
        expect(job(name)).not.toMatch(/uses:/);
    });

    it('keeps the key, and the environment that holds it, out of the jobs that run actions', () => {
        ['probe', 'issues'].forEach((name) => {
            expect(job(name), name).toMatch(/uses:/);
            expect(job(name), name).not.toContain('DEPLOY_SSH');
            expect(job(name), name).not.toMatch(/environment: preprod$|name: preprod$/m);
        });
        // The probes have an environment of their own, which is no deployment; the issues have none.
        expect(job('probe')).toMatch(/^ {4}environment:\n {6}name: preprod-probes\n {6}deployment: false$/m);
        expect(job('issues')).not.toMatch(/environment:/);
    });

    it('uses the very actions CI does', () => {
        // renovate.json5 merges the updates of actions without approval, because a pull request runs every
        // one of them first. No pull request runs this workflow.
        const exercised = actionPins(readFileSync(inRepository(`${WORKFLOWS}/ci.yml`), 'utf8'));
        const used = actionPins(WORKFLOW);

        expect(used).toHaveLength(3);
        used.forEach((pin) => expect(exercised).toContainEqual(pin));
    });

    it('gives each job the permission it needs, and no more', () => {
        // Reading the code for the probes; writing one reference for the issues; nothing for the key.
        expect(WORKFLOW).toMatch(/^permissions: \{\}$/m);
        expect(WORKFLOW.match(/^\s*permissions:/gm)).toHaveLength(3);
        expect(job('probe')).toMatch(/^ {4}permissions:\n {6}contents: read$/m);
        expect(job('issues')).toMatch(/^ {4}permissions:\n {6}contents: write$/m);
    });

    it('is bounded in time, and never runs twice at once or gets cancelled halfway', () => {
        expect(jobLimits(WORKFLOW).map(({ minutes }) => minutes)).toEqual([15, 10, 5, 10]);
        expect(WORKFLOW).toMatch(/^concurrency:\n {2}group: deploy-preprod\n {2}cancel-in-progress: false$/m);
    });

    it('lets nothing through that failed', () => {
        expect(WORKFLOW).not.toMatch(/continue-on-error/);
        expect(WORKFLOW).not.toMatch(/\|\|\s*true/);
    });

    it('hands every value to the script through the environment, never as text', () => {
        // `${{ … }}` is substituted before the shell starts: inside a script, a value becomes code.
        const expressions = WORKFLOW.split('\n').filter((line) => line.includes('${{'));

        ['Ask the server', 'Probe the site'].forEach((step) => expect(stepScript(step)).not.toContain('${{'));
        expect(expressions.map((line) => line.trim())).toEqual([
            'REQUEST: ${{ inputs.request }}',
            'RELEASE_SHA: ${{ github.sha }}',
            'DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}',
            'DEPLOY_SSH_KNOWN_HOSTS: ${{ vars.DEPLOY_SSH_KNOWN_HOSTS }}',
            'DEPLOY_SSH_HOST: ${{ vars.DEPLOY_SSH_HOST }}',
            'DEPLOY_SSH_USER: ${{ vars.DEPLOY_SSH_USER }}',
            'RELEASE_SHA: ${{ github.sha }}',
            'SMOKE_BASIC_USER: ${{ secrets.SMOKE_BASIC_USER }}',
            'SMOKE_BASIC_PASSWORD: ${{ secrets.SMOKE_BASIC_PASSWORD }}',
            'RELEASE_SHA: ${{ github.sha }}',
            'JIRA_EMAIL: ${{ secrets.JIRA_PIPELINE_EMAIL }}',
            'JIRA_API_TOKEN: ${{ secrets.JIRA_PIPELINE_TOKEN }}',
        ]);
    });

    it('never asks the network who the server is, and never traces its commands', () => {
        const script = stepScript();

        expect(script).not.toMatch(/ssh-keyscan/);
        expect(script).not.toMatch(/StrictHostKeyChecking=(?!yes\b)/);
        expect(script).not.toMatch(/set -[a-z]*x|xtrace/);
    });

    it('is the only workflow that names the deployment environment or its key', () => {
        const others = workflows().filter((file) => file !== 'deploy.yml');

        expect(others).not.toHaveLength(0);
        others.forEach((file) => {
            const workflow = readFileSync(inRepository(`${WORKFLOWS}/${file}`), 'utf8');
            expect(workflow, file).not.toMatch(/^\s*environment:/m);
            expect(workflow, file).not.toContain('DEPLOY_SSH');
        });
    });

    it('lives in a repository where no workflow runs on pull_request_target', () => {
        workflows().forEach((file) => {
            expect(readFileSync(inRepository(`${WORKFLOWS}/${file}`), 'utf8'), file).not.toContain(
                'pull_request_target',
            );
        });
    });
});

describe('deploy.yml — what follows a deployment', () => {
    // The condition of a job, and the jobs it waits for.
    const condition = (name) => job(name).match(/^ {4}if: (.*)$/m)?.[1];
    const needs = (name) => job(name).match(/^ {4}needs: \[(.*)\]$/m)?.[1];

    // What GitHub would answer. Without a status function, a condition only counts once every job it waits for
    // has succeeded: https://docs.github.com/en/actions/reference/workflows-and-actions/expressions
    const starts = (name, request, results) => {
        const expression = condition(name);
        if (
            !expression.includes('always()') &&
            needs(name)
                .split(', ')
                .some((job) => results[job] !== 'success')
        ) {
            return false;
        }
        const value = expression
            .replaceAll('always()', 'true')
            .replaceAll('inputs.request', JSON.stringify(request))
            .replace(/needs\.(\w+)\.result/g, (_, name) => JSON.stringify(results[name]));
        expect(value).toMatch(/^(?:true|'\w+'|"[\w-]+"| (?:&&|==|!=) )+$/);
        return new Function(`return ${value};`)();
    };

    it('starts the server first, waiting for nothing', () => {
        expect(condition('preprod')).toBeUndefined();
        expect(needs('preprod')).toBeUndefined();
    });

    it.each([
        ['a deployment', 'deploy', 'success', true],
        ['a deployment that failed: nothing was put in service', 'deploy', 'failure', false],
        ['a deployment that was stopped', 'deploy', 'cancelled', false],
        ['a rollback asked by hand', 'rollback', 'success', false],
        ['the PHP version', 'php-version', 'success', false],
    ])('probes the site after a deployment, and nothing else: %s', (_, request, preprod, expected) => {
        expect(starts('probe', request, { preprod })).toBe(expected);
    });

    it.each([
        ['the probes are green', 'deploy', 'success', 'success', false],
        ['the probes are red', 'deploy', 'success', 'failure', true],
        ['the probes were stopped', 'deploy', 'success', 'cancelled', true],
        ['the probes never ran', 'deploy', 'success', 'skipped', true],
        ['the deployment itself failed', 'deploy', 'failure', 'skipped', false],
        ['a rollback was asked by hand', 'rollback', 'success', 'skipped', false],
        ['the PHP version was asked', 'php-version', 'success', 'skipped', false],
    ])('undoes what was not seen to work, and only that: %s', (_, request, preprod, probe, expected) => {
        expect(starts('undo', request, { preprod, probe })).toBe(expected);
    });

    it.each([
        ['the probes are green', 'deploy', 'success', true],
        ['the probes are red', 'deploy', 'failure', false],
        ['the probes were stopped', 'deploy', 'cancelled', false],
        ['nothing was deployed', 'php-version', 'skipped', false],
    ])('moves the issues once the probes are green, and only then: %s', (_, request, probe, expected) => {
        expect(starts('issues', request, { probe })).toBe(expected);
    });

    it('undoes with the very step that deploys', () => {
        expect(job('preprod')).toMatch(/^ {4}steps: &ask-the-server$/m);
        expect(job('undo')).toMatch(/^ {4}env:\n {6}REQUEST: rollback\n {4}steps: \*ask-the-server$/m);
    });

    it('leaves the time to undo before the server refuses to', () => {
        const window = Number(
            /^UNDO_WINDOW=(\d+)$/m.exec(readFileSync(inRepository('scripts/deploy-gate.sh'), 'utf8'))[1],
        );
        const minutes = Object.fromEntries(jobLimits(WORKFLOW).map(({ job, minutes }) => [job, minutes]));

        // The rest is what GitHub may take to find a machine, twice.
        expect((minutes.probe + minutes.undo) * 60).toBeLessThanOrEqual(window / 2);
    });

    it('hands the whole history, and the commit deployed, to the script that moves the issues', () => {
        expect(job('issues')).toMatch(/^ {10}fetch-depth: 0$/m);
        expect(job('issues')).toMatch(/^ {8}run: bash scripts\/deployed-issues\.sh "\$RELEASE_SHA"$/m);
    });

    it('installs what the probes need, without the tools of development', () => {
        expect(job('probe')).toMatch(/^ {8}run: composer install --no-dev --no-interaction --prefer-dist$/m);
    });
});

describe('deploy.yml — the probes', () => {
    /** Runs the step the way the runner does, with `php` replaced. */
    function probe(exit) {
        const root = mkdtempSync(join(tmpdir(), 'deploy-probe-'));
        sandboxes.push(root);
        const bin = join(root, 'bin');
        const php = `${JOURNAL}\nprintf 'Smoke test\\n  %s The site answers\\n' "$STUB_EXIT"\nexit "$STUB_EXIT"\n`;
        fillPath(bin, { real: ['bash', 'cat', 'tee'], standins: { php } });
        writeFileSync(join(root, 'step.sh'), stepScript('Probe the site'));
        const result = runSandboxed(join(bin, 'bash'), ['-e', join(root, 'step.sh')], {
            cwd: root,
            encoding: 'utf8',
            env: {
                PATH: bin,
                RUNNER_TEMP: root,
                GITHUB_STEP_SUMMARY: join(root, 'summary.md'),
                STUB_LOG: join(root, 'calls.log'),
                STUB_EXIT: String(exit),
                RELEASE_SHA: SHA,
            },
        });
        return {
            ...result,
            summary: readFileSync(join(root, 'summary.md'), 'utf8'),
            calls: callsIn(join(root, 'calls.log')),
        };
    }

    it('look at preprod, and expect the commit just deployed', () => {
        expect(probe(0).calls).toEqual([
            ['php', 'artisan', 'deploy:smoke', '--url=https://preprod.cardascia-it.org', `--expect-release=${SHA}`],
        ]);
    });

    it.each([0, 1, 2])(
        'end the job with their own verdict, and leave the report on the page of the run: %i',
        (exit) => {
            const result = probe(exit);

            expect(result.status).toBe(exit);
            expect(result.stdout).toBe(`Smoke test\n  ${exit} The site answers\n`);
            expect(result.summary).toBe(
                ['### Probes — preprod', '', '```text', 'Smoke test', `  ${exit} The site answers`, '```', ''].join(
                    '\n',
                ),
            );
        },
    );
});

describe('deploy.yml — what its step does', () => {
    it('asks the server to deploy the commit the workflow runs from', () => {
        const result = runStep({ REQUEST: 'deploy' });

        expect(result.status).toBe(0);
        expect(result.connections).toHaveLength(1);
        expect(result.connections[0].slice(-2)).toEqual(['example@ssh-example.alwaysdata.net', `deploy ${SHA}`]);
    });

    it('asks the server to undo the deployment of the commit the workflow runs from, and names no release', () => {
        // Which release to go back to is the server's to know: the pipeline only says which
        // deployment it takes back, and the gate refuses it once it is half an hour old.
        const result = runStep({ REQUEST: 'rollback' });

        expect(result.status).toBe(0);
        expect(result.connections).toHaveLength(1);
        expect(result.connections[0].slice(-2)).toEqual(['example@ssh-example.alwaysdata.net', `rollback ${SHA}`]);
    });

    it('asks for the PHP version, and relays the answer', () => {
        const result = runStep({ REQUEST: 'php-version' });

        expect(result.status).toBe(0);
        expect(result.connections[0].at(-1)).toBe('php-version');
        expect(result.output).toContain('PHP 8.5.99');
    });

    it('says on the page of the run what was asked, of which commit, and that it was done', () => {
        const result = runStep({ REQUEST: 'deploy' });

        // The whole of it: a table GitHub renders needs its empty line and its two header rows.
        expect(result.summary).toBe(
            [
                '### Deploy — preprod',
                '',
                '| | |',
                '|---|---|',
                '| Request | `deploy` |',
                `| Commit | \`${SHA}\` |`,
                '| Outcome | done (exit status 0) |',
                '',
            ].join('\n'),
        );
        expect(result.output).not.toContain('::error');
    });

    it.each([
        ['the server refused, or the deployment failed there', 1, 'refused by the server, or failed there'],
        ['a script on the server stopped on a signal', 143, 'refused by the server, or failed there'],
        ['another deployment was running', 75, 'refused: another deployment was running on the server'],
        ['the server could not be reached', 255, 'not asked: the connection to the server failed'],
    ])('fails with the status of the server and says which kind of failure when %s', (_, sshExit, outcome) => {
        const result = runStep({ REQUEST: 'deploy' }, { sshExit });

        expect(result.status).toBe(sshExit);
        expect(result.summary).toContain(`| Outcome | ${outcome} (exit status ${sshExit}) |`);
        expect(result.output).toContain(
            `::error title=Deploy — preprod::"deploy" was ${outcome} (exit status ${sshExit}).`,
        );
        expect(result.output).toContain('shared/storage/logs/');
        // Reported, and the key is gone all the same.
        expect(result.leftOnRunner).toEqual([]);
    });

    it('writes nothing on the page of the run when nothing was asked of the server', () => {
        // A request the workflow does not know, a setting that is missing: the annotation is the
        // one of that refusal, and no outcome is claimed for a request that was never made.
        expect(runStep({ REQUEST: 'shell' }).summary).toBeNull();
        expect(runStep({ DEPLOY_SSH_KEY: '' }).summary).toBeNull();
    });

    it('connects with the pinned host key and nothing else to go by', () => {
        const [options] = runStep().connections;
        const setting = (name) =>
            options.filter((option, index) => options[index - 1] === '-o' && option.startsWith(`${name}=`));

        expect(setting('StrictHostKeyChecking')).toEqual(['StrictHostKeyChecking=yes']);
        expect(setting('GlobalKnownHostsFile')).toEqual(['GlobalKnownHostsFile=/dev/null']);
        expect(setting('UserKnownHostsFile')).toHaveLength(1);
        expect(setting('BatchMode')).toEqual(['BatchMode=yes']);
        expect(setting('IdentitiesOnly')).toEqual(['IdentitiesOnly=yes']);
        expect(setting('ForwardAgent')).toEqual(['ForwardAgent=no']);
        expect(setting('ConnectTimeout')).toEqual(['ConnectTimeout=20']);
        // The runner's own ssh configuration is not read either.
        expect(options.slice(0, 2)).toEqual(['-F', '/dev/null']);
    });

    it('gives ssh the key and the host key as they were stored', () => {
        const result = runStep();

        expect(result.keySeen).toBe(KEY);
        expect(result.knownHostsSeen).toBe(KNOWN_HOSTS);
    });

    it('keeps the key readable by its owner alone while it exists', () => {
        expect(runStep().keyMode).toBe('600');
    });

    it('leaves neither the key nor the host key on the runner, and never prints the key', () => {
        const result = runStep();

        expect(result.leftOnRunner).toEqual([]);
        expect(result.output).not.toContain('NOT-A-REAL-KEY');
    });

    it('fails when the server refuses, and still removes the key', () => {
        const result = runStep({}, { sshExit: 255 });

        expect(result.status).toBe(255);
        expect(result.connections).toHaveLength(1);
        expect(result.leftOnRunner).toEqual([]);
    });

    it('connects to nothing when the key cannot be written', () => {
        // Going on after a failed write would start ssh with whatever it finds by itself.
        const result = runStep({ RUNNER_TEMP: '/nonexistent/runner-temp' });

        expect(result.status).not.toBe(0);
        expect(result.connections).toEqual([]);
        expect(result.output).not.toContain('NOT-A-REAL-KEY');
    });

    it('stops on a failure by itself, without counting on the flags the runner starts it with', () => {
        // `bash -e` is the runner's default today, and a default is a setting somebody else owns.
        const result = runStep({ RUNNER_TEMP: '/nonexistent/runner-temp' }, { flags: [] });

        expect(result.status).not.toBe(0);
        expect(result.connections).toEqual([]);
    });

    it.each([
        '',
        'shell',
        'DEPLOY',
        'deploy ',
        'deploy main',
        'deploy; id',
        'ROLLBACK',
        'rollback ',
        'rollback main',
        'php-version; id',
        '$(id)',
        'php-version\ndeploy',
    ])('sends nothing for the request %j', (request) => {
        const result = runStep({ REQUEST: request });

        expectNothingSent(result);
        expect(result.output).toContain('::error::Unknown request');
    });

    it.each(['DEPLOY_SSH_KEY', 'DEPLOY_SSH_KNOWN_HOSTS', 'DEPLOY_SSH_HOST', 'DEPLOY_SSH_USER'])(
        'sends nothing when %s is empty, and names it',
        (setting) => {
            // An environment that is not configured yields empty strings, not an error: ssh would
            // then be started with no host key to check, or no host at all.
            const result = runStep({ [setting]: '' });

            expectNothingSent(result);
            expect(result.output).toContain(`::error::${setting} is empty`);
        },
    );
});
