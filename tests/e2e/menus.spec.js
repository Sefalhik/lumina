import { test, expect } from './helpers/test.js';
import { ADMIN_MENUS_SESSION } from './helpers/auth.js';
import { axeCheck, formatViolations } from './helpers/axe.js';
import {
    accountButton,
    languageButton,
    languageList,
    mainNavigation,
    menuButton,
    themeButton,
    themeList,
    unfold,
} from './helpers/header.js';
import { cvButton } from './helpers/homepage.js';
import { tabTo } from './helpers/keyboard.js';
import { label } from './helpers/labels.js';
import { openPage } from './helpers/open-page.js';
import { listenTo } from './helpers/spoken.js';
import { body, menuOf, menuPanel } from './helpers/unnamed.js';

/**
 * The menus of the header open when they are asked to (LUMN-112). They opened as soon as the keyboard reached them: a
 * visitor without a mouse went through 24 languages to get past one button, and nothing said whether a menu was open.
 *
 * The rule itself is proven in resources/js/utils/__tests__/disclosure.test.js. Here, with real keys and a real pointer,
 * in the engines: what gives the focus to a pressed button is not the same in Safari.
 */

const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

/** More stops than there are before any menu of the header. */
const BEFORE = 10;

const filter = (page) => page.getByRole('searchbox', { name: label('js.language_switcher.filter_aria_label') });

const expectClosed = async (page, button, content) => {
    await expect(content(page)).toBeHidden();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
};
const expectOpen = async (page, button, content) => {
    await expect(content(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    // The panel the button names is there, and shown.
    const panel = (control) => document.getElementById(control.getAttribute('aria-controls'))?.checkVisibility();
    await expect.poll(() => button(page).evaluate(panel)).toBe(true);
};

for (const { what, viewport, button, content, after } of [
    { what: 'the languages', viewport: DESK, button: languageButton, content: languageList, after: themeButton },
    { what: 'the themes', viewport: DESK, button: themeButton, content: themeList, after: cvButton },
    { what: 'the menu of a phone', viewport: PHONE, button: menuButton, content: mainNavigation, after: cvButton },
]) {
    test.describe(what, () => {
        test.beforeEach(async ({ page }) => {
            await page.setViewportSize(viewport);
            await openPage(page, '/fr/');
            await tabTo(page, button(page), BEFORE);
            await expect(button(page)).toBeFocused();
        });

        test('reached by the keyboard, stays closed, and the next Tab goes past it', async ({ page }) => {
            await expectClosed(page, button, content);

            await page.keyboard.press('Tab');

            await expect(after(page)).toBeFocused();
            await expectClosed(page, button, content);
        });

        for (const key of ['Enter', 'Space']) {
            test(`opens with ${key}, and closes with it`, async ({ page }) => {
                await page.keyboard.press(key);
                await expectOpen(page, button, content);

                await page.keyboard.press(key);
                await expectClosed(page, button, content);
                await expect(button(page)).toBeFocused();
            });
        }

        test('closes with Escape from the inside, and gives the focus back to its button', async ({ page }) => {
            await page.keyboard.press('Enter');
            await expectOpen(page, button, content);
            await page.keyboard.press('Tab');
            await expect(button(page)).not.toBeFocused();

            await page.keyboard.press('Escape');

            await expectClosed(page, button, content);
            await expect(button(page)).toBeFocused();
        });

        test('closes when the keyboard leaves it, backwards too', async ({ page }) => {
            await page.keyboard.press('Enter');
            await expectOpen(page, button, content);

            await page.keyboard.press('Shift+Tab');

            await expect(button(page)).not.toBeFocused();
            await expectClosed(page, button, content);
        });

        test('closes with a press on its button, and with a press elsewhere', async ({ page }) => {
            await button(page).click();
            await expectOpen(page, button, content);
            await button(page).click();
            await expectClosed(page, button, content);

            await button(page).click();
            await expectOpen(page, button, content);
            await page.mouse.click(30, viewport.height - 30);
            await expectClosed(page, button, content);
        });
    });
}

test.describe('the languages, once open', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize(DESK);
        await openPage(page, '/fr/');
        await languageButton(page).click();
        await expectOpen(page, languageButton, languageList);
    });

    test('stay open while the keyboard searches and goes through them, and close after the last', async ({ page }) => {
        await filter(page).click();
        await page.keyboard.type('deu');
        await expect(languageList(page).getByRole('link')).toHaveCount(1);
        const german = languageList(page).getByRole('link', { name: 'Deutsch' });
        await tabTo(page, german, 2);
        await expect(german).toBeFocused();
        await expectOpen(page, languageButton, languageList);

        await page.keyboard.press('Tab');

        await expect(themeButton(page)).toBeFocused();
        await expectClosed(page, languageButton, languageList);
    });

    test('stay open when the bare ground of their panel is pressed', async ({ page }) => {
        const { x, y } = await filter(page).boundingBox();

        await page.mouse.click(x - 4, y - 4);

        await expectOpen(page, languageButton, languageList);
    });

    test('give way to the themes, pressed in one go', async ({ page }) => {
        await themeButton(page).click();

        await expectOpen(page, themeButton, themeList);
        await expectClosed(page, languageButton, languageList);
    });

    test('close with Escape though nothing in them has the focus', async ({ page }) => {
        await body(page).evaluate(() => document.activeElement.blur());

        await page.keyboard.press('Escape');

        await expectClosed(page, languageButton, languageList);
        await expect(languageButton(page)).toBeFocused();
    });
});

