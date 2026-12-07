// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadsModule, withoutComments } from '../loads-module.js';
import { copiesReachedOutside, fixedVersions, isBelow, nameAt, resolveFrom } from '../lock-requirers.js';

/**
 * The premise of the tolerated advisories (accepted-advisories.json, LUMN-152, LUMN-163): the flaws
 * of glob and minimatch sit under js-beautify alone, and @vue/test-utils, the one package that depends
 * on it, bundles its code and never loads it. Proven by hand on 2026-11-21 — the package made unfindable, the component
 * tests passed. Held here, so that the @vue/test-utils update that breaks it fails, and their reasons
 * are reviewed, instead of standing on a fact that stopped being true.
 */

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const testUtils = resolve(repository, 'node_modules/@vue/test-utils/dist');

describe('loadsModule', () => {
    it.each([
        ['require', "const b = require('js-beautify');"],
        ['require with spaces and double quotes', 'const b = require ( "js-beautify" );'],
        ['a file of the package', "const h = require('js-beautify/js/lib/beautify-html.js');"],
        ['import from', "import beautify from 'js-beautify';"],
        ['a bare import', "import 'js-beautify';"],
        ['a dynamic import', "const b = await import('js-beautify');"],
        ['a template literal', 'const b = require(`js-beautify`);'],
    ])('sees %s', (_case, source) => {
        expect(loadsModule(source, 'js-beautify')).toBe(true);
    });

    it.each([
        ['a line comment', "// var b = require('js-beautify');"],
        ['a block comment', "/**\n var beautify_js = require('js-beautify');\n**/"],
        ['another package whose name starts the same', "require('js-beautify-extra');"],
        ['the name in a plain string', "const name = 'js-beautify';"],
        ['quotes that do not match', 'require(\'js-beautify");'],
        ['quotes that do not match, in an import', 'import b from \'js-beautify";'],
        ['quotes that do not match, in a bare import', 'import \'js-beautify";'],
    ])('does not count %s', (_case, source) => {
        expect(loadsModule(source, 'js-beautify')).toBe(false);
    });

    it('reads a name as written, not as a pattern: a dot is a dot', () => {
        expect(loadsModule("require('lodashXget');", 'lodash.get')).toBe(false);
        expect(loadsModule("require('lodash.get');", 'lodash.get')).toBe(true);
    });

    it('keeps a comment marker that sits inside a string', () => {
        expect(withoutComments("const url = 'https://example.test'; require('x');")).toContain("require('x')");
    });
});

describe('the premise, on the installed @vue/test-utils', () => {
    const files = readdirSync(testUtils).filter((name) => /\.(c|m)?js$/.test(name));

    it('reads every built file of the package', () => {
        expect(files).toEqual(expect.arrayContaining(['vue-test-utils.cjs.js', 'vue-test-utils.esm-bundler.mjs']));
    });

    it.each(files)('%s never loads js-beautify', (name) => {
        expect(loadsModule(readFileSync(resolve(testUtils, name), 'utf8'), 'js-beautify')).toBe(false);
    });

    it('does bundle its code, so the check reads the right files', () => {
        expect(readFileSync(resolve(testUtils, 'vue-test-utils.cjs.js'), 'utf8')).toContain('html_beautify');
    });
});

/**
 * A package-lock.json of npm 7 or later, holding the packages given beside the project.
 *
 * @param {Record<string, object>} packages
 */
const lockOf = (packages) => ({ lockfileVersion: 3, packages: { '': { name: 'project' }, ...packages } });

/** js-beautify and the flawed copies it brings, laid out as npm hoists them. */
const chain = {
    'node_modules/js-beautify': { version: '2.0.3', dependencies: { editorconfig: '^3.0.2', glob: '^13.0.6' } },
    'node_modules/editorconfig': { version: '3.0.2', dependencies: { minimatch: '~10.2.4' } },
    'node_modules/glob': { version: '13.0.7', dependencies: { minimatch: '^10.2.2' } },
    'node_modules/minimatch': { version: '10.2.6' },
};
const fixed = { glob: '14.0.6', minimatch: '11.0.8' };

describe('nameAt', () => {
    it.each([
        ['node_modules/glob', 'glob'],
        ['node_modules/eslint/node_modules/minimatch', 'minimatch'],
        ['node_modules/a/node_modules/@vue/test-utils', '@vue/test-utils'],
        ['', ''],
    ])('reads "%s" as "%s"', (path, name) => {
        expect(nameAt(path)).toBe(name);
    });
});

