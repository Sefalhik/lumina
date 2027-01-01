import { expect } from '@playwright/test';
import { label } from './labels.js';

/**
 * The header as a visitor works it: what it holds is found by its role and its name, in one place (LUMN-255). The
 * pages are in French unless a test says otherwise.
 */

/** @param {import('@playwright/test').Page} page */
export const languageButton = (page) => page.getByRole('button', { name: label('js.language_switcher.aria_label') });

/** @param {import('@playwright/test').Page} page */
export const languageList = (page) => page.getByRole('list', { name: label('js.language_switcher.aria_label') });

/** @param {import('@playwright/test').Page} page */
export const themeButton = (page) => page.getByRole('button', { name: label('js.theme_switcher.aria_label') });

/** @param {import('@playwright/test').Page} page */
export const themeList = (page) => page.getByRole('list', { name: label('js.theme_switcher.aria_label') });

/** The lists that unfold from the header, each with its button. */
const LISTS = { languages: [languageButton, languageList], themes: [themeButton, themeList] };

/**
 * Unfolds a list as a visitor does: on a phone, its button is in the menu.
 *
 * @param {import('@playwright/test').Page} page
 * @param {'languages' | 'themes'} which
 * @returns {Promise<import('@playwright/test').Locator>} the list, shown
 */
export async function unfold(page, which) {
    const [button, list] = LISTS[which];
    if (page.viewportSize().width < 1024) await menuButton(page).click();
    await button(page).click();
    await expect(list(page)).toBeVisible();
    return list(page);
}

/** The button that opens the menu, on a phone. */
export const menuButton = (page, locale = 'fr') =>
    page.getByRole('button', { name: label('nav.menu', locale), exact: true });

/** The button of the account, beside the switchers on a desk: it shows a name. @param {import('@playwright/test').Page} page */
export const accountButton = (page) => page.getByRole('banner').getByRole('button', { name: 'E2E Admin' });

/** The switch that stops the animations: on every page, outside the menu. @param {import('@playwright/test').Page} page */
export const motionSwitch = (page, locale = 'fr') =>
    page.getByRole('button', { name: label('js.motion_toggle.label', locale), exact: true });

/** The contact links, in the footer. @param {import('@playwright/test').Page} page */
export const contacts = (page) => page.getByRole('navigation', { name: label('footer.contact_label') });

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
 * A theme of the list, once it is open.
 *
 * @param {import('@playwright/test').Page} page
 * @param {'sprawl' | 'steampunk' | 'neon-noir'} theme
 */
export const themeChoice = (page, theme) =>
    themeList(page).getByRole('button', { name: label(`js.theme_switcher.themes.${theme}.label`) });

/** @param {import('@playwright/test').Page} page @param {'sprawl' | 'steampunk' | 'neon-noir'} theme */
export async function chooseTheme(page, theme) {
    await themeButton(page).click();
    await themeChoice(page, theme).click();
}
