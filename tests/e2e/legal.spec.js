import { test, expect } from './helpers/test.js';
import { expectNoBootSequence } from './helpers/boot.js';

/**
 * The legal page (LUMN-123), for what only a browser can tell: the way to it, the way inside it, and whether
 * what it declares is what the browser really holds after a visit. The facts and the sentences are proven in
 * tests/Feature/Http/LegalPageTest.php, the accessibility in accessibility.spec.js.
 */

const skipBoot = (page) => page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));

for (const [name, path] of [
    ['the homepage', '/de'],
    ['the login page', '/de/login'],
]) {
    test(`the footer of ${name} leads to it, in the same language`, async ({ page }) => {
        await skipBoot(page);
        await page.goto(path);
        await page.locator('footer a[href$="/de/legal"]').click();

        await expect(page).toHaveURL(/\/de\/legal$/);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('footer [aria-current="page"]')).toBeVisible();
    });
}

test('the keyboard goes from the contents to a section, which the sticky header does not cover', async ({ page }) => {
    await skipBoot(page);
    await page.goto('/fr/legal');

    await page.getByRole('navigation', { name: 'Sommaire' }).getByRole('link', { name: 'Vos droits' }).focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/#rights$/);
    const heading = page.getByRole('heading', { name: 'Vos droits' });
    await expect(heading).toBeInViewport();

    const header = await page.locator('body > header').boundingBox();
    await expect.poll(async () => (await heading.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
});

test('the contents mark the section being read, as the page scrolls and when an entry is chosen', async ({ page }) => {
    await skipBoot(page);
    // Two hundred steps, each waiting for the page to be drawn: the snow drawn along with it would take
    // most of the time a test has, where there is no graphics card (LUMN-121).
    await page.addInitScript(() => localStorage.setItem('motion', 'off'));
    await page.goto('/fr/legal');
    const contents = page.getByRole('navigation', { name: 'Sommaire' });
    const current = contents.locator('[aria-current="location"]');
    await expect(current).toHaveCount(0);

    // Scrolled by hand, every entry is marked in turn, each one alone.
    const order = await contents.getByRole('link').evaluateAll((links) => links.map((link) => link.hash));
    const seen = [];
    for (let step = 0; step < 200 && seen.at(-1) !== order.at(-1); step++) {
        await page.evaluate(() => {
            window.scrollBy({ top: 40, behavior: 'instant' });
            return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
        const marked = await current.evaluateAll((links) => links.map((link) => link.hash));
        expect(marked.length).toBeLessThanOrEqual(1);
        if (marked.length === 1 && marked[0] !== seen.at(-1)) seen.push(marked[0]);
    }
    expect(seen).toEqual(order);

    await contents.getByRole('link', { name: 'Hébergeur' }).click();
    await expect(current).toHaveText('Hébergeur');
});

test.describe('choosing an entry glides to its section, unless animations are stopped', () => {
    for (const [name, reducedMotion, motion, glides] of [
        ['by default', 'no-preference', null, true],
        ['stopped with the switch', 'no-preference', 'off', false],
        ['stopped by the preference', 'reduce', null, false],
        ['turned back on against the preference', 'reduce', 'on', true],
    ]) {
        test(name, async ({ page }) => {
            await page.emulateMedia({ reducedMotion });
            await page.addInitScript((choice) => {
                sessionStorage.setItem('boot_sequence_played', '1');
                if (choice !== null) localStorage.setItem('motion', choice);
            }, motion);
            await page.goto('/fr/legal');

            // Where the page stands at each frame, until it has rested for ten of them.
            const positions = await page.evaluate(async () => {
                document.querySelector('[data-section-spy] a[href="#backups"]').click();
                const seen = [window.scrollY];
                for (let resting = 0; resting < 10;) {
                    await new Promise((frame) => requestAnimationFrame(frame));
                    resting = window.scrollY === seen.at(-1) && seen.length > 1 ? resting + 1 : 0;
                    if (window.scrollY !== seen.at(-1) || seen.length === 1) seen.push(window.scrollY);
                }
                return [...new Set(seen)];
            });

            expect(positions.at(-1)).toBeGreaterThan(500);
            // A jump shows two places at most: the one it left, when the first frame still held it, and the
            // one it landed on. A glide shows some between — about fifty in Chromium, one or two in Safari's
            // engine without a screen (LUMN-121).
            if (glides) {
                expect(positions.length).toBeGreaterThan(2);
            } else {
                expect(positions.length).toBeLessThanOrEqual(2);
            }
            await expect(page.locator('[data-section-spy] [aria-current]')).toHaveText('Les sauvegardes');
        });
    }
});

test('a phone reads it without scrolling sideways, in every theme', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 }); // WCAG 1.4.10, the narrowest width asked for
    await skipBoot(page);

    for (const theme of ['sprawl', 'steampunk', 'neon-noir']) {
        await page.goto('/fr/legal');
        await page.evaluate((chosen) => localStorage.setItem('theme', chosen), theme);
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        // The text itself, not the page: what overflows its box is cut or covered without a scrollbar.
        const tooWide = await page.evaluate(() =>
            [...document.querySelectorAll('main *')]
                .filter((element) => element.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
                .map((element) => element.outerHTML.slice(0, 100)),
        );
        expect(tooWide).toEqual([]);
    }
});

test('the browser holds, after a visit, exactly what the page declares', async ({ page, context }) => {
    // The whole visit a person can make: the boot sequence, then each choice the site remembers.
    await page.goto('/fr/');
    await expect
        .poll(() => page.evaluate(() => sessionStorage.getItem('boot_sequence_played') !== null), { timeout: 20_000 })
        .toBe(true);
    await expectNoBootSequence(page);
    await page.locator('[data-motion-toggle]').click();
    await page.locator('#theme-switcher button').first().click();
    await page.locator('#theme-switcher [role="option"] button').nth(1).click();
    await page.locator('#language-switcher button').first().click();
    await page.locator('#language-switcher a[href*="/en"]').first().click();
    await expect(page).toHaveURL(/\/en/);
    await page.goto('/fr/legal');

    const held = {
        cookie: (await context.cookies()).map((cookie) => cookie.name).sort(),
        local: await page.evaluate(() => Object.keys(localStorage).sort()),
        tab: await page.evaluate(() => Object.keys(sessionStorage).sort()),
    };
    const declared = await page.evaluate(() => {
        const names = { cookie: [], local: [], tab: [] };
        document
            .querySelectorAll('[data-stored]')
            .forEach((item) => names[item.dataset.stored].push(item.textContent.trim()));
        Object.values(names).forEach((list) => list.sort());
        return names;
    });

    expect(declared).toEqual(held);
});

test('the page asks nothing of any other site', async ({ page, baseURL }) => {
    const strangers = [];
    page.on('request', (request) => {
        if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(baseURL).origin)
            strangers.push(request.url());
    });
    await page.goto('/fr/legal', { waitUntil: 'networkidle' });

    expect(strangers).toEqual([]);
});
