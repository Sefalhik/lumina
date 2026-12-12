// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The Node version is written once, in .nvmrc (LUMN-97). Every setup-node step reads it with
// node-version-file, Renovate proposes its next LTS, and the documentation sends the alwaysdata
// panel to it. A version written anywhere else is a second copy, and the next LTS would move one and
// leave the other behind. engines in package.json is the one copy kept on purpose (LUMN-162): it
// warns on a machine still on the previous major, so it is held to the same number below.
const inRepository = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const read = (path) => readFileSync(inRepository(path), 'utf8');

const WORKFLOWS = readdirSync(inRepository('.github/workflows'))
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => [name, read(`.github/workflows/${name}`)]);

describe('.nvmrc', () => {
    it('holds a bare major, so that patches and security fixes of that line flow', () => {
        // "26.13.0" would freeze CI on one patch; "lts/*" would move the major without a decision.
        expect(read('.nvmrc')).toMatch(/^[123456789][0123456789]*\n$/);
    });
});

describe('package.json', () => {
    it('declares as its floor the major .nvmrc names, so that the two cannot drift apart', () => {
        const major = read('.nvmrc').trim();
        const { engines } = JSON.parse(read('package.json'));

        expect(engines?.node).toBe(`>=${major}`);
    });
});

describe('the workflows', () => {
    it('set Node up somewhere, or the checks below prove nothing', () => {
        const steps = WORKFLOWS.flatMap(([, text]) => text.match(/uses:\s*actions\/setup-node@/g) ?? []);

        expect(steps.length).toBeGreaterThan(0);
    });

    it.each(WORKFLOWS)('%s reads the Node version from .nvmrc in every setup-node step', (_, text) => {
        const steps = (text.match(/uses:\s*actions\/setup-node@/g) ?? []).length;
        const fromFile = (text.match(/^\s*node-version-file:\s*\.nvmrc\s*$/gm) ?? []).length;

        expect(fromFile).toBe(steps);
    });

    it.each(WORKFLOWS)('%s writes no Node version of its own', (_, text) => {
        expect(text).not.toMatch(/^\s*node-version:/m);
    });
});

describe('the documentation', () => {
    it('sends the alwaysdata panel to .nvmrc instead of naming a version', () => {
        // The one copy that cannot read the file: a person sets it by hand, from this row.
        const row = read('docs/deployment/server.md')
            .split('\n')
            .find((line) => line.startsWith('| Node.js |'));

        expect(row).toBeDefined();
        // The value cell: no number at all, bold or not — "26 (see .nvmrc)" is a copy too.
        const value = row.split('|')[2];
        expect(value).toContain('`.nvmrc`');
        // Nor anywhere else on the row: its notes once quoted the floor of package.json, ">=24",
        // a copy nothing held to the file (LUMN-162).
        expect(row).not.toMatch(/[0123456789]/);
    });

    it('sends the README prerequisite to .nvmrc instead of naming a version', () => {
        // "Node.js 24+" stood here, a copy the move to 26 had to find by hand (LUMN-162).
        const line = read('README.md')
            .split('\n')
            .find((text) => text.startsWith('- Node.js'));

        expect(line).toBeDefined();
        expect(line).toContain('`.nvmrc`');
        expect(line).not.toMatch(/[0123456789]/);
    });
});