describe('resolveFrom', () => {
    const packages = {
        '': {},
        'node_modules/minimatch': {},
        'node_modules/globby': {},
        'node_modules/@scope/tool': {},
        'node_modules/eslint': {},
        'node_modules/eslint/node_modules/minimatch': {},
        'node_modules/eslint/node_modules/config': {},
        'node_modules/eslint/node_modules/config/node_modules/deep': {},
    };

    it('takes the copy in the package own node_modules before the hoisted one', () => {
        expect(resolveFrom(packages, 'node_modules/eslint', 'minimatch')).toBe(
            'node_modules/eslint/node_modules/minimatch',
        );
    });

    it('walks up to each enclosing node_modules in turn', () => {
        const from = 'node_modules/eslint/node_modules/config/node_modules/deep';
        expect(resolveFrom(packages, from, 'minimatch')).toBe('node_modules/eslint/node_modules/minimatch');
        expect(resolveFrom(packages, from, 'globby')).toBe('node_modules/globby');
    });

    it('resolves a scoped name, from the project and from a scoped package', () => {
        expect(resolveFrom(packages, '', '@scope/tool')).toBe('node_modules/@scope/tool');
        expect(resolveFrom(packages, 'node_modules/@scope/tool', 'minimatch')).toBe('node_modules/minimatch');
    });

    it('answers null for a package installed nowhere on the way, not one whose name starts the same', () => {
        expect(resolveFrom(packages, 'node_modules/eslint', 'glob')).toBeNull();
    });
});

describe('isBelow', () => {
    it.each([
        ['13.0.7', '14.0.6'],
        ['14.0.5', '14.0.6'],
        ['14.0.6', '14.1.0'],
        ['9.9.9', '10.0.0'],
        ['14.0.6-beta.1', '14.0.6'],
        ['14.0.6-beta.1', '14.0.6-beta.2'],
    ])('counts %s below %s', (version, fixedVersion) => {
        expect(isBelow(version, fixedVersion)).toBe(true);
    });

    it.each([
        ['14.0.6', '14.0.6'],
        ['14.0.7', '14.0.6'],
        ['14.1.0', '14.0.6'],
        ['15.0.0', '14.9.9'],
        ['10.0.0', '9.0.0'],
        ['14.0.6', '14.0.6-rc.1'],
        ['14.0.6-rc.1', '14.0.6-rc.1'],
    ])('does not count %s below %s', (version, fixedVersion) => {
        expect(isBelow(version, fixedVersion)).toBe(false);
    });

    it.each([
        ['a range', '^13.0.6', '14.0.6'],
        ['two numbers', '14.0', '14.0.6'],
        ['a tag', 'latest', '14.0.6'],
        ['a missing version', 'undefined', '14.0.6'],
        ['a fixed version that cannot be read', '13.0.7', '14.x'],
    ])('refuses %s', (_case, version, fixedVersion) => {
        expect(() => isBelow(version, fixedVersion)).toThrow('Not a version this check can compare');
    });
});

