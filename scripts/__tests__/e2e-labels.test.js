// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { label } from '../../tests/e2e/helpers/labels.js';
import { temporaryDirectory } from './support/temporary.js';

/**
 * Where the browser tests take the texts of the site (LUMN-254). On 2026-12-31, fourteen labels changed as a trial broke
 * 49 browser tests: they were written in each of them.
 */
describe('a label', () => {
    let root;
    const write = (path, content) => {
        mkdirSync(join(root, path, '..'), { recursive: true });
        writeFileSync(join(root, path), content);
    };

    beforeEach(() => {
        root = temporaryDirectory('labels');
        write(
            'lang/fr/nav.php',
            `<?php return ['home' => 'Page d\\'accueil', 'menu' => ['open' => "Ouvrir\\u{00A0}!"], 'none' => '', 'count' => 3];`,
        );
        write('lang/de/nav.php', `<?php return ['home' => 'Startseite'];`);
        write('resources/js/i18n/fr.json', '{ "switch": { "label": "Thème" }, "list": ["un"] }');
    });

    it.each([
        ['of a view, as PHP reads it', 'nav.home', 'fr', "Page d'accueil"],
        ['in a group', 'nav.menu.open', 'fr', 'Ouvrir\u00A0!'],
        ['in another language', 'nav.home', 'de', 'Startseite'],
        ['of an island', 'js.switch.label', 'fr', 'Thème'],
    ])('is read %s', (_, key, locale, text) => {
        expect(label(key, locale, root)).toBe(text);
    });

    it.each([
        ['that does not exist', 'nav.away', 'fr'],
        ['missing in that language alone', 'nav.menu.open', 'de'],
        ['that is a group', 'nav.menu', 'fr'],
        ['that is a whole file', 'nav', 'fr'],
        ['under a text', 'nav.home.more', 'fr'],
        ['that is empty', 'nav.none', 'fr'],
        ['that is not a text', 'nav.count', 'fr'],
        ['of an island that does not exist', 'js.switch.name', 'fr'],
        ['named after what every object has', 'nav.constructor.name', 'fr'],
    ])('is refused, one %s', (_, key, locale) => {
        expect(() => label(key, locale, root)).toThrow(`No text is called "${key}" in ${locale}.`);
    });

    it.each([
        ['nobody wrote', 'away.home', 'fr'],
        ['in a language the site does not speak', 'nav.home', 'xx'],
        ['of islands, in a language they do not speak', 'js.switch.label', 'de'],
    ])('is refused, from a file %s', (_, key, locale) => {
        expect(() => label(key, locale, root)).toThrow('No such file of texts');
    });

    it('is refused from a file PHP cannot read', () => {
        write('lang/fr/broken.php', `<?php return ['home' => `);

        expect(() => label('broken.home', 'fr', root)).toThrow();
    });

    it('is in French when nothing is said, from the site itself', () => {
        expect(label('nav.home')).toBe(label('nav.home', 'fr'));
        expect(label('nav.home')).not.toBe(label('nav.home', 'de'));
        expect(label('js.theme_switcher.label')).not.toBe('');
    });
});
