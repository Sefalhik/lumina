// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { globSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../../vitest.config.js';
import { partialThresholds, unmeasuredThresholds } from './support/coverage-scope.js';

// A threshold of its own checks a file only while the coverage measures it, and Vitest says
// nothing when it does not: taking scripts/__tests__/support/ out of `include` left its thresholds
// passing, over nothing (LUMN-159).
const files = {
    'scripts/a.js': ['scripts/a.js'],
    'scripts/b.js': ['scripts/b.js'],
    'scripts/support/**/*.js': ['scripts/support/one.js', 'scripts/support/two.js'],
};
const filesMatching = (pattern) => files[pattern] ?? [];
const full = { statements: 100, branches: 100, functions: 100, lines: 100 };

describe('unmeasuredThresholds — what it refuses', () => {
    it('a threshold on a file the coverage leaves out', () => {
        const coverage = { include: ['scripts/a.js'], thresholds: { 'scripts/a.js': full, 'scripts/b.js': full } };

        expect(unmeasuredThresholds(coverage, filesMatching)).toEqual(['scripts/b.js']);
    });

    it('a threshold naming no file at all', () => {
        const coverage = { include: ['scripts/**/*.js'], thresholds: { 'scripts/gone.js': full } };

        expect(unmeasuredThresholds(coverage, filesMatching)).toEqual(['scripts/gone.js']);
    });

    it('a pattern of which a single file is left out', () => {
        const coverage = {
            include: ['scripts/support/one.js'],
            thresholds: { 'scripts/support/**/*.js': full },
        };

        expect(unmeasuredThresholds(coverage, filesMatching)).toEqual(['scripts/support/**/*.js']);
    });
});

describe('unmeasuredThresholds — what it lets through', () => {
    it('the global metrics, which name no file', () => {
        const coverage = { include: [], thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 } };

        expect(unmeasuredThresholds(coverage, filesMatching)).toEqual([]);
    });

    it('files measured by name, or through a pattern of the include', () => {
        const coverage = {
            include: ['scripts/a.js', 'scripts/support/**/*.js'],
            thresholds: { ...full, 'scripts/a.js': full, 'scripts/support/**/*.js': full },
        };

        expect(unmeasuredThresholds(coverage, filesMatching)).toEqual([]);
    });
});

describe('partialThresholds', () => {
    it('refuses a threshold of a file that leaves out a metric, each metric in turn', () => {
        ['statements', 'branches', 'functions', 'lines'].forEach((metric) => {
            const rest = Object.fromEntries(Object.entries(full).filter(([key]) => key !== metric));

            expect(partialThresholds({ thresholds: { 'scripts/a.js': rest } }), metric).toEqual(['scripts/a.js']);
        });
    });

    it.each([
        ['a number', 100],
        ['nothing', null],
    ])('refuses, naming its file, a threshold that is %s rather than four metrics', (_, threshold) => {
        expect(partialThresholds({ thresholds: { ...full, 'scripts/a.js': threshold } })).toEqual(['scripts/a.js']);
    });

    it('lets through a threshold that names the four, whatever their values, and the global metrics', () => {
        const thresholds = { ...full, 'scripts/a.js': full, 'scripts/b.js': { ...full, lines: -1 } };

        expect(partialThresholds({ thresholds })).toEqual([]);
    });
});

describe('the thresholds of vitest.config.js', () => {
    const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const { coverage } = config.test;

    it('holds files to thresholds of their own, the support of the script tests among them', () => {
        expect(Object.keys(coverage.thresholds)).toContain('scripts/__tests__/support/sandbox.js');
    });

    it('measures every file it holds to a threshold', () => {
        const matching = (pattern) => globSync(pattern, { cwd: repository });

        expect(unmeasuredThresholds(coverage, matching)).toEqual([]);
    });

    it('names the four metrics in every threshold of a file', () => {
        expect(partialThresholds(coverage)).toEqual([]);
    });
});
