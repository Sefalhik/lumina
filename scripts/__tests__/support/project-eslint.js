import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import config from '../../../eslint.config.js';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * ESLint with the project's own configuration, imported here rather than left for ESLint to find. It would load the
 * file, and all it imports, outside Vitest: a helper measured by the coverage would then be loaded twice, and its two
 * records mixed — a function every test runs came out as never run (LUMN-255).
 */
export const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: true, baseConfig: config });
