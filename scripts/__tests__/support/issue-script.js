// Shared by the tests of the scripts that move the issues of a release: the real script, the real
// jira-transition.sh and the real git, in a clone made for each test. Only JIRA is played, by a stand-in for curl.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { callsIn, fillPath, locate, runSandboxed } from './sandbox.js';
import { git as gitIn } from './site.js';
import { temporaryDirectory } from './temporary.js';

/**
 * @param {string} script  its absolute path
 * @param {{name: string, curl: string, real?: string[], standins?: Record<string, string>}} world
 *        what the script is given besides what every one of them needs
 */
export function issueScript(script, { name, curl, real = [], standins = {} }) {
    const root = temporaryDirectory(name);
    const [bin, home, clone, tmp] = ['bin', 'home', 'clone', 'tmp'].map((directory) => join(root, directory));
    [home, clone, tmp].forEach((directory) => mkdirSync(directory));
    fillPath(bin, {
        real: ['bash', 'sh', 'git', 'jq', 'mktemp', 'rm', 'tee', ...real],
        standins: { curl, ...standins },
    });
    const git = (...args) => gitIn(clone, ...args);
    git('init', '--quiet', '--initial-branch=main');

    const log = join(root, 'calls.log');
    const summary = join(root, 'summary.md');
    return {
        root,
        git,
        /** @returns {string} the full SHA of an empty commit that carries this title */
        commit(title, body) {
            git('commit', '--quiet', '--allow-empty', '-m', title, ...(body ? ['-m', body] : []));
            return git('rev-parse', 'HEAD');
        },
        /** From now on, the script's git fails at one command, as it does on a damaged repository. */
        breakGit(command) {
            rmSync(join(bin, 'git'));
            const broken = `#!${locate('bash')}\n[[ "$1" == ${command} ]] && exit 128\nexec ${locate('git')} "$@"\n`;
            writeFileSync(join(bin, 'git'), broken, { mode: 0o755 });
        },
        run(args, env = {}) {
            [log, summary].forEach((path) => rmSync(path, { force: true }));
            const result = runSandboxed(join(bin, 'bash'), [script, ...args], {
                cwd: clone,
                encoding: 'utf8',
                env: {
                    PATH: bin,
                    // Nothing of the developer's own git.
                    HOME: home,
                    GIT_CONFIG_NOSYSTEM: '1',
                    TMPDIR: tmp,
                    STUB_LOG: log,
                    GITHUB_STEP_SUMMARY: summary,
                    JIRA_EMAIL: 'pipeline@example.org',
                    JIRA_API_TOKEN: 'token-123',
                    ...env,
                },
            });
            const requests = callsIn(log)
                .filter(([tool]) => tool === 'curl')
                .map((call) => ({
                    method: call[call.indexOf('-X') + 1],
                    path: call.at(-1).split('/rest/api/3')[1],
                    data: call.includes('--data') ? JSON.parse(call[call.indexOf('--data') + 1]) : null,
                }));
            return {
                ...result,
                requests,
                /** The temporary files the script has not removed. */
                leftovers: readdirSync(tmp),
                /** The issues a transition was asked for, in order. */
                moved: requests
                    .filter(({ method, path }) => method === 'POST' && path.endsWith('/transitions'))
                    .map(({ path }) => path.split('/')[2]),
                summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
                errors: result.stdout.split('\n').filter((line) => line.startsWith('::error')),
            };
        },
    };
}
