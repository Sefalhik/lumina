// @vitest-environment node
import { globSync, readFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import * as prettier from 'prettier';
import { expect, it } from 'vitest';
import { inRepository, read } from './support/repository.js';

/**
 * Everything Prettier formats is formatted, whoever wrote it and however it came (LUMN-109): the hook formats what is
 * committed on a developer's machine, and nothing said so of the rest.
 */

/** The patterns of `npm run format`, as the shell hands them over. */
const patterns = [...JSON.parse(read('package.json')).scripts.format.matchAll(/'([^']+)'/g)].map(
    ([, pattern]) => pattern,
);
const files = globSync(patterns, { cwd: inRepository('.') }).sort();

/** @returns {Promise<boolean>} */
const isFormatted = async (path, code) => {
    const options = await prettier.resolveConfig(inRepository(path));
    return prettier.check(code, { ...options, filepath: path });
};

it('covers the styles, the islands, the scripts, the browser tests and the configuration', () => {
    for (const path of [
        'resources/css/scss/_effects.scss',
        'resources/js/components/SaidText.vue',
        'scripts/lock-ages.js',
        'scripts/__tests__/prettier.test.js',
        'tests/e2e/header.spec.js',
        'tests/e2e/helpers/header.js',
        'playwright.config.js',
        'stylelint.config.mjs',
    ]) {
        expect(files).toContain(path);
    }
});

it('leaves no file as it was typed', async () => {
    const typed = [];
    for (const path of files) {
        if (!(await isFormatted(path, readFileSync(inRepository(path), 'utf8')))) typed.push(path);
    }

    expect(typed, 'Run npm run format').toEqual([]);
});

it('tells a file that is not formatted from one that is', async () => {
    expect(await isFormatted('tests/e2e/probe.spec.js', "const a = 'b';\n")).toBe(true);
    expect(await isFormatted('tests/e2e/probe.spec.js', 'const  a = "b"\n')).toBe(false);
});

it('formats each of them on the way to a commit', () => {
    const staged = Object.entries(JSON.parse(read('.lintstagedrc.json')))
        .filter(([, commands]) => commands.includes('prettier --write'))
        .map(([pattern]) => pattern);

    expect(files.filter((path) => !staged.some((pattern) => matchesGlob(path, pattern)))).toEqual([]);
});
