import { expect } from '@playwright/test';

/**
 * The boot sequence does not play on this page.
 *
 * The sequence is downloaded after the page's own script (LUMN-126), so an overlay that is not there
 * yet says nothing: the page is left to finish loading first, and the sequence its chance to come.
 */
export async function expectNoBootSequence(page) {
    await page.waitForLoadState('networkidle');

    await expect(page.locator('.boot-overlay')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveClass(/booting/);
}