test.describe('on a phone, in the menu', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize(PHONE);
        await openPage(page, '/fr/');
        await menuButton(page).click();
        await expectOpen(page, menuButton, mainNavigation);
    });

    test('the languages and the themes take one Tab each, and the last leaves the menu', async ({ page }) => {
        await tabTo(page, languageButton(page), 4);
        await expect(languageButton(page)).toBeFocused();

        await page.keyboard.press('Tab');
        await expect(themeButton(page)).toBeFocused();

        await page.keyboard.press('Tab');
        await expect(cvButton(page)).toBeFocused();
        await expectClosed(page, menuButton, mainNavigation);
    });

    test('one Escape closes the languages, and another the menu', async ({ page }) => {
        await languageButton(page).click();
        await expectOpen(page, languageButton, languageList);

        await page.keyboard.press('Escape');
        await expectClosed(page, languageButton, languageList);
        await expectOpen(page, menuButton, mainNavigation);
        await expect(languageButton(page)).toBeFocused();

        await page.keyboard.press('Escape');
        await expectClosed(page, menuButton, mainNavigation);
        await expect(menuButton(page)).toBeFocused();
    });

    test('the themes open in one press under the open languages, which fold and move them up', async ({ page }) => {
        // Without its animation the list folds at once: what is pressed would leave from under the finger.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await languageButton(page).click();
        await expectOpen(page, languageButton, languageList);

        await themeButton(page).click();

        await expectOpen(page, themeButton, themeList);
        await expectClosed(page, languageButton, languageList);
        await expectOpen(page, menuButton, mainNavigation);
    });

    test('the menu closed on an open list is found folded again', async ({ page }) => {
        await languageButton(page).click();
        await expectOpen(page, languageButton, languageList);
        await menuButton(page).click();
        await expectClosed(page, menuButton, mainNavigation);

        await menuButton(page).click();

        await expectClosed(page, languageButton, languageList);
    });
});

/** What a finger can press in the menu, and how high it is. */
async function rowsOf(page) {
    const panel = menuPanel(page);
    const rows = panel.getByRole('link').or(panel.getByRole('button')).or(panel.getByRole('searchbox'));
    return rows.evaluateAll((all) =>
        all.map((row) => ({ row: row.textContent.trim(), height: row.getBoundingClientRect().height })),
    );
}

/** The rows too low for a finger: 44 pixels, as WCAG asks at its highest level. */
const low = (rows) => rows.filter(({ height }) => height < 44);

test.describe('each row of the menu is as high as a finger is wide, on a phone', () => {
    for (const [which, atLeast] of [
        // Two pages, two switches, the search and 24 languages; or the three themes.
        ['languages', 29],
        ['themes', 7],
    ]) {
        test(`the ${which} open`, async ({ page }) => {
            await page.setViewportSize(PHONE);
            await openPage(page, '/fr/');
            await unfold(page, which);

            const rows = await rowsOf(page);
            expect(rows.length).toBeGreaterThanOrEqual(atLeast);
            expect(low(rows)).toEqual([]);
        });
    }
});

