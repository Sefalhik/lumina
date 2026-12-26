import { test, expect } from './helpers/test.js';
import { playBootSequence } from './helpers/boot.js';
import { pageReady } from './helpers/ready.js';
import { holdTime } from './helpers/time.js';
import { e2eMode } from './helpers/workers.js';

/**
 * The instruments of the wait themselves, which every "nothing moves" rests on (LUMN-180). One that said yes too soon
 * would turn nothing red: the tests that trust it would only stop looking.
 *
 * A file never comes here, so no page is waited for until loaded: in Safari's engine, the end of the loading may wait
 * for that very file.
 */

test.skip(e2eMode() !== 'build', 'the files of the build are the ones lost here');

/** Opens the homepage without the file whose address matches: asked for, it never comes. */
async function openWithout(page, file) {
    await page.route(file, () => {});
    const asked = page.waitForRequest(file);
    await page.goto('/fr/', { waitUntil: 'commit' });
    await asked;
}

// A wait for what never comes gives up. Looked at from outside, one that waits and one that is slow are the same.
for (const [what, file] of [
    ['the islands, whose language has not come', /\/build\/assets\/fr-[^/]+\.js$/],
    ['the fonts', /\.woff2$/],
]) {
    test(`a page is not ready without ${what}`, async ({ page }) => {
        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        page.setDefaultTimeout(5000);
        await openWithout(page, file);

        await expect(pageReady(page)).rejects.toThrow('Timeout');
    });
}

test('a boot sequence is not played before it has come', async ({ page }) => {
    await holdTime(page);
    await openWithout(page, /\/BootSequence-[^/]+\.js$/);

    await expect(playBootSequence(page)).rejects.toThrow('toBeVisible');
});
