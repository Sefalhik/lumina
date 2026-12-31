import { expect } from '@playwright/test';
import { pageReady } from './ready.js';

/**
 * Opens a page as a visitor comes back to it: their theme and their choice on animations kept, the boot sequence seen.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} path
 * @param {{ theme?: string, motion?: 'on' | 'off' | null, boot?: boolean }} [visitor]
 *        without a choice on animations, the system decides; `boot` lets the sequence play
 */
export async function openPage(page, path, { theme = 'sprawl', motion = null, boot = false } = {}) {
    await page.addInitScript(
        ([chosenTheme, chosenMotion, skipBoot]) => {
            if (skipBoot) sessionStorage.setItem('boot_sequence_played', '1');
            localStorage.setItem('theme', chosenTheme);
            if (chosenMotion !== null) localStorage.setItem('motion', chosenMotion);
        },
        [theme, motion, !boot],
    );
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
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
    await context.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
    const tabs = [await context.newPage(), await context.newPage()];
    await tabs[0].goto('/fr/');
    await tabs[1].goto(other);
    await pageReady(tabs[1]);
    return tabs;
}
