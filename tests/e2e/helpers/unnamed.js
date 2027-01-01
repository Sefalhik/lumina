/**
 * What no role and no name can find, in one place (LUMN-109): what the page itself carries, what is drawn for the eye
 * alone, what is written for a machine. Everything else is found as a visitor perceives it, by its role and its name.
 *
 * Each selector says why it is here. One that could be a role is a fault of the page more often than of the test: a screen
 * reader cannot find that element either.
 */

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

/** The page as a whole: its language, its theme, whether it moves. @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- <html> has no role, and carries the state of the whole page
export const root = (page) => page.locator('html');

/** @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- <body> has no role; the boot sequence marks it while it plays
export const body = (page) => page.locator('body');

/** The drawing of the tab. @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- in the head, where nothing has a role
export const favicon = (page) => page.locator('#favicon');

/**
 * The links a page gives to search engines: in the head, where nothing has a role.
 *
 * @param {Page} page
 * @param {'canonical' | 'alternate'} rel
 * @param {string} [language] of an alternate
 * @returns {Locator}
 */
export const headLinks = (page, rel, language) =>
    // eslint-disable-next-line no-restricted-syntax -- in the head, where nothing has a role
    page.locator(`head link[rel="${rel}"]${language === undefined ? '' : `[hreflang="${language}"]`}`);

/** The snow of the dead channel. It counts the frames it has drawn. @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- a drawing, hidden from a screen reader
export const snow = (page) => page.locator('canvas.dead-channel');

/** The boot sequence, over the whole page. @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- a show for the eye, hidden from a screen reader
export const bootSequence = (page) => page.locator('.boot-overlay');

/** @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- drawn in the boot sequence, hidden with it
export const bootCursor = (page) => page.locator('.boot-cursor');

/** A line of the boot sequence, by what it says. @param {Page} page @param {string} text @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- lines of a show, hidden with it: none is a paragraph nor a list
export const bootLine = (page, text) => page.locator('.boot-line', { hasText: text });

/** The panel the menu opens under 1024 pixels. What it holds has roles, and is found by them. @param {Page} page */
// eslint-disable-next-line playwright/no-raw-locators -- a box that opens: its button has the name, not the box
export const menuPanel = (page) => page.locator('[data-header-menu]');

/** The career drawn as the map of a line, on a desk. @param {Page} page @returns {Locator} */
// eslint-disable-next-line playwright/no-raw-locators -- a double for the eye and the mouse: a screen reader has the list
export const cvMap = (page) => page.locator('.cv-map');

/** A station of that map, where it is pressed. @param {Page} page @param {string} slug of its position @returns {Locator} */
// eslint-disable-next-line no-restricted-syntax -- drawn in the map, hidden from a screen reader with it
export const station = (page, slug) => cvMap(page).locator(`[data-station="${slug}"] circle`);

/**
 * The place an address of the page leads to. Its id is what the address says, and what is tested.
 *
 * @param {Page} page
 * @param {string} address « #a-position »
 * @returns {Locator}
 */
// eslint-disable-next-line no-restricted-syntax -- the id is the question: does this address lead here
export const placeOf = (page, address) => page.locator(address);

/**
 * The entry of a list of contents that is marked as being read.
 *
 * @param {Locator} contents
 * @returns {Locator}
 */
// eslint-disable-next-line playwright/no-raw-locators -- getByRole() has no filter for aria-current, and which one it is, is the question
export const entryBeingRead = (contents) => contents.locator('[aria-current="location"]');

/**
 * A menu, by the panel it opens: whichever it is, its name is not known.
 *
 * @param {Page} page
 * @param {string} panelId
 * @returns {{ button: Locator, panel: Locator }}
 */
export const menuOf = (page, panelId) => ({
    // eslint-disable-next-line no-restricted-syntax -- found by its role already: this is how to come back to it
    button: page.locator(`[aria-controls="${panelId}"]`),
    // eslint-disable-next-line no-restricted-syntax -- a box that opens: its button has the name, not the box
    panel: page.locator(`#${panelId}`),
});
