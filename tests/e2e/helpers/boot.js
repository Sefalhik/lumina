import { expect } from '@playwright/test';
import { playTime } from './time.js';
import { body, bootSequence } from './unnamed.js';

/** Longer than the whole sequence, which leaves by itself. */
const WHOLE_SEQUENCE = 30_000;

/**
 * The boot sequence does not play on this page.
 *
 * It is downloaded after the page's own script (LUMN-126), so an overlay that is not there yet says nothing. Whether
 * it plays is decided while the page loads, before goto() returns, and shows in the head of the page: the build asks
 * for the styles of the sequence there, long before its file arrives.
 */
export async function expectNoBootSequence(page) {
    // Looked at once: it is decided, and a sequence on its way would not go away.
    // eslint-disable-next-line playwright/no-raw-locators, playwright/prefer-to-have-count -- in the head; and toHaveCount() would wait
    expect(await page.locator('head link[href*="BootSequence"]').count(), 'BootSequence is asked for').toBe(0);
    await expectBootSequenceGone(page);
}

/** The sequence is not on the page: it never came, or it has left. */
export async function expectBootSequenceGone(page) {
    await expect(bootSequence(page)).toHaveCount(0);
    await expect(body(page)).not.toHaveClass(/booting/);
}

/** Longer than the fade of a sequence sent away (FADE_MS, resources/js/utils/boot-sequence.js). */
const FADE = 1000;

/** Sends the sequence away with a click, as a visitor in a hurry. The page's time is held: see time.js. */
export async function skipBootSequence(page) {
    await bootSequence(page).click();
    await playTime(page, FADE);
    await expectBootSequenceGone(page);
}

/** Plays the sequence to its end, without waiting for it. The page's time is held: see time.js. */
export async function playBootSequence(page) {
    // Played before it came, its time would be lost, and a sequence that never came would pass for one that left.
    await expect(bootSequence(page)).toBeVisible();
    await playTime(page, WHOLE_SEQUENCE);
    await expectBootSequenceGone(page);
}
