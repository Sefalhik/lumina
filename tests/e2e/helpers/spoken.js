/**
 * What a page gives a screen reader to say, and the symbols among it (LUMN-253).
 */

/**
 * No list of the symbols known today: whatever is neither a letter, a figure nor the punctuation of a sentence. A pair
 * of strokes or of colons is drawn, never written.
 */
const SYMBOL = /\/\/|::|[^\p{L}\p{M}\p{N}\p{Z}\s.,;:!?…'’"“”„«»()/&@%°+#№©–—-]/gu;

/** @param {string} text @returns {string[]} */
export const symbolsIn = (text) => text.match(SYMBOL) ?? [];

/** Said by their name alone: whatever is drawn inside them is replaced by it. */
const SAID_BY_NAME = ['button', 'checkbox', 'heading', 'link'];

/** Where a symbol is what is meant, not decoration. */
const MEANT_AS_WRITTEN = ['code'];

/** Of a field, its name: what was typed or chosen in it is not ours to judge, the sign of a skill among others. */
const FIELDS = ['textbox', 'searchbox', 'combobox'];

/**
 * Every text of a page, in the order it is read.
 *
 * @param {object | string} node  of `page.ariaSnapshotJSON()`
 * @returns {string[]}
 */
export function textsSaid(node) {
    if (typeof node === 'string') return [node];
    const { role, name = '', text = '', children = [] } = node;
    if (MEANT_AS_WRITTEN.includes(role)) return [];
    if (FIELDS.includes(role) || (name !== '' && SAID_BY_NAME.includes(role))) return [name];
    return [name, text, ...children.flatMap(textsSaid)].filter((said) => said !== '');
}

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ said: string[], symbols: string[] }>} what is said, and each text of it that holds a symbol
 */
export async function listenTo(page) {
    const said = (await page.ariaSnapshotJSON()).flatMap(textsSaid);
    return { said, symbols: said.filter((text) => symbolsIn(text).length > 0) };
}

/** A word of five letters or more: in capitals, a voice that does not know it spells it. */
const SHOUTED = /(?<!\p{L})(?![BCDFGHJKLMNPQRSTVWXZ]+(?!\p{L}))\p{Lu}{5,}(?!\p{L})/gu;

/** The acronyms of the skills that are said well as they are, heard on 2026-12-31. */
const ACRONYMS = ['OWASP', 'SOLID'];

const collapsed = (text) => text.replace(/\s+/g, ' ').trim();

/**
 * What would be said wrong of a text, between the page as it is written and the voice (LUMN-254). The browser stands in
 * the middle: it hands over what the stylesheet draws, capitals included.
 *
 * @param {{ written: string | null, handed: string }} text  null when a stylesheet wrote it
 * @returns {string[]} in words; nothing when it is right
 */
export function faultsOf({ written, handed }) {
    const said = collapsed(handed);
    const faults = [];
    if (written !== null && !collapsed(written).includes(said)) faults.push(`changed by the style: ${said}`);
    if (/^[\p{P}\p{S}]+$/u.test(said)) faults.push(`punctuation alone: ${said}`);
    else faults.push(...symbolsIn(said).map((symbol) => `a symbol: ${symbol}`));
    // « 11/2016 » is « onze 2016èmes » (LUMN-257): a date is said in words.
    if (/\d\s*\/\s*\d/.test(said)) faults.push(`read as a fraction: ${said}`);
    const words = (said.match(SHOUTED) ?? []).filter((word) => !ACRONYMS.includes(word));
    if (words.length > 0 && faults.length === 0) faults.push(`in capitals: ${words.join(', ')}`);
    return faults;
}

/**
 * The texts said twice in a row: a copy made for an effect, or the text for the ear beside a drawn one left unhidden.
 *
 * @param {string[]} texts  in the order they are read
 * @returns {string[]}
 */
export const repeatsIn = (texts) =>
    texts
        .map(collapsed)
        .filter((text) => text !== '')
        .filter((text, index, said) => text === said[index - 1])
        .map((text) => `twice in a row: ${text}`);

/**
 * Every text the browser hands to a screen reader, beside the one the page holds. Playwright's own snapshot reads the
 * page, and saw nothing wrong with the capitals: this asks the browser. Chromium alone answers.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ written: string | null, handed: string }[]>}
 */
export async function textsHandedOver(page) {
    const browser = await page.context().newCDPSession(page);
    const written = new Map();
    const read = ({ nodeType, backendNodeId, nodeValue, children = [] }) => {
        if (nodeType === 3) written.set(backendNodeId, nodeValue);
        children.forEach(read);
    };
    read((await browser.send('DOM.getDocument', { depth: -1 })).root);

    const { nodes } = await browser.send('Accessibility.getFullAXTree');
    await browser.detach();
    const byId = new Map(nodes.map((node) => [node.nodeId, node]));
    const inCode = (node) => node !== undefined && (node.role?.value === 'code' || inCode(byId.get(node.parentId)));

    return nodes
        .filter((node) => node.role?.value === 'StaticText' && !inCode(node))
        .map((node) => ({ written: written.get(node.backendDOMNodeId) ?? null, handed: node.name.value }));
}

/**
 * Every name the page gives apart from its texts — an `aria-label`, an `alt`, a `title`. A form's own signs aside.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<string[]>}
 */
export const namesGiven = (page) =>
    page.evaluate(() =>
        ['aria-label', 'alt', 'title', 'aria-description', 'placeholder'].flatMap((attribute) =>
            [...document.body.querySelectorAll(`[${attribute}]`)]
                .filter((element) => element.closest('[aria-hidden="true"]') === null)
                .map((element) => element.getAttribute(attribute))
                .filter((name) => name.trim() !== ''),
        ),
    );

/**
 * The texts for the ear that do not lie over the drawn text they replace, or that lie over their neighbours too, one
 * pixel of rounding aside (LUMN-256). A screen reader frames the box of what it reads: one set beside the text frames
 * nothing.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ over: string[], aside: string[] }>}
 */
export async function placesOfTheSaid(page) {
    return page.evaluate(() => {
        const places = { over: [], aside: [] };
        for (const said of document.querySelectorAll('.said')) {
            const drawn = said.parentElement.querySelector('[aria-hidden="true"]');
            // Put away with the menu that holds it, or out of the screen until the keyboard reaches it.
            if (!drawn.checkVisibility() || said.closest('.skip-link')) continue;
            const [box, text] = [said.getBoundingClientRect(), drawn.getBoundingClientRect()];
            const covers =
                box.left <= text.left + 1 &&
                box.right >= text.right - 1 &&
                box.top <= text.top + 1 &&
                box.bottom >= text.bottom - 1;
            // With other words beside it, it frames its own and not theirs.
            const alone = [...said.parentElement.parentElement.childNodes].every(
                (node) => node === said.parentElement || node.ariaHidden === 'true' || node.textContent.trim() === '',
            );
            const spills = !alone && (box.left < text.left - 1 || box.right > text.right + 1);
            places[covers && !spills ? 'over' : 'aside'].push(said.textContent.trim());
        }
        return places;
    });
}