describe('copiesReachedOutside', () => {
    it('finds nothing when the flawed copies are reached through the chain alone', () => {
        expect(copiesReachedOutside(lockOf(chain), 'js-beautify', fixed)).toEqual([]);
    });

    it('follows the chain past its first level', () => {
        const lock = lockOf({
            'node_modules/js-beautify': { version: '2.0.3', dependencies: { editorconfig: '^3' } },
            'node_modules/editorconfig': { version: '3.0.2', dependencies: { matcher: '^1' } },
            'node_modules/matcher': { version: '1.0.0', dependencies: { minimatch: '^10' } },
            'node_modules/minimatch': { version: '10.2.6' },
        });

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([]);
    });

    it('names a build tool that requires the flawed copy the chain uses', () => {
        const lock = lockOf({
            ...chain,
            'node_modules/vite-plugin': { version: '1.0.0', dependencies: { glob: '^13' } },
        });

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([
            { path: 'node_modules/glob', version: '13.0.7', requirers: ['node_modules/vite-plugin'] },
        ]);
    });

    it('names a flawed copy of its own, nested under another package', () => {
        const lock = lockOf({
            ...chain,
            'node_modules/tool': { version: '1.0.0', dependencies: { minimatch: '^9' } },
            'node_modules/tool/node_modules/minimatch': { version: '9.0.5' },
        });

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([
            { path: 'node_modules/tool/node_modules/minimatch', version: '9.0.5', requirers: ['node_modules/tool'] },
        ]);
    });

    it('names the project itself when it requires a flawed copy', () => {
        const lock = lockOf(chain);
        lock.packages[''].devDependencies = { glob: '^13' };

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([
            { path: 'node_modules/glob', version: '13.0.7', requirers: [''] },
        ]);
    });

    it.each(['peerDependencies', 'optionalDependencies'])('counts a requirement in %s', (field) => {
        const lock = lockOf({ ...chain, 'node_modules/plugin': { version: '1.0.0', [field]: { minimatch: '^10' } } });

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([
            { path: 'node_modules/minimatch', version: '10.2.6', requirers: ['node_modules/plugin'] },
        ]);
    });

    it('leaves alone a fixed copy that anything requires', () => {
        const lock = lockOf({
            ...chain,
            'node_modules/eslint': { version: '10.15.0', dependencies: { minimatch: '^11' } },
            'node_modules/eslint/node_modules/minimatch': { version: '11.0.10' },
        });

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([]);
    });

    it('skips an optional dependency that was left out', () => {
        const lock = lockOf({
            ...chain,
            'node_modules/js-beautify': {
                ...chain['node_modules/js-beautify'],
                optionalDependencies: { fsevents: '*' },
            },
        });

        expect(copiesReachedOutside(lock, 'js-beautify', fixed)).toEqual([]);
    });

    it('names every requirer of the flawed copies once the chain is gone', () => {
        expect(copiesReachedOutside(lockOf(chain), 'another-root', fixed)).toEqual([
            { path: 'node_modules/glob', version: '13.0.7', requirers: ['node_modules/js-beautify'] },
            {
                path: 'node_modules/minimatch',
                version: '10.2.6',
                requirers: ['node_modules/editorconfig', 'node_modules/glob'],
            },
        ]);
    });

    it('refuses a flawed package installed without a version', () => {
        const lock = lockOf({ ...chain, 'node_modules/glob': { dependencies: { minimatch: '^10' } } });

        expect(() => copiesReachedOutside(lock, 'js-beautify', fixed)).toThrow('Not a version this check can compare');
    });

    it.each([
        ['nothing', null],
        [
            'a lockfile of npm 6, with no packages',
            { lockfileVersion: 1, dependencies: { glob: { version: '13.0.7' } } },
        ],
        [
            'packages without the project',
            { lockfileVersion: 3, packages: { 'node_modules/glob': { version: '13.0.7' } } },
        ],
        ['packages that are null', { lockfileVersion: 3, packages: null }],
        ['packages that are not an object', { lockfileVersion: 3, packages: 'node_modules/glob' }],
    ])('refuses %s, rather than read it as a clean tree', (_case, lock) => {
        expect(() => copiesReachedOutside(lock, 'js-beautify', fixed)).toThrow(
            'Not a package-lock.json of npm 7 or later',
        );
    });
});

describe('fixedVersions', () => {
    const acceptance = (name, version) => ({ package: name, reason: `Fixed in ${version} only; the rest.` });

    it('reads the fixed version of each package named, from the reasons', () => {
        expect(
            fixedVersions([acceptance('glob', '14.0.6'), acceptance('minimatch', '11.0.1')], ['glob', 'minimatch']),
        ).toEqual({
            glob: '14.0.6',
            minimatch: '11.0.1',
        });
    });

    it('keeps the highest when several advisories name a package, in either order', () => {
        const both = [acceptance('minimatch', '11.0.1'), acceptance('minimatch', '11.0.8')];

        expect(fixedVersions(both, ['minimatch'])).toEqual({ minimatch: '11.0.8' });
        expect(fixedVersions(both.toReversed(), ['minimatch'])).toEqual({ minimatch: '11.0.8' });
    });

    it('ignores the acceptances of other packages, whatever their reasons say', () => {
        const other = { package: 'laravel/framework', reason: 'No fix yet.' };

        expect(fixedVersions([other, acceptance('glob', '14.0.6')], ['glob'])).toEqual({ glob: '14.0.6' });
    });

    it.each([
        ['that does not say it', 'No fixed version yet.'],
        ['that says it elsewhere than at the start', 'Reached through js-beautify. Fixed in 14.0.6 only; …'],
    ])('refuses a reason %s', (_case, reason) => {
        expect(() => fixedVersions([{ package: 'glob', reason }], ['glob'])).toThrow(
            'The acceptance of glob does not begin',
        );
    });
});

describe('the premise, on the installed tree', () => {
    const accepted = JSON.parse(readFileSync(resolve(repository, 'accepted-advisories.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(resolve(repository, 'package-lock.json'), 'utf8'));
    const flawed = fixedVersions(accepted, ['glob', 'minimatch']);

    it('reads a fixed version for both packages from the acceptances', () => {
        // The day both acceptances go, the flaws are fixed: this premise goes with them.
        expect(Object.keys(flawed).sort()).toEqual(['glob', 'minimatch']);
    });

    it('reaches the flawed copies of glob and minimatch through js-beautify alone', () => {
        expect(copiesReachedOutside(lock, 'js-beautify', flawed)).toEqual([]);
    });
});
