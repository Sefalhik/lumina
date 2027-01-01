import { LOCALES } from '../../resources/js/utils/language-switcher.js';
import { test, expect } from './helpers/test.js';
import { root } from './helpers/unnamed.js';
import { label } from './helpers/labels.js';
import { chooseLanguage, languageButton, languageList } from './helpers/header.js';
import { arrive, openTwoTabs } from './helpers/open-page.js';

test.describe('LanguageSwitcher', () => {
    test.beforeEach(async ({ page }) => {
        await arrive(page);
        await page.goto('/fr/');
    });

    const langOptions = (page) => languageList(page).getByRole('link');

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
        await expect(page.getByRole('status')).toHaveText(label('js.language_switcher.no_results'));
    });

    test('marks the current locale, and no other', async ({ page }) => {
        await languageButton(page).click();

        const french = langOptions(page).filter({ hasText: LOCALES.find(({ code }) => code === 'fr').name });
        await expect(french).toHaveAttribute('aria-current', 'true');
        await expect(french).toContainText('✓');
        await expect(langOptions(page).filter({ hasText: '✓' })).toHaveCount(1);
    });

    test('switching locale reloads the page with the correct html[lang]', async ({ page }) => {
        await chooseLanguage(page, 'Deutsch');

        await expect(root(page)).toHaveAttribute('lang', 'de');
        await expect(page).toHaveURL(/\/de\//);
    });

    test('switching locale preserves the current sub-path', async ({ page }) => {
        await page.goto('/fr/cv');
        await chooseLanguage(page, 'English');

        await expect(root(page)).toHaveAttribute('lang', 'en');
        await expect(page).toHaveURL(/\/en\/cv/);
    });
});

test.describe('LanguageSwitcher — cross-tab sync', () => {
    test('locale change propagates to another open tab', async ({ context }) => {
        const [page, other] = await openTwoTabs(context);

        await chooseLanguage(page, 'Deutsch');

        await expect(other).toHaveURL(/\/de\//);
        await expect(root(other)).toHaveAttribute('lang', 'de');
    });

    test('other tab navigates to the equivalent sub-path in the new locale', async ({ context }) => {
        const [page, other] = await openTwoTabs(context, '/fr/cv');

        await chooseLanguage(page, 'English');

        await expect(other).toHaveURL(/\/en\/cv/);
        await expect(root(other)).toHaveAttribute('lang', 'en');
    });
});
