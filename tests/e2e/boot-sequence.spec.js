import { existsSync, readFileSync } from 'node:fs';
import { test, expect } from './helpers/test.js';
import { expectBootSequenceGone, expectNoBootSequence, skipBootSequence } from './helpers/boot.js';
import { label } from './helpers/labels.js';
import { holdTime, playTime } from './helpers/time.js';
import { body, bootLine, bootSequence } from './helpers/unnamed.js';

/** Past the lines of the network, about five seconds in. */
const NETWORK_LINES = 7000;

/** Opens the page as a first visit, and plays the sequence up to its network lines, without waiting for them. */
async function playToTheNetwork(page) {
    await holdTime(page);
    await page.goto('/');
    await expect(bootSequence(page)).toBeVisible();
    await playTime(page, NETWORK_LINES);
}

/** The site itself, and Vite's server when it runs. */
function hostsOfTheSite(page) {
    const urls = [page.url()];
    if (existsSync('public/hot')) urls.push(readFileSync('public/hot', 'utf8').trim());
    return new Set(urls.map((url) => new URL(url).host));
}

test.describe('Boot sequence', () => {
    // Each test gets a fresh browser context (fresh sessionStorage) by default.

    test('overlay is visible on first visit', async ({ page }) => {
        await page.goto('/');
        await expect(bootSequence(page)).toBeVisible();
    });

    test('overlay dismisses on click', async ({ page }) => {
        await holdTime(page);
        await page.goto('/');
        await expect(bootSequence(page)).toBeVisible();

        await skipBootSequence(page);
    });

    test('overlay dismisses on any keypress', async ({ page }) => {
        await holdTime(page);
        await page.goto('/');
        await expect(bootSequence(page)).toBeVisible();

        // Click the body (not the overlay) to guarantee page focus without triggering dismiss,
        // then fire the key event.
        await body(page).focus();
        await page.keyboard.press('Escape');
        await playTime(page, 1000);
        await expectBootSequenceGone(page);
    });

    test('overlay does not appear on second visit in the same session', async ({ page }) => {
        await holdTime(page);
        await page.goto('/');
        await expect(bootSequence(page)).toBeVisible();
        await skipBootSequence(page);

        // Navigate away and back — same sessionStorage
        await page.goto('/');
        await expectNoBootSequence(page);
    });

    test('[NET] the origin is a fiction, drawn in the browser: no request goes out for it', async ({ page }) => {
        // LUMN-122: the sequence used to send the visitor's address to a third party, through the
        // server. The origin is now drawn from a table, the moment the sequence starts: every
        // request from the first is counted, so that one made at that moment cannot slip by.
        const requests = [];
        page.on('request', (request) => requests.push({ url: request.url(), type: request.resourceType() }));
        await playToTheNetwork(page);

        const origin = bootLine(page, '[NET ] Origin');
        await expect(origin).toBeVisible();
        // A place of Gibson's world: a zone, then a node.
        await expect(origin).toHaveText(/: \S.* \/ \S.*$/);

        // No data asked of anyone — the page loads its document, scripts, styles, fonts and images.
        expect(requests.filter(({ type }) => type === 'fetch' || type === 'xhr')).toEqual([]);
        // And nothing leaves for another host.
        const hosts = hostsOfTheSite(page);
        expect(requests.filter(({ url }) => !hosts.has(new URL(url).host))).toEqual([]);
    });

    test("[NET] the address shown is never the visitor's", async ({ page }) => {
        // Every test reaches the site from 127.0.0.1: an address of the table never starts that way.
        await playToTheNetwork(page);

        const source = bootLine(page, '[NET ] Source IP');
        await expect(source).toBeVisible();
        await expect(source).toHaveText(/: \d{1,3}\.\d{1,3}\.███\.███$/);
        await expect(source).not.toContainText(': 127.');
    });

    test('[NET] two visits do not come from the same place every time', async ({ browser, baseURL }) => {
        // A drawn origin, not a fixed one: over a few fresh visits — fresh contexts, so the
        // sequence plays each time — at least two differ.
        const seen = new Set();
        const visit = async () => {
            const context = await browser.newContext({ baseURL });
            const page = await context.newPage();
            await playToTheNetwork(page);
            const source = bootLine(page, '[NET ] Source IP');
            await expect(source).toBeVisible();
            seen.add(await source.textContent());
            await context.close();
            return seen.size;
        };

        await expect.poll(visit, { intervals: [0], timeout: 20_000 }).toBeGreaterThan(1);
    });

    test('skip hint is visible', async ({ page }) => {
        await page.goto('/');
        await expect(bootSequence(page).getByText(label('js.boot.skip', 'en'))).toBeVisible();
    });
});
