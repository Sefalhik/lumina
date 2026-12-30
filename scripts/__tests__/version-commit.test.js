// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { issueScript } from './support/issue-script.js';
import { inRepository } from './support/repository.js';

/** A repository whose first commit is a version, set with an annotated tag, and whose second is not. */
function cut(version = '2026.12.1') {
    const site = issueScript(inRepository('scripts/version-commit.sh'), { name: 'version-commit', curl: '' });
    const commit = site.commit('Cut');
    site.git('tag', '-a', version, '-m', version);
    return { ...site, first: commit, later: site.commit('Later') };
}

describe('version-commit.sh', () => {
    it.each(['2026.12.1', '2027.01.0', '2026.10.9', '2026.12.10', '2030.09.123'])(
        'gives the commit the tag was set on, not the tag itself nor the head: %s',
        (version) => {
            const site = cut(version);

            const result = site.run([version]);

            expect(result).toMatchObject({ status: 0, stdout: `${site.first}\n`, stderr: '' });
        },
    );

    it('refuses a version that was never cut, and prints no commit', () => {
        const result = cut().run(['2026.12.2']);

        expect(result).toMatchObject({ status: 1, stdout: '' });
        expect(result.stderr).toBe('Error: no version 2026.12.2 was ever cut: this repository has no such tag.\n');
    });

    it('never takes a branch for a version, even one that bears its name', () => {
        const site = cut();
        site.git('branch', '2026.12.2');

        expect(site.run(['2026.12.2'])).toMatchObject({ status: 1, stdout: '' });
    });

    it('says it on the page of the run when GitHub runs it, on one line whatever was typed', () => {
        const refused = (version) => cut().run([version], { GITHUB_ACTIONS: 'true' }).stderr;

        expect(refused('2026.12.2')).toContain('::error title=Version::no version 2026.12.2 was ever cut');
        expect(refused('a\n::warning::b')).toContain("::error title=Version::'a ::warning::b' is not a version");
        expect(refused('a\n::warning::b')).not.toMatch(/^::warning/m);
    });

    it.each([
        ['nothing', []],
        ['an empty version', ['']],
        ['two versions', ['2026.12.1', '2026.12.1']],
        ['a branch', ['main']],
        ['the head', ['HEAD']],
        ['a tag by its full name', ['refs/tags/2026.12.1']],
        ['an ancestor', ['2026.12.1~1']],
        ['a v', ['v2026.12.1']],
        ['a month that does not exist', ['2026.13.0']],
        ['the month zero', ['2026.00.0']],
        ['a month of one digit', ['2026.1.0']],
        ['a number with a leading zero', ['2026.12.01']],
        ['no number', ['2026.12.']],
        ['a year of two digits', ['26.12.1']],
        ['dashes', ['2026-12-1']],
        ['a space after it', ['2026.12.1 ']],
        ['a second line', ['2026.12.1\nmain']],
        ['an option', ['--all']],
        ['digits of another script', ['２０２６.12.1']],
    ])('refuses %s', (_, args) => {
        const result = cut().run(args);

        expect(result).toMatchObject({ status: 1, stdout: '' });
        expect(result.stderr).toContain('is not a version: one is written like 2026.12.1.');
    });
});
