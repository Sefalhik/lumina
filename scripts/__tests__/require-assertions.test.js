// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NESTED_TIMEOUT, runVitestOn } from './support/nested-vitest.js';

/**
 * A test that checks nothing has to fail the suite, not pass it — Vitest's side of what `failOnRisky`
 * does for PHPUnit (LUMN-149).
 *
 * Vitest passes a test that makes no assertion. Delete the one `expect` of a test and it stays green:
 * the mechanical pass of LUMN-55 met it on the assertions of a new test. `vitest.config.js` now sets
 * `expect.requireAssertions`, and this fails the day it is removed — which nothing else would notice,
 * since a suite that stops failing on empty tests stays green.
 *
 * The effect is asserted, not the setting: a nested Vitest runs, under this project's own
 * configuration, a test that checks nothing, and has to fail on it. A twin that checks something has to
 * pass, so the failure cannot come from a run that breaks for another reason.
 */

/** @param {string} body */
const runAlone = (body) => runVitestOn(`it('runs', () => { ${body} });\n`);

describe('under this project’s configuration', () => {
    it(
        'a test that checks nothing fails the suite',
        () => {
            const run = runAlone('/* nothing is checked */');

            expect(run.status).toBe(1);
            expect(run.output).toContain('expected any number of assertion, but got none');
        },
        NESTED_TIMEOUT,
    );

    it(
        'a test that checks something passes',
        () => {
            const run = runAlone('expect(1).toBe(1);');

            expect(run.status, run.output).toBe(0);
        },
        NESTED_TIMEOUT,
    );
});
