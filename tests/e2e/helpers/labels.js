import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPOSITORY = fileURLToPath(new URL('../../../', import.meta.url));

/** The prefix of the texts of the islands, which are in files of their own. */
const ISLANDS = 'js.';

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

/**
 * A text of the site, as the site holds it: `label('nav.cv')`, or `label('js.theme_switcher.label')` for an island. A
 * test that names an element by it goes on working the day the wording changes. The twin of `__('nav.cv')` in PHP.
 *
 * A text that is not there is refused, and so is a group: a test that looked for « undefined » would find nothing, and
 * one that expects nothing would pass.
 *
 * @param {string} key
 * @param {string} [locale]
 * @param {string} [root]  of the repository
 * @returns {string}
 */
export function label(key, locale = 'fr', root = REPOSITORY) {
    const island = key.startsWith(ISLANDS);
    const [file, ...rest] = key.split('.');
    const texts = textsOf(island ? `${root}/resources/js/i18n/${locale}.json` : `${root}/lang/${locale}/${file}.php`);
    const text = rest.reduce((group, name) => (Object.hasOwn(Object(group), name) ? group[name] : undefined), texts);
    if (typeof text !== 'string' || text === '') throw new Error(`No text is called "${key}" in ${locale}.`);
    return text;
}
