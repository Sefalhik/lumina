import { test, expect } from './helpers/test.js';
import { label } from './helpers/labels.js';
import { chooseLanguage, languageButton, languageList } from './helpers/header.js';
import { openTwoTabs } from './helpers/open-page.js';

test.describe('LanguageSwitcher', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        await page.goto('/fr/');
    });

    const langOptions = (page) => languageList(page).getByRole('option');

    test('displays the current locale flag and code in the trigger button', async ({ page }) => {
        const button = languageButton(page);
        await expect(button).toContainText('FR');
        await expect(button).toContainText('🇫🇷');
    });

    test('filter reduces the visible options', async ({ page }) => {
        await languageButton(page).click();

        await expect(langOptions(page)).toHaveCount(24);

        await page.getByPlaceholder(label('js.language_switcher.filter_placeholder')).fill('deu');

        await expect(langOptions(page)).toHaveCount(1);
        await expect(langOptions(page)).toContainText('Deutsch');
    });

    test('shows a no-results message when the filter matches nothing', async ({ page }) => {
        await languageButton(page).click();
        await page.getByPlaceholder(label('js.language_switcher.filter_placeholder')).fill('zzz');

        await expect(langOptions(page)).toHaveCount(0);
        await expect(languageList(page)).toContainText(label('js.language_switcher.no_results'));
    });

    test('marks the current locale as selected', async ({ page }) => {
        await languageButton(page).click();

        const currentOption = page.getByRole('option', { name: /Français/ });
        await expect(currentOption).toHaveAttribute('aria-selected', 'true');
        await expect(currentOption).toContainText('✓');
    });

    test('switching locale reloads the page with the correct html[lang]', async ({ page }) => {
        await chooseLanguage(page, 'Deutsch');

        await expect(page.locator('html')).toHaveAttribute('lang', 'de');
        await expect(page).toHaveURL(/\/de\//);
    });

    test('switching locale preserves the current sub-path', async ({ page }) => {
        await page.goto('/fr/cv');
        await chooseLanguage(page, 'English');

        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page).toHaveURL(/\/en\/cv/);
    });
});

test.describe('LanguageSwitcher — cross-tab sync', () => {
    test('locale change propagates to another open tab', async ({ context }) => {
        const [page, other] = await openTwoTabs(context);

        await chooseLanguage(page, 'Deutsch');

        await expect(other).toHaveURL(/\/de\//);
        await expect(other.locator('html')).toHaveAttribute('lang', 'de');
    });

    test('other tab navigates to the equivalent sub-path in the new locale', async ({ context }) => {
        const [page, other] = await openTwoTabs(context, '/fr/cv');

        await chooseLanguage(page, 'English');

        await expect(other).toHaveURL(/\/en\/cv/);
        await expect(other.locator('html')).toHaveAttribute('lang', 'en');
    });
});
