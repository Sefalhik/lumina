// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

// The PHP version is written once, in .php-version (LUMN-166), as Node's is in .nvmrc. Every
// setup-php step reads it with php-version-file, Renovate announces the next version from it, and
// the documentation sends the alwaysdata panel to it. composer.json's "php" constraint is the one copy
// kept on purpose: a floor, held to the file below.
const inRepository = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path) => readFileSync(inRepository(path), 'utf8');

const WORKFLOWS = readdirSync(inRepository('.github/workflows'))
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => [name, read(`.github/workflows/${name}`)]);

// renovate.json5 is a JavaScript object literal as far as this test needs it: comments, trailing
// commas and unquoted keys. Evaluated in an empty context, it reaches nothing of this process.
const RENOVATE = runInNewContext(`(${read('renovate.json5')})`, Object.create(null));

const phpManager = () => RENOVATE.customManagers?.find((manager) => manager.depNameTemplate === 'php');
const phpRules = () =>
    RENOVATE.packageRules.filter(
        (rule) => rule.matchManagers?.includes('custom.regex') && rule.matchDepNames?.includes('php'),
    );
// Renovate writes a regex option between slashes; the manager's own patterns are plain strings.
const slashed = (pattern) => new RegExp(pattern.replace(/^\/(.*)\/$/, '$1'));

describe('.php-version', () => {
    it('holds a bare major and minor, so that patches and security fixes of that line flow', () => {
        // "8.5.13" would freeze CI on one patch, and the regex manager would stop reading the file —
        // silently, with no update ever announced again.
        expect(read('.php-version')).toMatch(/^[123456789][0123456789]*\.[0123456789]+\n$/);
    });
});

describe('composer.json', () => {
    it('requires as its floor the version .php-version names, so that the two cannot drift apart', () => {
        const version = read('.php-version').trim();
        const { require } = JSON.parse(read('composer.json'));

        expect(require?.php).toBe(`^${version}`);
    });
});

describe('the workflows', () => {
    it('set PHP up somewhere, or the checks below prove nothing', () => {
        const steps = WORKFLOWS.flatMap(([, text]) => text.match(/uses:\s*shivammathur\/setup-php@/g) ?? []);

        expect(steps.length).toBeGreaterThan(0);
    });

    it.each(WORKFLOWS)('%s reads the PHP version from .php-version in every setup-php step', (_, text) => {
        const steps = (text.match(/uses:\s*shivammathur\/setup-php@/g) ?? []).length;
        const fromFile = (text.match(/^\s*php-version-file:\s*\.php-version\s*$/gm) ?? []).length;

        expect(fromFile).toBe(steps);
    });

    it.each(WORKFLOWS)('%s writes no PHP version of its own', (_, text) => {
        expect(text).not.toMatch(/^\s*php-version:/m);
    });
});

describe('the Renovate signal', () => {
    it('reads .php-version, and nothing else', () => {
        const files = phpManager().managerFilePatterns.map(slashed);

        expect(files.some((file) => file.test('.php-version'))).toBe(true);
        expect(files.some((file) => file.test('.php-version.bak'))).toBe(false);
        expect(files.some((file) => file.test('php-version'))).toBe(false);
    });

    it('extracts the version the file holds, and nothing from a file that carries a patch', () => {
        // Compiled as Renovate compiles it — regEx(matchString, 'g'), no other flag
        // (lib/modules/manager/custom/regex/strategies.ts, read at 45.25.2 on 2026-12-12).
        const extract = (content) =>
            phpManager().matchStrings.flatMap((pattern) =>
                [...content.matchAll(new RegExp(pattern, 'g'))].map((found) => found.groups.currentValue),
            );

        expect(extract(read('.php-version'))).toEqual([read('.php-version').trim()]);
        expect(extract('8.5.13\n')).toEqual([]);
        expect(extract('8.5\n8.6\n')).toEqual([]);
    });

    it('is a regex manager following the tags of php-src', () => {
        expect(phpManager()).toMatchObject({
            customType: 'regex',
            datasourceTemplate: 'github-tags',
            packageNameTemplate: 'php/php-src',
        });
    });

    it('compares versions loosely, since "8.5" is not a semver version', () => {
        // Measured by the dry run of 2026-12-12 with loose. Renovate's default for github-tags would
        // fail to read the file's "8.5", and the signal would go silent without a word.
        expect(phpManager().versioningTemplate).toBe('loose');
    });

    it.each(['php-8.6.0', 'php-8.5.13', 'php-10.0.0'])('takes the release %s', (tag) => {
        const release = new RegExp(phpManager().extractVersionTemplate);

        expect(tag.match(release)?.groups.version).toBe(tag.slice('php-'.length));
    });

    it.each(['php-8.6.0RC7', 'php-8.6.1RC1', 'php-8.6.0beta3', 'php-8.6.0alpha1', 'php-8.6', 'PHP-8.6.0'])(
        'leaves out %s, which is not a release',
        (tag) => {
            expect(tag.match(new RegExp(phpManager().extractVersionTemplate))).toBeNull();
        },
    );

    it('holds every minor and major on the dashboard, and never opens a pull request of its own accord', () => {
        const held = phpRules().filter((rule) => rule.dependencyDashboardApproval === true);

        expect(held).toHaveLength(1);
        // No matchUpdateTypes: a rule for majors alone would stay silent until PHP 9 — 8.5 to 8.6 is a minor.
        expect(held[0].matchUpdateTypes).toBeUndefined();
    });

    it('proposes no patch, since the file does not carry one', () => {
        const patches = phpRules().filter((rule) => rule.matchUpdateTypes?.includes('patch'));

        expect(patches).toHaveLength(1);
        expect(patches[0].enabled).toBe(false);
    });

    it('never merges a PHP update by itself', () => {
        expect(phpRules().some((rule) => rule.automerge === true)).toBe(false);
        expect(RENOVATE.automerge).not.toBe(true);
    });
});

describe('the documentation', () => {
    it('sends every PHP row of the alwaysdata settings to .php-version instead of naming a version', () => {
        // The copies that cannot read the file: a person sets the panel by hand, from these rows.
        const rows = read('docs/deployment/server.md')
            .split('\n')
            .filter((line) => /^\|\s*PHP\b/i.test(line));

        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
            expect(row).toContain('`.php-version`');
            expect(row).not.toMatch(/[0123456789]/);
        }
    });

    it('sends the README prerequisite to .php-version instead of naming a version', () => {
        const line = read('README.md')
            .split('\n')
            .find((text) => text.startsWith('- PHP '));

        expect(line).toBeDefined();
        expect(line).toContain('`.php-version`');
        expect(line).not.toMatch(/[0123456789]/);
    });

    it.each(['README.md', 'CLAUDE.md'])('%s names no PHP version as the one in force', (file) => {
        // "PHP 8.5" stood in both, copies the move to 8.6 would have had to find by hand (LUMN-166).
        // "PHPUnit 13" is no PHP version: the word must end where the number starts.
        expect(read(file)).not.toMatch(/\bphp[\s-]?\d/i);
        expect(read(file)).not.toMatch(/\/php\/\d/);
    });
});
