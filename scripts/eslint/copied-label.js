// The ESLint rule that refuses a text of the site copied into a browser test (LUMN-255): the day the wording changes,
// the test breaks with no defect. eslint.config.js plugs it in; docs/testing/playwright-elements.md tells what
// to write instead.

import { HOLE, shown } from '../../tests/e2e/helpers/labels.js';

/** What finds an element by its text, or holds it to one: the text is their first argument. */
const NAMING_METHODS = new Set([
    'getByAltText',
    'getByLabel',
    'getByPlaceholder',
    'getByText',
    'getByTitle',
    'toContainText',
    'toHaveAccessibleDescription',
    'toHaveAccessibleName',
    'toHaveText',
]);

/** The same, among the options of getByRole() and filter(). */
const NAMING_OPTIONS = new Set(['description', 'hasNotText', 'hasText', 'name']);

/** What stands for what a template of a test fills. */
const FILLED = '\0';

/** The attributes a visitor reads or hears: `button[aria-label="Menu"]` names a button as surely as a role does. */
const TEXT_ATTRIBUTES = ['alt', 'aria-description', 'aria-label', 'placeholder', 'title'];
const IN_A_SELECTOR = new RegExp(`\\[(?:${TEXT_ATTRIBUTES.join('|')})[*^$]?=(["'])(.+?)\\1`, 'g');

const plain = (text) => text.trim().toLowerCase();

/** Whether a node says which element a test is about, alone or in a list of texts. */
function names(node) {
    const { parent } = node;
    switch (parent.type) {
        case 'ArrayExpression':
            return names(parent);
        case 'CallExpression':
            if (parent.callee.property?.name === 'toHaveAttribute') {
                return parent.arguments[1] === node && TEXT_ATTRIBUTES.includes(parent.arguments[0].value);
            }
            return parent.arguments[0] === node && NAMING_METHODS.has(parent.callee.property?.name);
        case 'Property':
            return parent.parent.parent.type === 'CallExpression' && NAMING_OPTIONS.has(parent.key.name);
        default:
            return false;
    }
}

const WORD = /\p{L}{4,}/u;

/** Whether it is a text, its holes filled. One that is all holes would be found everywhere. */
const fills = (text, written) => WORD.test(text.replace(HOLE, '')) && shown(text).test(written.trim());

/** What a copy may be of: the whole of a text, or a part of one long enough to be a word of it. */
function comparisonsFor(written) {
    if (typeof written !== 'string') {
        const pattern = new RegExp(written.pattern, written.flags.replace(/[gy]/g, ''));
        const aWord = WORD.test(written.pattern.replace(/\\./g, ' '));
        return { whole: () => false, part: (text) => aWord && pattern.test(text) };
    }
    return {
        whole: (text) => plain(text) === plain(written) || fills(text, written),
        part: (text) => WORD.test(written) && plain(text).includes(plain(written)),
    };
}

/**
 * The texts of the site a test copies, as the calls that would ask for them.
 *
 * A word that every language writes alike, « LinkedIn », is a name and not a wording: only the whole of a text is then
 * a copy, and only where it names an element. Elsewhere, in a table the test goes through, a part is never one.
 *
 * @param {string | { pattern: string, flags: string }} written
 * @param {boolean} naming whether it names an element
 * @param {Record<string, Map<string, string>>} texts by locale, the source language first
 */
export function callsFor(written, naming, texts) {
    const { whole, part } = comparisonsFor(written);
    const [source] = Object.keys(texts);
    return Object.entries(texts).flatMap(([locale, ofLocale]) =>
        [...ofLocale]
            .filter(([key, text]) => {
                const translated = (matches) => Object.values(texts).some((other) => !matches(other.get(key) ?? ''));
                if (naming && whole(text)) return true;
                if (naming) return locale === source && part(text) && translated(part);
                return /^\p{Lu}|\s/u.test(written) && whole(text) && translated(whole);
            })
            .map(([key]) => `label('${key}'${locale === source ? '' : `, '${locale}'`})`),
    );
}

/**
 * @param {() => Record<string, Map<string, string>>} readTexts called once, by the first file linted
 * @returns {import('eslint').Rule.RuleModule}
 */
export function copiedLabel(readTexts) {
    let texts;
    return {
        meta: {
            type: 'problem',
            messages: { copied: 'A text of the site, copied: its wording may change. Ask the site for it: {{calls}}.' },
        },
        create(context) {
            texts ??= readTexts();
            const check = (node, written) => {
                const attributes = typeof written === 'string' ? [...written.matchAll(IN_A_SELECTOR)] : [];
                const calls = [
                    ...callsFor(written, names(node), texts),
                    ...attributes.flatMap(([, , value]) => callsFor(value, true, texts)),
                ];
                if (calls.length === 0) return;
                // The same words may have several keys: three are enough to find the right one.
                context.report({ node, messageId: 'copied', data: { calls: calls.slice(0, 3).join(' or ') } });
            };
            return {
                Literal(node) {
                    if (node.regex) check(node, node.regex);
                    else if (typeof node.value === 'string') check(node, node.value);
                },
                TemplateLiteral(node) {
                    check(node, node.quasis.map(({ value }) => value.cooked).join(FILLED));
                },
            };
        },
    };
}
