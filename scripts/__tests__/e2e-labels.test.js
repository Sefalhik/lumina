// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { anyLabel, everyText, label } from '../../tests/e2e/helpers/labels.js';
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
        expect(label(key, locale, {}, root)).toBe(text);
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
        expect(() => label(key, locale, {}, root)).toThrow(`No text is called "${key}" in ${locale}.`);
    });

    it.each([
        ['nobody wrote', 'away.home', 'fr'],
        ['in a language the site does not speak', 'nav.home', 'xx'],
        ['of islands, in a language they do not speak', 'js.switch.label', 'de'],
    ])('is refused, from a file %s', (_, key, locale) => {
        expect(() => label(key, locale, {}, root)).toThrow('No such file of texts');
    });

    it('is refused from a file PHP cannot read', () => {
        write('lang/fr/broken.php', `<?php return ['home' => `);

        expect(() => label('broken.home', 'fr', {}, root)).toThrow();
    });

    describe('with holes', () => {
        beforeEach(() => {
            write(
                'lang/fr/holes.php',
                `<?php return ['mail' => 'Écrire à :email', 'time' => ':hour_of_day h', 'plain' => 'Mise à jour : hier'];`,
            );
            write('resources/js/i18n/fr.json', '{ "tech": "Techno {t} de la catégorie {n}" }');
        });

        it.each([
            ['holes.mail', { email: 'a@example.test' }, 'Écrire à a@example.test'],
            ['holes.time', { hour_of_day: 0 }, '0 h'],
            ['js.tech', { t: 1, n: 2 }, 'Techno 1 de la catégorie 2'],
        ])('is filled: %s', (key, values, text) => {
            expect(label(key, 'fr', values, root)).toBe(text);
        });

        it('takes a value as it is, whatever it looks like', () => {
            expect(label('holes.mail', 'fr', { email: '$& :email' }, root)).toBe('Écrire à $& :email');
        });

        it('is refused with a hole left, rather than looked for as it is', () => {
            expect(() => label('js.tech', 'fr', { t: 1 }, root)).toThrow('"js.tech" needs a value for "n".');
            expect(() => label('holes.mail', 'fr', {}, root)).toThrow('"holes.mail" needs a value for "email".');
        });

        it('is found whatever fills it, and nothing else is', () => {
            const every = anyLabel('js.tech', 'fr', root);

            for (const text of ['Techno 1 de la catégorie 2', 'techno PHP de la catégorie Backend'])
                expect(text).toMatch(every);
            for (const text of ['Techno  de la catégorie 2', 'La techno 1 de la catégorie 2', 'Techno 1'])
                expect(text).not.toMatch(every);
        });

        it('is found by its own signs, not by what they mean in a pattern', () => {
            write('lang/fr/signs.php', `<?php return ['price' => 'Prix (:amount) ?'];`);

            expect('Prix (3) ?').toMatch(anyLabel('signs.price', 'fr', root));
            expect('Prix (3) ? Non').not.toMatch(anyLabel('signs.price', 'fr', root));
            expect('Prix 3').not.toMatch(anyLabel('signs.price', 'fr', root));
        });

        it('is refused when nobody wrote it, whatever fills it', () => {
            expect(() => anyLabel('holes.none', 'fr', root)).toThrow('No text is called "holes.none" in fr.');
        });

        it('does not take a colon for one', () => {
            expect(label('holes.plain', 'fr', {}, root)).toBe('Mise à jour : hier');
        });
    });

    it('is in French when nothing is said, from the site itself', () => {
        expect(label('nav.home')).toBe(label('nav.home', 'fr'));
        expect(label('nav.home')).not.toBe(label('nav.home', 'de'));
        expect(label('nav.home')).toMatch(anyLabel('nav.home'));
        expect(label('js.theme_switcher.label')).not.toBe('');
    });
});

it('every text of a language is listed under the key that asks for it', () => {
    const root = temporaryDirectory('labels');
    for (const directory of ['lang/fr', 'resources/js/i18n']) mkdirSync(join(root, directory), { recursive: true });
    writeFileSync(
        join(root, 'lang/fr/nav.php'),
        `<?php return ['home' => 'Accueil', 'menu' => ['open' => 'Ouvrir'], 'count' => 3];`,
    );
    writeFileSync(join(root, 'lang/fr/cv.php'), `<?php return ['title' => 'Parcours', 'none' => null];`);
    writeFileSync(join(root, 'resources/js/i18n/fr.json'), '{ "switch": { "label": "Thème" } }');

    const texts = everyText('fr', root);

    expect(Object.fromEntries(texts)).toEqual({
        'nav.home': 'Accueil',
        'nav.menu.open': 'Ouvrir',
        'cv.title': 'Parcours',
        'js.switch.label': 'Thème',
    });
    for (const [key, text] of texts) expect(label(key, 'fr', {}, root)).toBe(text);
});

it('every text of the site is listed, in the languages the browser tests read', () => {
    for (const locale of ['fr', 'de']) {
        const texts = everyText(locale);

        expect(texts.get('nav.home')).toBe(label('nav.home', locale));
        expect(texts.get('js.theme_switcher.label')).toBe(label('js.theme_switcher.label', locale));
        expect(texts.size).toBeGreaterThan(200);
    }
});