test.describe('signed in', () => {
    test.use({ adminSession: ADMIN_MENUS_SESSION });

    const logout = (page) => page.getByRole('button', { name: label('nav.logout') });

    test('the menu of the account opens when it is asked to, and Escape closes it', async ({ page }) => {
        await page.setViewportSize(DESK);
        await openPage(page, '/fr/');
        await tabTo(page, accountButton(page), BEFORE);
        await expect(accountButton(page)).toBeFocused();
        await expectClosed(page, accountButton, logout);

        await page.keyboard.press('Tab');
        await expect(cvButton(page)).toBeFocused();

        await accountButton(page).click();
        await expectOpen(page, accountButton, logout);
        await page.keyboard.press('Escape');
        await expectClosed(page, accountButton, logout);
    });

    for (const [path, atLeast] of [
        // The two pages, the administration, the way out and the two switches; then the site and the way out.
        ['/fr/', 6],
        ['/fr/admin', 4],
    ]) {
        test(`each row of the menu of ${path} is as high as a finger is wide`, async ({ page }) => {
            await page.setViewportSize(PHONE);
            await openPage(page, path);
            await menuButton(page).click();
            await expect(menuPanel(page)).toBeVisible();

            const rows = (await rowsOf(page)).filter(({ height }) => height > 0);
            expect(rows.length).toBeGreaterThanOrEqual(atLeast);
            expect(low(rows)).toEqual([]);
        });
    }
});

/** The menus that are closed there, as a screen reader finds them: a button that says so. By the panel each opens. */
const closedMenus = (place) =>
    place
        .getByRole('button', { expanded: false })
        .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-controls')));

async function openFromTheKeyboard(page, { button, panel }) {
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
}

/**
 * Everything a menu must do, whatever it holds; then the same of the menus it holds.
 *
 * @param {import('@playwright/test').Page} page
 * @param {ReturnType<typeof menuOf>} [around] the open menu whose own are walked; the page's without it
 * @returns {Promise<string[]>} those it met, by the panel each opens
 */
async function walkTheMenus(page, around) {
    const met = [];
    for (const panelId of await closedMenus(around?.panel ?? page)) {
        const menu = menuOf(page, panelId);
        const { button, panel } = menu;

        await button.focus();
        await page.keyboard.press('Tab');
        await expect(button, panelId).not.toBeFocused();
        await expect(panel, `${panelId}, gone past`).toBeHidden();

        // Past the last thing a menu holds, the menu is left, and closes.
        if ((await around?.button.getAttribute('aria-expanded')) === 'false') await openFromTheKeyboard(page, around);
        await openFromTheKeyboard(page, menu);
        expect(formatViolations(await axeCheck(page)), panelId).toEqual([]);
        expect((await listenTo(page)).symbols, panelId).toEqual([]);
        met.push(panelId, ...(await walkTheMenus(page, menu)));

        // The last one it holds has given the focus back to its own button: still in this menu.
        await page.keyboard.press('Escape');
        await expect(panel, `${panelId}, after Escape`).toBeHidden();
        await expect(button, panelId).toBeFocused();
    }
    return met;
}

// Found in the page, not listed: the day a menu joins the header, it is held to this without a line written here. One that
// does not say it is closed is not found: scripts/__tests__/menus-in-views.test.js refuses it.
test.describe('every menu there is, signed in: passed in one Tab, opened, scanned, heard, closed', () => {
    test.use({ adminSession: ADMIN_MENUS_SESSION, reducedMotion: 'reduce' });

    for (const [path, viewport, screen, known] of [
        ['/fr/', DESK, 'desk', ['languages', 'themes', 'account-menu']],
        ['/fr/', PHONE, 'phone', ['header-menu', 'languages', 'themes']],
        ['/fr/admin', DESK, 'desk', ['languages', 'themes']],
        ['/fr/admin', PHONE, 'phone', ['header-menu', 'languages', 'themes']],
    ]) {
        for (const theme of ['sprawl', 'steampunk', 'neon-noir']) {
            test(`${path} on a ${screen}, ${theme}`, async ({ page }) => {
                await page.setViewportSize(viewport);
                await openPage(page, path, { theme });

                expect(await walkTheMenus(page)).toEqual(expect.arrayContaining(known));
            });
        }
    }
});
