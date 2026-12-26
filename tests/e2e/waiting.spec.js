import { test, expect } from './helpers/test.js';
import { playBootSequence } from './helpers/boot.js';
import { pageReady } from './helpers/ready.js';
import { holdTime } from './helpers/time.js';

/**
 * The instruments of the wait themselves, which every "nothing moves" rests on (LUMN-180). One that said yes too soon
 * would turn nothing red: the tests that trust it would only stop looking.
 */

/** Keeps the files whose address matches, until told to let them go. */
async function hold(page, file) {
    const held = [];
    let holding = true;
    await page.route(file, (route) => (holding ? held.push(route) : route.continue()));
    return {
        asked: () => expect.poll(() => held.length).toBeGreaterThan(0),
        release: () => {
            holding = false;
            return Promise.all(held.map((route) => route.continue()));
        },
    };
}

/** A wait that must hold as long as the files do, and end once they are there. */
async function waitsFor(page, files, wait) {
    let over = false;
    const waited = wait.then(() => {
        over = true;
    });
    // Many more exchanges with the page than one that waited for nothing would take.
    for (let turn = 0; turn < 20; turn++) await page.evaluate(() => 0);
    expect(over).toBe(false);

    await files.release();
    await waited;
}

for (const [what, file] of [
    ['the islands, whose language has not come', /\/build\/assets\/fr-[^/]+\.js$/],
    ['the fonts', /\.woff2$/],
]) {
    test(`a page is not ready without ${what}`, async ({ page }) => {
        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        const files = await hold(page, file);
        await page.goto('/fr/', { waitUntil: 'commit' });
        await files.asked();

        await waitsFor(page, files, pageReady(page));
    });
}

test('a boot sequence is not played before it has come', async ({ page }) => {
    const files = await hold(page, /\/BootSequence-[^/]+\.js$/);
    await holdTime(page);
    await page.goto('/fr/');
    await files.asked();

    await waitsFor(page, files, playBootSequence(page));
});
