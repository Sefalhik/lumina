import { contrast } from '../../../scripts/palette-contrast.js';

/** WCAG 2.1, 1.4.11: what a state of a control needs against the colours that touch it. */
const ENOUGH = 3;

/** Two pixels, less the half one that a ring drawn between two pixels of a dense screen lets fade. */
const THICK = 1.5;

/** How far the ring is looked for, in CSS pixels: around the element, and inside its edge. */
const AROUND = 14;
const WITHIN = 6;

/** A pixel this close to the ring's colour belongs to the ring: scanlines and rain are drawn over it. */
const SAME = 40 / 255;

/**
 * Walks the keyboard through one element of each kind — same tag, same classes, same drawing: the 24 languages
 * are one kind — and measures the ring of each on the pixels drawn, on its four sides.
 *
 * Pixels, not computed styles: the ring was always in the styles, and nobody saw it (LUMN-27).
 *
 * In the order of the page, opening each menu it meets: its entries come next, and it closes once they are left.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} within  the part of the page to walk through: a screenshot each, and a slow machine counts them
 * @returns {Promise<{ seen: string[], faults: string[] }>} the elements measured, and what is wrong with their rings
 */
export async function walkTheRings(page, within = 'body') {
    const count = await page.evaluate((part) => {
        const kinds = new Set();
        for (const element of document
            .querySelector(part)
            .querySelectorAll('a[href], button, input, select, textarea')) {
            // Two buttons drawn alike open two menus, and each has its entries.
            const kind = `${element.tagName} ${element.className} ${element.getAttribute('aria-controls')}`;
            if (kinds.has(kind)) continue;
            element.dataset.focusKind = String(kinds.size);
            kinds.add(kind);
        }
        return kinds.size;
    }, within);

    const seen = [];
    const faults = [];
    for (let kind = 0; kind < count; kind++) {
        // eslint-disable-next-line no-restricted-syntax -- the mark set just above, on one element of each look
        const element = page.locator(`[data-focus-kind="${kind}"]`);
        if (!(await element.isVisible())) continue;

        const name = await element.evaluate((node) => {
            const shown = node.cloneNode(true);
            shown.querySelectorAll('.sr-only').forEach((said) => said.remove());
            return (node.name || shown.textContent || node.getAttribute('aria-label') || '')
                .replace(/\s+/g, ' ')
                .trim();
        });
        seen.push(name);
        for (const [side, fault] of Object.entries(await faultsAround(page, element))) {
            if (fault !== null) faults.push(`${name}, ${side}: ${fault}`);
        }
        if ((await element.getAttribute('aria-expanded')) === 'false') await page.keyboard.press('Enter');
    }
    return { seen, faults };
}

async function faultsAround(page, element) {
    // As from the keyboard: with no click before it, a browser takes a focus given by a script for one.
    await element.focus();
    const { box, colour, density } = await element.evaluate(async (node) => {
        // Away from the edges of the window: a focus scrolls no further than the element, and its ring is around it.
        node.scrollIntoView({ block: 'center', behavior: 'instant' });
        await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})));

        const { x, y, width, height } = node.getBoundingClientRect();
        const canvas = new OffscreenCanvas(1, 1).getContext('2d');
        canvas.fillStyle = getComputedStyle(node).outlineColor;
        canvas.fillRect(0, 0, 1, 1);
        return {
            box: { x, y, width, height },
            colour: [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3),
            density: window.devicePixelRatio,
        };
    });
    const screenshot = await page.screenshot({
        clip: {
            x: Math.floor(box.x) - AROUND,
            y: Math.floor(box.y) - AROUND,
            width: Math.ceil(box.width) + 2 * AROUND,
            height: Math.ceil(box.height) + 2 * AROUND,
        },
    });
    const ring = colour.map((channel) => channel / 255);
    // Safari's profile has a screen of double density: two pixels drawn for one of the page.
    const lines = await linesInwards(page, screenshot.toString('base64'), (AROUND + WITHIN) * density);
    return Object.fromEntries(Object.entries(lines).map(([side, line]) => [side, faultOf(line, ring, density)]));
}

/** The pixels met when entering the element by the middle of each side, from outside its ring. */
function linesInwards(page, screenshot, length) {
    return page.evaluate(
        async ({ data, steps }) => {
            const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
            const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
            const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
            canvas.drawImage(image, 0, 0);

            const [middle, centre] = [Math.floor(image.width / 2), Math.floor(image.height / 2)];
            const line = (pixelAt) =>
                Array.from({ length: steps }, (_, step) =>
                    [...canvas.getImageData(...pixelAt(step), 1, 1).data].slice(0, 3).map((channel) => channel / 255),
                );
            return {
                top: line((step) => [middle, step]),
                bottom: line((step) => [middle, image.height - 1 - step]),
                left: line((step) => [step, centre]),
                right: line((step) => [image.width - 1 - step, centre]),
            };
        },
        { data: screenshot, steps: length },
    );
}

/**
 * What is wrong with a ring, on one line of pixels going from the outside of the element to its inside.
 *
 * @param {import('../../../scripts/palette-contrast.js').Rgb[]} line
 * @param {import('../../../scripts/palette-contrast.js').Rgb} ring  its colour, as the styles announce it
 * @param {number} density  pixels drawn for one of the page
 * @returns {string|null} null when nothing is
 */
export function faultOf(line, ring, density) {
    const drawn = line.map((pixel) => pixel.every((channel, index) => Math.abs(channel - ring[index]) <= SAME));
    const start = drawn.indexOf(true);
    if (start === -1) return 'no ring';

    const end = drawn.indexOf(false, start);
    if (end === -1) return 'a ring with no end';

    const thickness = (end - start) / density;
    if (thickness < THICK) return `${thickness} px thick`;

    // Two pixels away, past the one a fraction of a pixel may have blended.
    for (const [where, pixel] of [
        ['outside', line[start - 2]],
        ['inside', line[end + 1]],
    ]) {
        if (pixel === undefined) return `nothing to compare it with ${where}`;
        const ratio = contrast(ring, pixel);
        if (ratio < ENOUGH) return `${ratio.toFixed(1)}:1 ${where}`;
    }
    return null;
}
