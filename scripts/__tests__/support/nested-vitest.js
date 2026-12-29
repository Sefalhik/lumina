// Runs Vitest on a test file made for the occasion, under this project's own configuration: what a suite
// does as a whole — fail on an empty test, clean up behind itself — is only seen from outside it.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inRepository } from './repository.js';
import { temporaryDirectory } from './temporary.js';

/** How long a test that nests one may take: Vitest starts twice. */
export const NESTED_TIMEOUT = 60_000;

/**
 * @param {string} source  the test file
 * @param {NodeJS.ProcessEnv} [env]  added to the environment of the run
 * @returns {{ status: number, output: string }}
 */
export function runVitestOn(source, env = {}) {
    const directory = temporaryDirectory('nested-vitest');
    const config = join(directory, 'vitest.config.mjs');
    writeFileSync(join(directory, 'alone.test.js'), source);
    // The project's own configuration, pointed at this one file.
    writeFileSync(
        config,
        `import config from ${JSON.stringify(inRepository('vitest.config.js'))};\n` +
            `export default { ...config, test: { ...config.test, include: ['alone.test.js'], coverage: { enabled: false } } };\n`,
    );
    const { status, stdout, stderr } = spawnSync('npx', ['vitest', 'run', '--config', config, '--root', directory], {
        cwd: inRepository(),
        env: { ...process.env, ...env },
    });
    return { status, output: `${stdout}${stderr}` };
}
