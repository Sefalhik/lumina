// What the tests read of the repository itself: its files, its YAML, its Renovate configuration.
// Three suites listed the workflows each with its own copy of the same lines (LUMN-84); a fourth
// would have missed whatever the copies had learnt to see.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const REPOSITORY = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * The absolute path of a file of the repository.
 *
 * @param {string} [path]  from its root; the root itself without one
 * @returns {string}
 */
export const inRepository = (path = '') => join(REPOSITORY, path);

/**
 * @param {string} path  from the root of the repository
 * @returns {string}
 */
export const read = (path) => readFileSync(inRepository(path), 'utf8');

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
 * The jobs of a workflow and the minutes each is given, null when it says nothing (LUMN-121). A line of
 * `jobs:` it cannot read is refused: a job it passed over would be one nobody holds to a limit.
 *
 * @param {string} workflow
 * @returns {{ job: string, minutes: number | null }[]}
 */
export function jobLimits(workflow) {
    const jobs = [];
    let inside = false;
    for (const line of workflow.split('\n')) {
        if (/^[^\s#]/.test(line)) {
            inside = line === 'jobs:';
        } else if (inside && /^ {1,3}[^\s#]/.test(line)) {
            const job = /^ {2}([\w-]+):$/.exec(line)?.[1];
            if (job === undefined) throw new Error(`Not a job this reader knows: "${line}".`);
            jobs.push({ job, minutes: null });
        } else if (inside && /^ {4}timeout-minutes:/.test(line)) {
            const minutes = /^ {4}timeout-minutes: (\d+)$/.exec(line)?.[1];
            if (minutes === undefined) throw new Error(`Not a number of minutes: "${line}".`);
            jobs.at(-1).minutes = Number(minutes);
        }
    }
    if (jobs.length === 0) throw new Error('No job in this workflow.');
    return jobs;
}

/**
 * The text of one job of a workflow, from its name to the next one's, comments aside: a comment above a job is
 * about the job below it. A job that is not there is refused: an empty text holds nothing wrong.
 *
 * @param {string} workflow
 * @param {string} name
 * @returns {string}
 */
export function jobOf(workflow, name) {
    const lines = workflow.split('\n').filter((line) => !/^\s*#/.test(line));
    const start = lines.indexOf(`  ${name}:`, lines.indexOf('jobs:'));
    if (start === -1) throw new Error(`No job "${name}" in this workflow.`);
    const next = lines.findIndex((line, index) => index > start && /^ {0,2}\S/.test(line));
    return `${lines.slice(start, next === -1 ? undefined : next).join('\n')}\n`;
}

/**
 * The script of a step, as the runner would receive it: the block under its `run: |`, unindented.
 *
 * @param {string} workflow
 * @param {string} name  a step there is one of
 * @returns {string}
 */
export function stepScriptOf(workflow, name) {
    const lines = workflow.split('\n');
    const named = lines.flatMap((line, index) => (line === `      - name: ${name}` ? [index] : []));
    if (named.length !== 1) throw new Error(`${named.length} steps "${name}" in this workflow, not one.`);
    const start = lines.findIndex((line, index) => index > named[0] && /^\s*(run: \||- .*)$/.test(line));
    if (!/run: \|$/.test(lines[start] ?? '')) throw new Error(`The step "${name}" has no \`run: |\`.`);
    const indent = /^\s*/.exec(lines[start])[0].length + 2;
    const end = lines.findIndex(
        (line, index) => index > start && line.trim() !== '' && /^\s*/.exec(line)[0].length < indent,
    );
    return lines
        .slice(start + 1, end === -1 ? undefined : end)
        .map((line) => line.slice(indent))
        .join('\n');
}

/**
 * The events that start a workflow: what `on:` declares, at its first level.
 *
 * @param {string} workflow
 * @returns {string[]}
 */
export function eventsOf(workflow) {
    const block = /^on:\n((?:(?: {2}.*)?\n)+)/m.exec(workflow);
    if (block === null) throw new Error('No event starts this workflow.');
    return [...block[1].matchAll(/^ {2}(\w+):$/gm)].map(([, event]) => event);
}

/**
 * renovate.json5 is a JavaScript object literal as far as the tests need it: comments, trailing
 * commas and unquoted keys. Evaluated in an empty context, it reaches nothing of this process.
 *
 * @returns {Record<string, any>}
 */
export const renovateConfig = () => runInNewContext(`(${read('renovate.json5')})`, Object.create(null));
