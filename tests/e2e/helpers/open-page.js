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
