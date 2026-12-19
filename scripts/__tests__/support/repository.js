// What the tests read of the repository itself: its files, its YAML, its Renovate configuration.
// Three suites listed the workflows each with its own copy of the same lines (LUMN-84); a fourth
// would have missed whatever the copies had learnt to see.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const REPOSITORY = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * @param {string} path  from the root of the repository
 * @returns {string}
 */
export const read = (path) => readFileSync(join(REPOSITORY, path), 'utf8');

/**
 * Every YAML file under a directory, at any depth and with either extension: its path from that
 * directory, and its content.
 *
 * @param {string} directory
 * @param {string} [root]
 * @returns {[string, string][]}
 */
export const yamlUnder = (directory, root = REPOSITORY) =>
    readdirSync(join(root, directory), { recursive: true })
        .filter((path) => /\.ya?ml$/.test(path))
        .sort()
        .map((path) => [path, readFileSync(join(root, directory, path), 'utf8')]);

/** The workflows: [name, content]. */
export const workflows = () => yamlUnder('.github/workflows');

/**
 * renovate.json5 is a JavaScript object literal as far as the tests need it: comments, trailing
 * commas and unquoted keys. Evaluated in an empty context, it reaches nothing of this process.
 *
 * @returns {Record<string, any>}
 */
export const renovateConfig = () => runInNewContext(`(${read('renovate.json5')})`, Object.create(null));
