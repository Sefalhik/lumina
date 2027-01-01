import { expect } from '@playwright/test';
import { drawn } from './time.js';
import { root } from './unnamed.js';

/** Past the tolerance of the marking (resources/js/utils/section-spy.js), short of the next section. */
const INSIDE = 10;

/**
 * Reaches an entry of the contents as the keyboard does, then chooses it.
 *
 * A page that glided towards the entry would lose Enter, on a slow machine only (LUMN-246). So the rule itself is
 * asked of the browser, never the race: once the entry has the focus, the page does not glide.
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} entry  below the screen, or nothing would have moved
 */
export async function chooseByKeyboard(page, entry) {
    await expect(entry).not.toBeInViewport();
    await entry.focus();
    await expect(root(page)).toHaveCSS('scroll-behavior', 'auto');
    await expect(entry).toBeInViewport();
    await entry.press('Enter');
}

/**
 * Scrolls through the sections, and checks at each stop that the one being read is marked, alone: where a section
 * begins, and just before it ends — the two places where the mark could be a neighbour's.
 *
 * Stops, not steps of forty pixels: each costs two frames, and three hundred of them took a slow machine past the time
 * a test has (LUMN-180).
 *
 * @param {import('@playwright/test').Page} page
 * @param {string[]} ids      the sections, in the order of the page
 * @param {() => Promise<unknown>} marked  what is marked now
 * @param {(id: string) => unknown} alone  what `marked` answers when this section is, and nothing else
 */
export async function readThrough(page, ids, marked, alone) {
    const stops = await page.evaluate(
        ({ sections, inside }) => {
            const last = document.documentElement.scrollHeight - window.innerHeight;
            const found = sections.flatMap((id) => {
                const section = document.getElementById(id);
                section.scrollIntoView({ behavior: 'instant', block: 'start' });
                const start = window.scrollY;
                const end = start + section.getBoundingClientRect().height;
                const within = [start + inside, end - inside].filter((y) => y < last - inside);
                // Near the bottom of the page, a section may have a few pixels of its own, no more: half-way there.
                if (within.length === 0 && start < last) within.push((start + last) / 2);
                return within.map((y) => ({ id, y }));
            });
            // Where the page can scroll no further, the last section is the one read.
            return [...found, { id: sections.at(-1), y: last }];
        },
        { sections: ids, inside: INSIDE },
    );
    expect([...new Set(stops.map(({ id }) => id))]).toEqual(ids);

    for (const { id, y } of stops) {
        await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
        // The same section is often expected twice in a row: looked at too soon, the mark of the last stop would do.
        await drawn(page);
        expect(await marked(), `at ${Math.round(y)} pixels`).toEqual(alone(id));
    }
}
