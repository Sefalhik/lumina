// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ISLANDS } from '../../tests/e2e/helpers/ready.js';

/**
 * What the end-to-end tests wait for, held where no browser is needed (LUMN-180).
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('the islands a test waits for', () => {
    it('are the ones the site mounts, all but the boot sequence, which plays on a first visit alone', () => {
        const app = readFileSync(`${ROOT}resources/js/app.js`, 'utf8');
        const mounted = [...app.matchAll(/\bid: '([\w-]+)'/g)].map(([, id]) => id);

        expect(mounted).toContain('boot-sequence');
        expect([...ISLANDS].sort()).toEqual(mounted.filter((id) => id !== 'boot-sequence').sort());
    });
});

describe('a test that only passes at the second attempt', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    const configured = async (ci) => {
        vi.stubEnv('CI', ci);
        vi.stubEnv('TEST_WORKER_INDEX', '0');
        vi.resetModules();
        return (await import('../../playwright.config.js')).default;
    };

    it('fails the CI, which keeps the trace of the attempt that failed', async () => {
        const { retries, failOnFlakyTests, use, reporter } = await configured('true');

        expect(retries).toBeGreaterThan(0);
        expect(failOnFlakyTests).toBe(true);
        // 'on-first-retry' would keep the attempt that passed. Pictures of the page would slow every test down.
        expect(use.trace).toEqual({
            mode: 'retain-on-first-failure',
            screenshots: false,
            snapshots: false,
            sources: false,
        });
        // The report ci.yml keeps when a job fails.
        expect(reporter).toBe('html');
    });

    it('is not tried again on a developer machine', async () => {
        const { retries, failOnFlakyTests } = await configured('');

        expect(retries).toBe(0);
        expect(failOnFlakyTests).toBe(false);
    });
});
