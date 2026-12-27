import { test, expect } from './helpers/test.js';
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
        await page.getByRole('button', { name: 'Changer de thème' }).click();
        await page.getByRole('option', { name: /steam/i }).locator('button').click();

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'steampunk');
    });

    test('switches to sprawl and updates favicon href', async ({ page }) => {
        await page.getByRole('button', { name: 'Changer de thème' }).click();
        await page.getByRole('option', { name: /sprawl/i }).locator('button').click();

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'sprawl');
        await expect(page.locator('#favicon')).toHaveAttribute('href', /favicon-sprawl\.svg$/);
    });

    test('persists theme across page reload', async ({ page }) => {
        await page.getByRole('button', { name: 'Changer de thème' }).click();
        await page.getByRole('option', { name: /steam/i }).locator('button').click();
        await page.reload();

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'steampunk');
    });
});

test.describe('ThemeSwitcher — cross-tab sync', () => {
    test('theme change propagates to another open tab', async ({ context }) => {
        await context.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));

        const page1 = await context.newPage();
        const page2 = await context.newPage();

        await page1.goto('/fr/');
        // Start both tabs from the default theme with no stored value.
        await page1.evaluate(() => localStorage.removeItem('theme'));
        await page1.reload();
        await page2.goto('/fr/');

        await expect(page1.locator('html')).toHaveAttribute('data-theme', 'neon-noir');
        await expect(page2.locator('html')).toHaveAttribute('data-theme', 'neon-noir');
        await pageReady(page2);

        await page1.getByRole('button', { name: 'Changer de thème' }).click();
        await page1.getByRole('option', { name: /sprawl/i }).locator('button').click();

        await expect(page1.locator('html')).toHaveAttribute('data-theme', 'sprawl');
        await expect(page2.locator('html')).toHaveAttribute('data-theme', 'sprawl');
    });

    test('a storage cleared in another tab brings this one back to the default theme', async ({ context }) => {
        // localStorage.clear() names no key: the unit tests assume the browser says so, this checks
        // that Chromium does (LUMN-124).
        await context.addInitScript(() => {
            sessionStorage.setItem('boot_sequence_played', '1');
        });
        const page1 = await context.newPage();
        const page2 = await context.newPage();
        await page1.goto('/fr/');
        await page1.evaluate(() => localStorage.setItem('theme', 'steampunk'));
        await page2.goto('/fr/');
        await expect(page2.locator('html')).toHaveAttribute('data-theme', 'steampunk');
        await pageReady(page2);

        await page1.evaluate(() => localStorage.clear());

        await expect(page2.locator('html')).toHaveAttribute('data-theme', 'neon-noir');
        // The switcher's list is closed, out of the accessibility tree: its label is read as written.
        await expect(page2.locator('#theme-switcher [role="listbox"]')).toHaveAttribute(
            'aria-label',
            'Thème actuel : neon-noir',
        );
    });

    test('favicon updates in the other tab when theme changes', async ({ context }) => {
        await context.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));

        const page1 = await context.newPage();
        const page2 = await context.newPage();

        await page1.goto('/fr/');
        await page2.goto('/fr/');
        // It follows the other tab from its island: mounted, or it hears nothing.
        await pageReady(page2);

        await page1.getByRole('button', { name: 'Changer de thème' }).click();
        await page1.getByRole('option', { name: /steam/i }).locator('button').click();

        await expect(page2.locator('#favicon')).toHaveAttribute('href', /favicon-steampunk\.svg$/);
    });
});
