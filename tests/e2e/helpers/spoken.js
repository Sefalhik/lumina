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

/** Where a symbol is what is meant, not decoration: a sign to choose from a list, a word of code. */
const MEANT_AS_WRITTEN = ['option', 'code'];

/**
 * Every text of a page, in the order it is read. Of a field, its name: what was typed in it is not ours to judge.
 *
 * @param {object | string} node  of `page.ariaSnapshotJSON()`
 * @returns {string[]}
 */
export function textsSaid(node) {
    if (typeof node === 'string') return [node];
    const { role, name = '', text = '', children = [] } = node;
    if (MEANT_AS_WRITTEN.includes(role)) return [];
    if (role === 'textbox' || (name !== '' && SAID_BY_NAME.includes(role))) return [name];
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
