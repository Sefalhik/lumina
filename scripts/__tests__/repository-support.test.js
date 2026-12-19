// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { read, renovateConfig, workflows, yamlUnder } from './support/repository.js';

// A file this helper did not see would leave every suite built on it green, over nothing.
describe('yamlUnder', () => {
    let root;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'repository-support-'));
        mkdirSync(join(root, 'dir/nested/deeper'), { recursive: true });
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('reads both extensions, at any depth, in a fixed order', () => {
        writeFileSync(join(root, 'dir/z.yml'), 'z');
        writeFileSync(join(root, 'dir/nested/deeper/action.yaml'), 'deep');
        writeFileSync(join(root, 'dir/a.yaml'), 'a');

        expect(yamlUnder('dir', root)).toEqual([
            ['a.yaml', 'a'],
            ['nested/deeper/action.yaml', 'deep'],
            ['z.yml', 'z'],
        ]);
    });

    it('leaves out what is not YAML', () => {
        for (const name of ['notes.md', 'a.yml.bak', 'yml', 'a.ymll', 'ayml']) {
            writeFileSync(join(root, 'dir', name), '');
        }

        expect(yamlUnder('dir', root)).toEqual([]);
    });

    it('fails on a directory that is not there, rather than find nothing in it', () => {
        expect(() => yamlUnder('missing', root)).toThrow('ENOENT');
    });
});

describe('the repository it reads', () => {
    it('is this one: a file, its workflows, its Renovate configuration', () => {
        expect(read('composer.json')).toContain('"laravel/framework"');
        expect(workflows().map(([name]) => name)).toContain('ci.yml');
        expect(renovateConfig().timezone).toBe('Europe/Paris');
    });
});
