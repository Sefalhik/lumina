// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eventsOf, jobOf, read, renovateConfig, workflows, yamlUnder } from './support/repository.js';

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

// A reader that answers less than what is there leaves the test built on it green, over nothing.
describe('one job of a workflow, and what starts it', () => {
    const workflow = [
        'name: CI',
        'on:',
        '  push:',
        '    branches:',
        '      - main',
        '',
        '  # why by hand',
        '  workflow_dispatch:',
        'env:',
        '  one:',
        'jobs:',
        '  # about the first',
        '  one:',
        '    steps:',
        '      # a comment of a step',
        '      - run: a',
        '',
        '  # about the second',
        '  one-more:',
        '    steps: []',
        'defaults:',
        '  last: 1',
        '',
    ].join('\n');

    it('gives a job to its end, blank lines included, without the comments', () => {
        expect(jobOf(workflow, 'one')).toBe('  one:\n    steps:\n      - run: a\n\n');
    });

    it('ends the last job where the jobs end, or with the file', () => {
        expect(jobOf(workflow, 'one-more')).toBe('  one-more:\n    steps: []\n');
        expect(jobOf('jobs:\n  one:\n    a: 1', 'one')).toBe('  one:\n    a: 1\n');
    });

    it.each(['two', 'steps', 'last more', ''])('refuses a job that is not there: "%s"', (name) => {
        expect(() => jobOf(workflow, name)).toThrow(`No job "${name}" in this workflow.`);
    });

    it('gives the events, and not their settings', () => {
        expect(eventsOf(workflow)).toEqual(['push', 'workflow_dispatch']);
    });

    it('refuses a workflow whose events it cannot find', () => {
        expect(() => eventsOf('name: CI\non: push\njobs:\n')).toThrow('No event starts this workflow.');
    });
});

describe('the repository it reads', () => {
    it('is this one: a file, its workflows, its Renovate configuration', () => {
        expect(read('composer.json')).toContain('"laravel/framework"');
        expect(workflows().map(([name]) => name)).toContain('ci.yml');
        expect(renovateConfig().timezone).toBe('Europe/Paris');
    });
});
