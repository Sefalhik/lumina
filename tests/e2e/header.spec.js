import { LOCALES } from '../../resources/js/utils/language-switcher.js';
import { test, expect } from './helpers/test.js';
import { menuPanel, root } from './helpers/unnamed.js';
import {
    languageButton,
    languageList,
    mainNavigation,
    menuButton,
    motionSwitch,
    themeButton,
    themeChoice,
    themeList,
} from './helpers/header.js';
import { label } from './helpers/labels.js';
import { ADMIN_SESSION } from './helpers/auth.js';
import { openPage } from './helpers/open-page.js';

/**
 * The header, at every width (LUMN-174).
 *
 * Its right side is aligned on its right edge: too wide, it grows to the left, over the logo, and the
 * page does not scroll sideways for it. "Nothing overflows" was green while every phone showed
 * "CARDASCIA ▶ T". So the pieces themselves are measured.
 */

const THEMES = ['sprawl', 'steampunk', 'neon-noir'];

/** Phones, tablets, then desks: each width where something appears or folds, and one on each side of it. */
const WIDTHS = [320, 360, 390, 412, 480, 639, 640, 700, 767, 768, 820, 912, 1023, 1024, 1100, 1180, 1279, 1280, 1440];

/** What a visitor sees and can press in the header, menus closed, and where. */
function pieces(page) {
    return page.getByRole('banner').evaluate((header) =>
        [...header.querySelectorAll('a, button')]
            .filter((element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
            .map((element) => {
                const { left, right, top, bottom } = element.getBoundingClientRect();
                const name = element.getAttribute('aria-label') ?? element.textContent.replace(/\s+/g, ' ').trim();
                return { name, left, right, top, bottom };
            }),
    );
}

/** Everything wrong with a header at this width, in words: an empty list is a header that holds. */
function faults(found, width) {
    const overlap = (a, b) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

    return found.flatMap((piece, index) => [
        ...(piece.left < 0 || piece.right > width ? [`${width}px: "${piece.name}" leaves the screen`] : []),
        // WCAG 2.5.8.
        ...(piece.right - piece.left < 24 || piece.bottom - piece.top < 24
            ? [`${width}px: "${piece.name}" is too small to press`]
            : []),
        ...found
            .slice(index + 1)
            .filter((other) => overlap(piece, other))
            .map((other) => `${width}px: "${piece.name}" and "${other.name}" overlap`),
    ]);
}

async function faultsAtEveryWidth(page) {
    const all = [];
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        const found = await pieces(page);
        // The premise: a header with nothing in it has no fault either.
        expect(found.length, `${width}px`).toBeGreaterThanOrEqual(3);
        all.push(...faults(found, width));
    }
    return all;
}

const open = (page, path, theme) => openPage(page, path, { theme });

test.describe('nothing in the header touches anything else, at any width', () => {
    for (const theme of THEMES) {
        // German and Greek have the longest labels of the header.
        for (const path of ['/fr/', '/de/', '/el/']) {
            test(`${path} — ${theme}`, async ({ page }) => {
                await open(page, path, theme);

                expect(await faultsAtEveryWidth(page)).toEqual([]);
            });
        }
    }

    test('with the links that come back to the navigation: projects, blog', async ({ page }) => {
        // LUMN-104 withdrew them until their pages are ready. The header must hold the day they return.
        await open(page, '/el/', 'neon-noir');
        await page
            .getByRole('banner')
            .getByRole('navigation')
            .getByRole('list')
            .evaluate(
                (list, labels) => {
                    for (const label of labels) {
                        const item = list.firstElementChild.cloneNode(true);
                        item.querySelector('a').textContent = label;
                        list.append(item);
                    }
                },
                ['Έργα', 'Ιστολόγιο'],
            );

        expect(await faultsAtEveryWidth(page)).toEqual([]);
    });
});

test('a window made narrower, or a tablet turned, never shows the closed menu on its way', async ({ page }) => {
    // LUMN-121. Under 1024 pixels the panel closes: animated, it stayed 0.2 s in the flow of the bar, 89 pixels
    // taller, and Safari showed it fading. Too short to be met by a test that measures once.
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, '/fr/', 'sprawl');
    await page.evaluate(() => {
        const header = document.querySelector('body > header');
        const held = document.querySelector('[data-header-menu] a');
        window.headerFrames = [];
        const watch = () => {
            window.headerFrames.push({
                at: performance.now(),
                width: window.innerWidth,
                height: Math.round(header.getBoundingClientRect().height),
                shown: held.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
            });
            requestAnimationFrame(watch);
        };
        watch();
    });

    await page.setViewportSize({ width: 768, height: 800 });
    const narrow = () => page.evaluate(() => window.headerFrames.filter(({ width }) => width === 768));
    // Watched for twice the time the animation lasted, by the page's own watch: a slow machine watches longer.
    await expect
        .poll(async () => {
            const watched = await narrow();
            return watched.length > 5 ? watched.at(-1).at - watched[0].at : 0;
        })
        .toBeGreaterThan(400);
    const frames = await narrow();

    expect(new Set(frames.map(({ height }) => height))).toEqual(new Set([64]));
    expect(frames.filter(({ shown }) => shown)).toEqual([]);
});

