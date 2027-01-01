import { test, expect } from './helpers/test.js';
import { label } from './helpers/labels.js';
import { playBootSequence } from './helpers/boot.js';
import { pageReady } from './helpers/ready.js';
import { chooseByKeyboard, readThrough } from './helpers/section-spy.js';
import { holdTime } from './helpers/time.js';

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

    const entry = page
        .getByRole('navigation', { name: label('legal.contents_label') })
        .getByRole('link', { name: label('legal.rights_heading') });
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');
    await chooseByKeyboard(page, entry);

    await expect(page).toHaveURL(/#rights$/);
    const heading = page.getByRole('heading', { name: label('legal.rights_heading') });
    await expect(heading).toBeInViewport();

    const header = await page.locator('body > header').boundingBox();
    await expect.poll(async () => (await heading.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
});

test('the contents mark the section being read, as the page scrolls and when an entry is chosen', async ({ page }) => {
    await skipBoot(page);
    await page.goto('/fr/legal');
    const contents = page.getByRole('navigation', { name: label('legal.contents_label') });
    const current = contents.locator('[aria-current="location"]');
    await expect(current).toHaveCount(0);

    const ids = await contents.getByRole('link').evaluateAll((links) => links.map((link) => link.hash.slice(1)));
    const marked = () => current.evaluateAll((links) => links.map((link) => link.hash.slice(1)));
    await readThrough(page, ids, marked, (id) => [id]);

    await contents.getByRole('link', { name: label('legal.host_heading') }).click();
    await expect(current).toHaveText(label('legal.host_heading'));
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

            await pageReady(page);

            // Asked of the browser, not counted on the way: a slow machine shows one place of a glide, or none.
            await expect(page.locator('html')).toHaveCSS('scroll-behavior', glides ? 'smooth' : 'auto');
            const entry = page.getByRole('link', { name: label('legal.backups_heading') });
            await entry.click();
            // The pointer never stops the glide: only an entry reached by keyboard does, until it is chosen.
            await expect(page.locator('html')).toHaveCSS('scroll-behavior', glides ? 'smooth' : 'auto');

            await expect(page.locator('#backups')).toBeInViewport();
            await expect(entry).toHaveAttribute('aria-current', 'location');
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
    await holdTime(page);
    await page.goto('/fr/');
    await playBootSequence(page);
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
    await page.goto('/fr/legal');
    await pageReady(page);

    expect(strangers).toEqual([]);
});
