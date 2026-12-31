import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPOSITORY = fileURLToPath(new URL('../../../', import.meta.url));

/** The prefix of the texts of the islands, which are in files of their own. */
const ISLANDS = 'js.';

/** What a text leaves to fill: `:email` in PHP, `{theme}` in an island. */
export const HOLE = /:[a-z_]+|\{\w+\}/g;

const files = new Map();

/** The texts of a file, read once. PHP reads its own: another reader would have its own idea of a quote. */
function textsOf(path) {
    if (!files.has(path)) {
        if (!existsSync(path)) throw new Error(`No such file of texts: ${path}`);
        const json = path.endsWith('.json')
            ? readFileSync(path, 'utf8')
            : execFileSync('php', ['-r', 'echo json_encode(require $argv[1]);', path], {
                  stdio: 'pipe',
              });
        files.set(path, JSON.parse(json));
    }
    return files.get(path);
}

/** The text of a key, its holes as they are. */
function textOf(key, locale, root) {
    const island = key.startsWith(ISLANDS);
    const [file, ...rest] = key.split('.');
    const texts = textsOf(island ? `${root}/resources/js/i18n/${locale}.json` : `${root}/lang/${locale}/${file}.php`);
    const text = rest.reduce((group, name) => (Object.hasOwn(Object(group), name) ? group[name] : undefined), texts);
    if (typeof text !== 'string' || text === '') throw new Error(`No text is called "${key}" in ${locale}.`);
    return text;
}

/**
 * What a text shows once its holes are filled, with anything.
 *
 * @param {string} text
 * @returns {RegExp}
 */
export function shown(text) {
    const pieces = text.split(HOLE);
    return new RegExp(`^${pieces.map((piece) => RegExp.escape(piece)).join('.+')}$`, 'i');
}

/**
 * A text of the site, as the site holds it: `label('nav.cv')`, or `label('js.theme_switcher.label')` for an island. A
 * test that names an element by it goes on working the day the wording changes. The twin of `__('nav.cv')` in PHP.
 *
 * A text that is not there is refused, and so are a group and a text with a hole left in it: a test that looked for
 * « undefined » or for « Profil :network » would find nothing, and one that expects nothing would pass.
 *
 * @param {string} key
 * @param {string} [locale]
 * @param {Record<string, string | number>} [values] what fills its holes, `:network` in PHP and `{theme}` in an island
 * @param {string} [root]  of the repository
 * @returns {string}
 */
export function label(key, locale = 'fr', values = {}, root = REPOSITORY) {
    return textOf(key, locale, root).replace(HOLE, (hole) => {
        const name = hole.replace(/\W/g, '');
        if (!Object.hasOwn(values, name)) throw new Error(`"${key}" needs a value for "${name}".`);
        return values[name];
    });
}

/**
 * The same, whatever fills its holes: every « Supprimer la catégorie {n} » of a page, to count them.
 *
 * @param {string} key
 * @param {string} [locale]
 * @param {string} [root]  of the repository
 * @returns {RegExp}
 */
export function anyLabel(key, locale = 'fr', root = REPOSITORY) {
    return shown(textOf(key, locale, root));
}

/**
 * Every text of the site in a language, by key: what the lint rule compares a test with (scripts/eslint/copied-label.js).
 *
 * @param {string} locale
 * @param {string} [root]  of the repository
 * @returns {Map<string, string>}
 */
export function everyText(locale, root = REPOSITORY) {
    const all = new Map();
    const collect = (value, key) => {
        if (typeof value === 'string') all.set(key, value);
        else Object.entries(Object(value)).forEach(([name, inside]) => collect(inside, `${key}.${name}`));
    };
    for (const file of readdirSync(`${root}/lang/${locale}`)) {
        collect(textsOf(`${root}/lang/${locale}/${file}`), file.replace('.php', ''));
    }
    collect(textsOf(`${root}/resources/js/i18n/${locale}.json`), ISLANDS.slice(0, -1));
    return all;
}
