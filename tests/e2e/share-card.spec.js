import { test, expect } from './helpers/test.js';

/**
 * What only a browser can say of a shared link's card (LUMN-101): the address it announces answers, and
 * what comes back is a picture of the announced size. The tags themselves are proven by ShareCardTest.
 */
test('the image announced by a page is a real one, of the size it announces', async ({ page }) => {
    await page.goto('/fr/legal');

    // eslint-disable-next-line no-restricted-syntax -- in the head, where nothing has a role
    const announced = (property) => page.locator(`head meta[property="${property}"]`).getAttribute('content');
    const address = await announced('og:image');

    // Networks fetch it on their own: a relative address means nothing to them.
    expect(address).toMatch(/^https?:\/\//);

    const response = await page.request.get(address);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe(await announced('og:image:type'));

    const size = await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight].map(String);
    }, address);
    expect(size).toEqual([await announced('og:image:width'), await announced('og:image:height')]);
});
