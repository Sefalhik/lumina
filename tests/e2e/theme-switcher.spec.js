import { test, expect } from './helpers/test.js';
import { favicon, root } from './helpers/unnamed.js';
import { chooseTheme, themeButton, themeChoice } from './helpers/header.js';
import { arrive, openTwoTabs } from './helpers/open-page.js';
import { pageReady } from './helpers/ready.js';

test.describe('ThemeSwitcher', () => {
    test.beforeEach(async ({ page }) => {
        await arrive(page);
        await page.goto('/fr/');
        await page.evaluate(() => localStorage.removeItem('theme'));
        await page.reload();
    });

    test('a visitor who has chosen nothing is served Neon Noir', async ({ page }) => {
        await expect(root(page)).toHaveAttribute('data-theme', 'neon-noir');
        await expect(favicon(page)).toHaveAttribute('href', /favicon-neon-noir\.svg$/);
    });

    // LUMN-243: the default changed on a site some had already visited. Their choice is theirs.
    for (const theme of ['sprawl', 'steampunk']) {
        test(`a visitor who had chosen ${theme} keeps it`, async ({ page }) => {
            await page.evaluate((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.reload();
            await pageReady(page);

            await expect(root(page)).toHaveAttribute('data-theme', theme);
            await expect(favicon(page)).toHaveAttribute('href', new RegExp(`favicon-${theme}\\.svg$`));
        });
    }

    test('switches to steampunk and updates data-theme', async ({ page }) => {
        await chooseTheme(page, 'steampunk');

        await expect(root(page)).toHaveAttribute('data-theme', 'steampunk');
    });

    test('switches to sprawl and updates favicon href', async ({ page }) => {
        await chooseTheme(page, 'sprawl');

        await expect(root(page)).toHaveAttribute('data-theme', 'sprawl');
        await expect(favicon(page)).toHaveAttribute('href', /favicon-sprawl\.svg$/);
    });

    test('persists theme across page reload', async ({ page }) => {
        await chooseTheme(page, 'steampunk');
        await page.reload();

        await expect(root(page)).toHaveAttribute('data-theme', 'steampunk');
    });
});

test.describe('ThemeSwitcher — cross-tab sync', () => {
    test('theme change propagates to another open tab', async ({ context }) => {
        const [page, other] = await openTwoTabs(context);
        for (const tab of [page, other]) await expect(root(tab)).toHaveAttribute('data-theme', 'neon-noir');

        await chooseTheme(page, 'sprawl');

        for (const tab of [page, other]) await expect(root(tab)).toHaveAttribute('data-theme', 'sprawl');
        await expect(favicon(other)).toHaveAttribute('href', /favicon-sprawl\.svg$/);
    });

    test('a storage cleared in another tab brings this one back to the default theme', async ({ context }) => {
        // localStorage.clear() names no key: the unit tests assume the browser says so, this checks
        // that Chromium does (LUMN-124).
        const [page, other] = await openTwoTabs(context);
        await chooseTheme(page, 'steampunk');
        await expect(root(other)).toHaveAttribute('data-theme', 'steampunk');

        await page.evaluate(() => localStorage.clear());

        await expect(root(other)).toHaveAttribute('data-theme', 'neon-noir');
        await themeButton(other).click();
        await expect(themeChoice(other, 'neon-noir')).toHaveAttribute('aria-current', 'true');
    });
});