test('the menu opens with its animation, and closes at once', async ({ page }) => {
    // The other side of the rule above: without the animation at all, nothing would ever linger either.
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, '/fr/', 'sprawl');
    const panel = menuPanel(page);
    // What the browser starts to play, asked in the same breath as the gesture: it lasts 0.2 s.
    const started = () =>
        menuButton(page).evaluate((button) => {
            // eslint-disable-next-line no-restricted-syntax -- the animation is asked for in the breath of the press
            button.click();
            return document.querySelector('[data-header-menu]').getAnimations().length;
        });

    expect(await started()).toBe(1);
    await expect(panel).toHaveCSS('opacity', '1');

    expect(await started()).toBe(0);
    await expect(panel).toBeHidden();
});

test.describe('the administration', () => {
    test.use({ adminSession: ADMIN_SESSION });

    for (const path of ['/fr/admin', '/el/admin', '/el/']) {
        test(`nothing touches anything else on ${path}, signed in`, async ({ page }) => {
            await open(page, path, 'neon-noir');
            // A real name: the account of the tests is called "E2E Admin", and a header holds nine letters more
            // easily than twenty-five.
            await page.getByRole('banner').evaluate((header) => {
                const texts = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
                let renamed = 0;
                while (texts.nextNode()) {
                    if (!texts.currentNode.data.includes('E2E Admin')) continue;
                    texts.currentNode.data = texts.currentNode.data.replace('E2E Admin', 'Laurent Bernard-Cardascia');
                    renamed++;
                }
                if (renamed === 0) throw new Error('The name of the account is not in the header any more.');
            });

            expect(await faultsAtEveryWidth(page)).toEqual([]);
        });
    }

    for (const path of ['/fr/admin', '/fr/']) {
        test(`everything the menu holds can be pressed on a phone lying down: ${path}`, async ({ page }) => {
            // The longest menu there is, on the shortest screen.
            await page.setViewportSize({ width: 568, height: 320 });
            // Without the shudder of a hover: what scrolls under the pointer would start one, and never stand still.
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await open(page, path, 'sprawl');
            await menuButton(page).click();

            // The panel has no role of its own; what it holds is found by its roles, whatever it comes to hold.
            const panel = menuPanel(page);
            const held = panel.getByRole('link').or(panel.getByRole('button'));
            await expect.poll(() => held.count()).toBeGreaterThanOrEqual(4);
            for (const piece of await held.all()) {
                // Away from the edges when there is room: what is only just reached stops a fraction of a pixel short.
                await piece.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
                await expect(piece).toBeInViewport({ ratio: 1 });
                // Pressed for real but for the press: signing out would end the session of other tests.
                await piece.click({ trial: true });
            }
        });
    }
});

