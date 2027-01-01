import { expect } from '@playwright/test';
import { pageReady } from './ready.js';
import { root } from './unnamed.js';

/**
 * What a visitor brings with them, before any page opens: the boot sequence seen, and the choices they made before. Said
 * for a page, or for every tab of a browser.
 *
 * @param {import('@playwright/test').Page | import('@playwright/test').BrowserContext} visitor
 * @param {{ theme?: string | null, motion?: 'on' | 'off' | null, boot?: boolean }} [memories]
 *        null for a choice never made; `boot` lets the sequence play
 */
export const arrive = (visitor, { theme = null, motion = null, boot = false } = {}) =>
    visitor.addInitScript(
        ([chosenTheme, chosenMotion, seen]) => {
            if (seen) sessionStorage.setItem('boot_sequence_played', '1');
            if (chosenTheme !== null) localStorage.setItem('theme', chosenTheme);
            if (chosenMotion !== null) localStorage.setItem('motion', chosenMotion);
        },
        [theme, motion, !boot],
    );

/**
 * Opens a page as a visitor comes back to it: their theme and their choice on animations kept, the boot sequence seen.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} path
 * @param {{ theme?: string, motion?: 'on' | 'off' | null, boot?: boolean }} [visitor]
 *        without a choice on animations, the system decides; `boot` lets the sequence play
 */
export async function openPage(page, path, { theme = 'sprawl', motion = null, boot = false } = {}) {
    await arrive(page, { theme, motion, boot });
    await page.goto(path);
    await expect(root(page)).toHaveAttribute('data-theme', theme);
    await pageReady(page);
}

/**
 * Two tabs of one browser, the boot sequence seen: what is chosen in the first reaches the second, which follows from its
 * islands — they are mounted, or it would hear nothing.
 *
 * @param {import('@playwright/test').BrowserContext} context
 * @param {string} [other] where the second tab is
 * @returns {Promise<import('@playwright/test').Page[]>}
 */
export async function openTwoTabs(context, other = '/fr/') {
    await arrive(context);
    const tabs = [await context.newPage(), await context.newPage()];
    await tabs[0].goto('/fr/');
    await tabs[1].goto(other);
    await pageReady(tabs[1]);
    return tabs;
}
