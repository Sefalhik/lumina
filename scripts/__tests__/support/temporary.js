// The directories a test writes in, removed when it ends (LUMN-248). Some twenty suites each kept their
// own list and their own cleaning: one that forgot it filled /tmp in silence.
//
// Importing this file registers the cleaning, for the test file that imports it. Vitest runs the hooks of
// a file last registered first: those of the test file come before, and still find their directories.
import { afterAll, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const untilTheTestEnds = [];
const untilTheFileEnds = [];

const make = (name, kept) => {
    const directory = mkdtempSync(join(tmpdir(), `${name}-`));
    kept.push(directory);
    return directory;
};

const remove = (kept) => kept.splice(0).forEach((directory) => rmSync(directory, { recursive: true, force: true }));

afterEach(() => remove(untilTheTestEnds));
afterAll(() => remove(untilTheFileEnds));

/**
 * An empty directory of the test's own.
 *
 * @param {string} name  what it starts with, to tell whose it is in /tmp
 * @returns {string}
 */
export const temporaryDirectory = (name) => make(name, untilTheTestEnds);

/**
 * The same, kept until every test of the file has run: a template built once, in `beforeAll`.
 *
 * @param {string} name
 * @returns {string}
 */
export const temporaryDirectoryOfTheFile = (name) => make(name, untilTheFileEnds);
