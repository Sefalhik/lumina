import { test, expect } from './helpers/test.js';
import { chooseTheme, themeButton, themeList } from './helpers/header.js';
import { openTwoTabs } from './helpers/open-page.js';
import { pageReady } from './helpers/ready.js';

test.describe('ThemeSwitcher', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        await page.goto('/fr/');
        await page.evaluate(() => localStorage.removeItem('theme'));
        await page.reload();
    });

    test('a visitor who has chosen nothing is served Neon Noir', async ({ page }) => {
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'neon-noir');
        await expect(page.locator('#favicon')).toHaveAttribute('href', /favicon-neon-noir\.svg$/);
    });

    // LUMN-243: the default changed on a site some had already visited. Their choice is theirs.
    for (const theme of ['sprawl', 'steampunk']) {
        test(`a visitor who had chosen ${theme} keeps it`, async ({ page }) => {
            await page.evaluate((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.reload();
            await pageReady(page);

            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            await expect(page.locator('#favicon')).toHaveAttribute('href', new RegExp(`favicon-${theme}\\.svg$`));
        });
    }

    test('switches to steampunk and updates data-theme', async ({ page }) => {
        await chooseTheme(page, 'steampunk');

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'steampunk');
    });

    test('switches to sprawl and updates favicon href', async ({ page }) => {
        await chooseTheme(page, 'sprawl');

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'sprawl');
        await expect(page.locator('#favicon')).toHaveAttribute('href', /favicon-sprawl\.svg$/);
    });

    test('persists theme across page reload', async ({ page }) => {
        await chooseTheme(page, 'steampunk');
        await page.reload();

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'steampunk');
    });
});

test.describe('ThemeSwitcher — cross-tab sync', () => {
    test('theme change propagates to another open tab', async ({ context }) => {
        const [page, other] = await openTwoTabs(context);
        for (const tab of [page, other]) await expect(tab.locator('html')).toHaveAttribute('data-theme', 'neon-noir');

        await chooseTheme(page, 'sprawl');

        for (const tab of [page, other]) await expect(tab.locator('html')).toHaveAttribute('data-theme', 'sprawl');
        await expect(other.locator('#favicon')).toHaveAttribute('href', /favicon-sprawl\.svg$/);
    });

    test('a storage cleared in another tab brings this one back to the default theme', async ({ context }) => {
        // localStorage.clear() names no key: the unit tests assume the browser says so, this checks
        // that Chromium does (LUMN-124).
        const [page, other] = await openTwoTabs(context);
        await chooseTheme(page, 'steampunk');
        await expect(other.locator('html')).toHaveAttribute('data-theme', 'steampunk');

        await page.evaluate(() => localStorage.clear());

        await expect(other.locator('html')).toHaveAttribute('data-theme', 'neon-noir');
        await themeButton(other).click();
        await expect(themeList(other, 'neon-noir')).toBeVisible();
    });
});
