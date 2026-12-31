import { test, expect } from './helpers/test.js';
import { label } from './helpers/labels.js';
import { ADMIN_KEYBOARD_SESSION } from './helpers/auth.js';
import { openPage } from './helpers/open-page.js';
import { offScreen, spreadTheText } from './helpers/text-spacing.js';

/**
 * What a visitor meets who does without a mouse, or who sets the text as they need it (LUMN-244): WCAG 2.2 AA where
 * axe gives no verdict. The ring itself is focus-ring.spec.js.
 */

const DESK = { width: 1280, height: 720 };
const PHONE = { width: 375, height: 667 };

/** The way past the header: the first stop of every page. */
const skip = (page) => page.getByRole('link', { name: label('nav.skip_to_content') });

/** Where the way back starts from. */
const lastLink = (page) => page.getByRole('contentinfo').getByRole('link', { name: label('legal.title') });

/** Goes past the header, and stands on the first element of the content. */
async function enterTheContent(page) {
    await page.keyboard.press('Tab');
    await expect(skip(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    await page.keyboard.press('Tab');
}

/** More stops than any page has: a focus that turned in circles would end the test, not hang it. */
const TOO_MANY = 200;

/** Whether the focus is still on what the header could cover: the content, and the footer. */
const onThePage = (page) => page.evaluate(() => document.activeElement.closest('main, footer') !== null);

/** What the keyboard has reached, when the header covers the whole of it; null when some of it shows. */
const coveredByTheHeader = (page) =>
    page.evaluate(() => {
        const element = document.activeElement;
        const header = document.querySelector('header').getBoundingClientRect();
        if (element.getBoundingClientRect().bottom > header.bottom) return null;
        return element.textContent.trim().slice(0, 40) || element.name;
    });

/**
 * Presses a key until the focus leaves the page. At each stop, the header must let some of the element show: a visitor
 * whose ring is drawn under it no longer knows where they are.
 *
 * Asked again until it is so: the browser moves the page after the key, each in its own time.
 *
 * @returns {Promise<number>} how many stops there were
 */
async function walk(page, key) {
    let stops = 0;
    while (await onThePage(page)) {
        await expect.poll(() => coveredByTheHeader(page), `stop ${stops}, with ${key}`).toBeNull();
        stops++;
        expect(stops, 'the focus turns in circles').toBeLessThan(TOO_MANY);
        await page.keyboard.press(key);
    }
    return stops;
}

test.describe('the header never covers what the keyboard has reached (WCAG 2.4.11)', () => {
    // How many stops each page has, at the least: a walk that met nothing would find nothing covered.
    for (const [path, atLeast] of [
        ['/fr/', 5],
        ['/fr/cv', 10],
        ['/fr/legal', 15],
    ]) {
        for (const [device, viewport] of [
            ['desk', DESK],
            ['phone', PHONE],
        ]) {
            test(`${path}, there and back, on a ${device}`, async ({ page }) => {
                await page.setViewportSize(viewport);
                await openPage(page, path);

                await enterTheContent(page);
                expect(await walk(page, 'Tab')).toBeGreaterThanOrEqual(atLeast);

                await lastLink(page).focus();
                expect(await walk(page, 'Shift+Tab')).toBeGreaterThanOrEqual(atLeast);
            });
        }
    }

    test.describe('administration', () => {
        test.use({ adminSession: ADMIN_KEYBOARD_SESSION });

        // Long forms, and a date: it gives the focus to a part of itself.
        for (const [path, save] of [
            ['/fr/admin/homepage', label('admin.homepage_save')],
            ['/fr/admin/experiences/create', label('admin.experience_save')],
        ]) {
            test(`${path}, on the way back, on a phone`, async ({ page }) => {
                await page.setViewportSize(PHONE);
                await openPage(page, path);
                await page.getByRole('button', { name: save }).focus();

                expect(await walk(page, 'Shift+Tab')).toBeGreaterThanOrEqual(5);
            });
        }
    });
});

// Asked of the browser, not caught on the way: Safari drops a glide when the next key comes, one time in six on a slow
// machine, and leaves what has the focus above the screen. The walk above met it once, in CI.
for (const path of ['/fr/cv', '/fr/legal']) {
    test(`${path} glides to a section, never to what the keyboard reaches`, async ({ page }) => {
        const root = page.getByRole('document');
        await openPage(page, path, { motion: 'on' });
        await expect(root).toHaveCSS('scroll-behavior', 'smooth');

        await lastLink(page).focus();
        await page.keyboard.press('Shift+Tab');
        await expect(root).toHaveCSS('scroll-behavior', 'auto');
    });
}

test.describe('the first Tab offers to skip the header (WCAG 2.4.1)', () => {
    // The legal page glides towards what is asked for, and a key pressed on the way could be lost (LUMN-246).
    for (const [path, first] of [
        ['/fr/', label('home.cta_cv')],
        ['/fr/legal', label('legal.notice_heading')],
    ]) {
        test(`${path}: Tab, Enter, and the next Tab is on « ${first} »`, async ({ page }) => {
            await openPage(page, path, { motion: 'on' });
            await enterTheContent(page);

            await expect(page.getByRole('main').getByRole('link').filter({ hasText: first })).toBeFocused();
        });
    }

    test('it shows whole while the keyboard is on it, and takes no room otherwise', async ({ page }) => {
        await openPage(page, '/fr/');
        const { width, height } = await skip(page).boundingBox();
        expect(width * height).toBeLessThanOrEqual(1);

        await page.keyboard.press('Tab');
        await expect(skip(page)).toBeInViewport({ ratio: 1 });
        await expect.poll(async () => (await skip(page).boundingBox()).height).toBeGreaterThanOrEqual(24);
    });

    test.describe('administration', () => {
        test.use({ adminSession: ADMIN_KEYBOARD_SESSION });

        test('/fr/admin/homepage: Tab, Enter, and the next Tab is on the first field', async ({ page }) => {
            await openPage(page, '/fr/admin/homepage');
            await enterTheContent(page);

            await expect(page.getByRole('textbox', { name: label('admin.homepage_field_tagline') })).toBeFocused();
        });
    });
});

// The glitch tears two copies off a text: an effect for the eye, that a screen reader read out as well. Steampunk has
// no glitch. The footer's, in Neon Noir, is in site-identity.spec.js.
test.describe('a text that glitches is read once', () => {
    for (const theme of ['sprawl', 'neon-noir']) {
        test(`theme: ${theme}`, async ({ page }) => {
            await openPage(page, '/fr/', { theme });

            await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Laurent Bernard-Cardascia');
        });
    }
});

test.describe('on a small phone, nothing leaves the screen when the text is spread (WCAG 1.4.12)', () => {
    for (const path of ['/fr/', '/fr/cv', '/fr/legal']) {
        // Each theme has its own fonts, and its own widths.
        for (const theme of ['sprawl', 'steampunk', 'neon-noir']) {
            test(`${path}, theme: ${theme}`, async ({ page }) => {
                await page.setViewportSize({ width: 320, height: 667 });
                await openPage(page, path, { theme });
                await spreadTheText(page);

                // The premise: a style the page refused would let everything hold.
                const spread = await page.getByRole('heading', { level: 1 }).evaluate((title) => {
                    const { letterSpacing, fontSize } = getComputedStyle(title);
                    return parseFloat(letterSpacing) / parseFloat(fontSize);
                });
                expect(spread).toBeCloseTo(0.12, 2);
                expect(await offScreen(page, 'header, main, footer')).toEqual([]);
            });
        }
    }
});
