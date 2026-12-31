import { label } from './labels.js';

/**
 * The header as a visitor works it: what it holds is found by its role and its name, in one place (LUMN-255). The
 * pages are in French unless a test says otherwise.
 */

/** @param {import('@playwright/test').Page} page */
export const languageButton = (page) => page.getByRole('button', { name: label('js.language_switcher.aria_label') });

/** @param {import('@playwright/test').Page} page */
export const languageList = (page) => page.getByRole('listbox', { name: label('js.language_switcher.aria_label') });

/** @param {import('@playwright/test').Page} page */
export const themeButton = (page) => page.getByRole('button', { name: label('js.theme_switcher.aria_label') });

/**
 * Named after the theme it says is in use: to find it is to check it.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} current
 */
export const themeList = (page, current) =>
    page.getByRole('listbox', { name: label('js.theme_switcher.current_aria', 'fr', { theme: current }), exact: true });

/** The button that opens the menu, on a phone. */
export const menuButton = (page, locale = 'fr') =>
    page.getByRole('button', { name: label('nav.menu', locale), exact: true });

/** The links of the site: beside the logo, or in the menu once it is open. The one that is hidden has no role. */
export const mainNavigation = (page, locale = 'fr') =>
    page.getByRole('navigation', { name: label('nav.main_label', locale) });

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} language as it calls itself: « Deutsch »
 */
export async function chooseLanguage(page, language) {
    await languageButton(page).click();
    await languageList(page).getByRole('link', { name: language }).click();
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {'sprawl' | 'steampunk' | 'neon-noir'} theme
 */
export async function chooseTheme(page, theme) {
    await themeButton(page).click();
    await page
        .getByRole('option', { name: label(`js.theme_switcher.themes.${theme}.label`) })
        .getByRole('button')
        .click();
}