test.describe('on a phone', () => {
    test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

    test('the animations stop without opening a menu', async ({ page }) => {
        await open(page, '/fr/', 'sprawl');

        await motionSwitch(page).tap();

        await expect(root(page)).toHaveAttribute('data-motion', 'off');
    });

    test('the language and the theme are put away, and change from the menu', async ({ page }) => {
        await open(page, '/fr/', 'sprawl');
        const language = languageButton(page);
        const theme = themeButton(page);
        await expect(language).toBeHidden();
        await expect(theme).toBeHidden();
        // Its three bars are all a sighted visitor has of it: the name is for a screen reader.
        // eslint-disable-next-line playwright/no-raw-locators -- the three bars: a drawing, and the button has the name
        await expect(menuButton(page).locator('path')).toBeVisible();

        await menuButton(page).tap();
        await theme.tap();
        await themeChoice(page, 'neon-noir').tap();
        await expect(root(page)).toHaveAttribute('data-theme', 'neon-noir');

        await language.tap();
        await languageList(page).getByRole('link', { name: 'Deutsch' }).tap();
        await expect(page).toHaveURL(/\/de\/?$/);
    });

    for (const [what, button, its] of [
        ['languages', languageButton, languageList],
        ['themes', themeButton, themeList],
    ]) {
        test(`the whole list stays on the screen, wide enough to read: the ${what}`, async ({ page }) => {
            await open(page, '/fr/', 'sprawl');

            await menuButton(page).tap();
            await button(page).tap();

            const list = its(page);
            await expect(list).toBeVisible();
            await expect(list).toBeInViewport({ ratio: 1 });
            // As wide as the menu: squeezed under its button, it would fit the screen and cut every name.
            expect((await list.boundingBox()).width).toBeGreaterThan(200);
        });
    }
});

test.describe('the menu, under 1024 pixels', () => {
    for (const [screen, width, height] of [
        ['a phone lying down', 568, 320],
        ['a small phone', 320, 480],
        ['a tablet', 820, 1180],
    ]) {
        test(`the last language of the list can be chosen on ${screen}`, async ({ page }) => {
            // The header sticks to the top: what hangs below the screen cannot be scrolled to.
            await page.setViewportSize({ width, height });
            await open(page, '/fr/', 'sprawl');
            await menuButton(page).click();
            await languageButton(page).click();

            const last = languageList(page).getByRole('link', { name: LOCALES.at(-1).name });
            await last.scrollIntoViewIfNeeded();
            await expect(last).toBeInViewport({ ratio: 1 });
            await last.click();

            await expect(page).toHaveURL(new RegExp(`/${LOCALES.at(-1).code}/?$`));
        });
    }

    test('a press anywhere else closes it', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 700 });
        await open(page, '/fr/', 'sprawl');
        await menuButton(page).click();
        await expect(menuPanel(page)).toBeVisible();

        await page.mouse.click(30, 600);

        await expect(menuPanel(page)).toBeHidden();
    });

    test('it opens without JavaScript, on the links of the site', async ({ browser, baseURL }) => {
        const context = await browser.newContext({
            baseURL,
            javaScriptEnabled: false,
            viewport: { width: 390, height: 700 },
        });
        const page = await context.newPage();
        await page.goto('/fr/');
        await expect(menuPanel(page)).toBeHidden();

        await menuButton(page).click();

        const home = mainNavigation(page).getByRole('link', { name: label('nav.home') });
        await expect(home).toBeVisible();
        // Safari on a Mac opens it thanks to this alone, and no engine here does as it does.
        await expect(menuButton(page)).toHaveAttribute('tabindex', '0');

        // On its bare ground, beside what it holds.
        await menuPanel(page).click({ position: { x: 3, y: 3 } });
        await expect(home).toBeVisible();
        await context.close();
    });
});

test.describe('from the keyboard', () => {
    /** What the Tab key reaches, in order, until it enters the page. */
    async function stops(page, most) {
        const reached = [];
        for (let step = 0; step < most; step++) {
            await page.keyboard.press('Tab');
            const stop = await page.evaluate(() => {
                const element = document.activeElement;
                if (!element.closest('header, a[href="#main-content"]')) return null;
                const shown = element.cloneNode(true);
                shown.querySelectorAll('.sr-only').forEach((said) => said.remove());
                return (
                    element.getAttribute('aria-label') ??
                    (element.hasAttribute('data-motion-toggle')
                        ? 'motion'
                        : shown.textContent.replace(/\s+/g, ' ').trim() || 'a box with no name')
                );
            });
            if (stop === null) break;
            reached.push(stop);
        }
        return reached;
    }

    test('on a phone, the menu comes after the way to the content, the logo and the motion switch', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, '/fr/', 'sprawl');

        expect(await stops(page, 4)).toEqual([
            label('nav.skip_to_content'),
            'CARDASCIA::IT',
            'motion',
            label('nav.menu'),
        ]);
    });

    test('on a desk, the folded menu leaves no stop behind it', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await open(page, '/fr/', 'sprawl');

        expect(await stops(page, 6)).toEqual([
            label('nav.skip_to_content'),
            'CARDASCIA::IT',
            label('nav.home'),
            label('nav.cv'),
            'motion',
            '🇫🇷FR',
        ]);
    });
});
