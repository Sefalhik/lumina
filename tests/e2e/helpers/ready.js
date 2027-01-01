/**
 * When a page has done everything it does on its own (LUMN-180): a test that says "nothing moves" or "nothing was
 * asked" says nothing before that, and passes on a slow machine for having looked too soon.
 *
 * Never a duration, nor a silent network: Playwright advises against both. What the page itself shows.
 */

/** The islands every page mounts where Blade left their element; each one fills it. The boot sequence is not one. */
export const ISLANDS = ['dead-channel', 'language-switcher', 'motion-toggle', 'theme-switcher', 'skills-editor'];

/**
 * The page is loaded, the fonts it uses included, and its islands are mounted.
 *
 * @param {import('@playwright/test').Page} page
 */
export async function pageReady(page) {
    await page.waitForFunction(
        (ids) =>
            document.readyState === 'complete' &&
            ids
                .map((id) => document.getElementById(id))
                .every((island) => island === null || island.childElementCount > 0),
        ISLANDS,
    );
}
