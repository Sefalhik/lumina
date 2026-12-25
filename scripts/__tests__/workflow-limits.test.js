// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { jobLimits, workflows } from './support/repository.js';

/**
 * Every job says when to give up (LUMN-121). GitHub's own limit is six hours: on 2026-12-25 a job waited for
 * system packages that never came, and the pull request with it. A new workflow is held to it the day it is
 * written.
 */

/** The longest job, a browser suite, takes under nine minutes. */
const MOST_MINUTES = 20;

describe('jobLimits', () => {
    const workflow = (...lines) =>
        ['name: CI', 'on:', '  push:', '    timeout-minutes: 9', 'jobs:', ...lines, ''].join('\n');

    it('reads each job and its limit, and says which has none', () => {
        const read = jobLimits(
            workflow(
                '  # a comment between the jobs',
                '  first-job:',
                '    timeout-minutes: 5',
                '    steps:',
                '      - run: x',
                '        timeout-minutes: 3',
                '',
                '# a comment at the margin does not end them',
                '  second_job:',
                '    runs-on: ubuntu-latest',
                '  third:',
                '    timeout-minutes: 12',
            ),
        );

        // The limit of a step is not the limit of its job.
        expect(read).toEqual([
            { job: 'first-job', minutes: 5 },
            { job: 'second_job', minutes: null },
            { job: 'third', minutes: 12 },
        ]);
    });

    it('stops at the end of the jobs', () => {
        expect(jobLimits(`${workflow('  one:', '    timeout-minutes: 5')}env:\n  NAME:\n`)).toEqual([
            { job: 'one', minutes: 5 },
        ]);
    });

    it.each([
        ['a job with a comment on its line', ['  one: # why']],
        ['a quoted job', ['  "one":']],
        ['a job written on one line', ['  one: { runs-on: ubuntu-latest }']],
        ['another indentation', ['   one:']],
        ['a limit that is an expression', ['  one:', '    timeout-minutes: ${{ inputs.limit }}']],
        ['a quoted limit', ['  one:', "    timeout-minutes: '5'"]],
        ['a limit with a comment', ['  one:', '    timeout-minutes: 5 # why']],
        ['an empty limit', ['  one:', '    timeout-minutes:']],
    ])('refuses %s rather than pass over it', (_case, lines) => {
        // Beside one it can read: alone, a job passed over would be refused for there being none.
        expect(() => jobLimits(workflow('  fine:', ...lines))).toThrow(/^Not a/);
    });

    it.each([
        ['no job', workflow()],
        ['jobs it cannot find', workflow('  one:').replace('jobs:', 'jobs: # all of them')],
    ])('refuses a workflow with %s', (_case, content) => {
        expect(() => jobLimits(content)).toThrow('No job in this workflow.');
    });
});

describe('the workflows', () => {
    it('give every job a limit, long enough for it and no longer than the longest needs', () => {
        const jobs = workflows().flatMap(([file, content]) => jobLimits(content).map((job) => ({ file, ...job })));

        expect(jobs.length).toBeGreaterThanOrEqual(7);
        expect(jobs.filter(({ minutes }) => minutes === null || minutes < 5 || minutes > MOST_MINUTES)).toEqual([]);
    });
});
