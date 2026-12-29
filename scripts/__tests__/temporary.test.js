// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NESTED_TIMEOUT, runVitestOn } from './support/nested-vitest.js';
import { temporaryDirectory } from './support/temporary.js';

const helper = fileURLToPath(new URL('./support/temporary.js', import.meta.url));

// A suite that leaves its directories behind stays green, and fills /tmp: seen from outside it only.
describe('the directories of a test file', () => {
    it('gives an empty directory of its own to each call, named after the test', () => {
        const [one, two] = [temporaryDirectory('temporary-test'), temporaryDirectory('temporary-test')];

        expect(one).not.toBe(two);
        expect([one, two].map((path) => [dirname(path), readdirSync(path)])).toEqual([
            [tmpdir(), []],
            [tmpdir(), []],
        ]);
        expect(basename(one)).toMatch(/^temporary-test-\w{6}$/);
    });

    it(
        'are removed with what they hold: a test’s when it ends, once its own hooks have run, the file’s at the end',
        () => {
            const journal = join(temporaryDirectory('temporary-journal'), 'journal');
            const run = runVitestOn(
                `
                import { afterEach, beforeAll, it } from 'vitest';
                import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
                import { join } from 'node:path';
                import { temporaryDirectory, temporaryDirectoryOfTheFile } from ${JSON.stringify(helper)};

                const note = (...words) => appendFileSync(process.env.JOURNAL, words.join(' ') + '\\n');
                let template, own;
                beforeAll(() => { template = temporaryDirectoryOfTheFile('temporary-nested'); note(template); });
                afterEach(() => note('hook sees', existsSync(join(own, 'file'))));
                it('one', () => {
                    own = temporaryDirectory('temporary-nested');
                    writeFileSync(join(own, 'file'), '');
                    note(own);
                    expect(own).not.toBe(template);
                });
                it('two', () => {
                    note('left by the first', existsSync(own));
                    note('template', existsSync(template));
                    expect(existsSync(template)).toBe(true);
                });
                `,
                { JOURNAL: journal },
            );

            expect(run.status, run.output).toBe(0);
            const [template, own, ...rest] = readFileSync(journal, 'utf8').trim().split('\n');
            expect(rest).toEqual(['hook sees true', 'left by the first false', 'template true', 'hook sees false']);
            expect([template, own].map(existsSync)).toEqual([false, false]);
        },
        NESTED_TIMEOUT,
    );
});

describe('the suites of the scripts', () => {
    it('make no temporary directory by themselves: each would have its own cleaning to forget', () => {
        const here = dirname(fileURLToPath(import.meta.url));
        const suites = readdirSync(here).filter((name) => name.endsWith('.test.js'));
        const alone = suites.filter((name) => /\bmkdtemp(Sync)?\(/.test(readFileSync(join(here, name), 'utf8')));

        expect(suites).toContain('deploy.test.js');
        expect(alone).toEqual([]);
    });
});
