import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { faultsOf, repeatsIn, symbolsIn, textsSaid } from '../../tests/e2e/helpers/spoken.js';

/**
 * The judgement of tests/e2e/spoken-text.spec.js (LUMN-253), then the same judgement on what no browser test opens: the
 * pages of the second factor, a refused form, the twenty-three other languages, a theme's rule not used yet.
 */

describe('a symbol', () => {
    it.each(['⬡', '◈', '›', '‹', '█', '✦', '✗', '→', '•', '|', '_', '*', '=', '<', '🌧', '//', '::'])(
        '%s is one',
        (symbol) => {
            expect(symbolsIn(`Avant ${symbol} après`)).toEqual([symbol]);
        },
    );

    it.each([
        ['a French sentence', 'L’« été » : 15 °C, 100 %… « déjà » (n° 3) — vraiment ?!'],
        ['another alphabet', 'Работя там, където сигналът… Ελληνικά; „Zażółć”'],
        ['the names of tools', 'C++, C#, PHPUnit / Vitest & CI/CD'],
        ['an address and a year', 'contact@example.test © 2026'],
        ['an accent written apart', 'e\u0301'],
    ])('%s holds none', (_, text) => {
        expect(symbolsIn(text)).toEqual([]);
    });

    it('is reported each time it comes', () => {
        expect(symbolsIn('⬡ un ⬡ deux ◈')).toEqual(['⬡', '⬡', '◈']);
    });
});

describe('what a page says', () => {
    it('is every text and every name, in order', () => {
        const page = {
            role: 'region',
            name: 'Compétences',
            children: [
                'libre',
                { role: 'paragraph', text: 'Backend' },
                { role: 'list', children: [{ role: 'listitem', text: 'PHP' }] },
            ],
        };

        expect(textsSaid(page)).toEqual(['Compétences', 'libre', 'Backend', 'PHP']);
    });

    it.each(['button', 'checkbox', 'heading', 'link'])('is the name of a %s, not what is drawn in it', (role) => {
        expect(textsSaid({ role, name: 'Retirer', text: '✗', children: ['✗'] })).toEqual(['Retirer']);
    });

    it('is what a button draws, when it has no name', () => {
        expect(textsSaid({ role: 'button', text: '✗' })).toEqual(['✗']);
    });

    it('leaves out a word of code', () => {
        expect(textsSaid({ role: 'code', text: 'boot_sequence_played' })).toEqual([]);
    });

    it.each(['textbox', 'searchbox', 'combobox'])(
        'is the name of a %s, not what was typed or can be chosen',
        (role) => {
            const field = { role, name: '› Lien', text: '⬡', children: [{ role: 'option', name: '⬡ Hexagone' }] };

            expect(textsSaid(field)).toEqual(['› Lien']);
        },
    );

    // LUMN-112: every option was let off, and the 24 flags of the languages were read out behind it.
    it('holds an option to silence like the rest, out of a field', () => {
        expect(textsSaid({ role: 'option', name: '🇫🇷 Français' })).toEqual(['🇫🇷 Français']);
    });
});

describe('a text handed over by the browser', () => {
    it.each([
        ['as it is written', 'Accueil', 'Accueil'],
        ['its spaces collapsed', '\n    Mon  CV\n', 'Mon CV'],
        ['cut in lines', 'un texte assez long', 'texte assez'],
        ['written by a stylesheet', null, 'No carrier'],
        ['an acronym', 'API REST, JWT', 'API REST, JWT'],
        ['an acronym of five letters without a vowel', 'HTTPS', 'HTTPS'],
        ['an acronym that is said well', 'OWASP Top 10', 'OWASP Top 10'],
        ['a figure', '1', '1'],
        ['a stroke between words', 'PHP / Laravel, CI/CD', 'PHP / Laravel, CI/CD'],
        ['a stroke between a word and a figure', 'TOTP / 2FA', 'TOTP / 2FA'],
        ['a date in words', 'novembre 2016 — décembre 2018', 'novembre 2016 — décembre 2018'],
        ['nothing but a space', ' ', ' '],
        ['capitals inside a name', 'PostgreSQL MariaDB', 'PostgreSQL MariaDB'],
        ['capitals after a small letter', 'iPADOS', 'iPADOS'],
    ])('is right: %s', (_, written, handed) => {
        expect(faultsOf({ written, handed })).toEqual([]);
    });

    it.each([
        ['put in capitals by the style', 'Accueil', 'ACCUEIL', 'changed by the style: ACCUEIL'],
        ['put in small letters by the style', 'Vue', 'vue', 'changed by the style: vue'],
        ['a comma alone', ' , ', ',', 'punctuation alone: ,'],
        ['a sign alone', '+', '+', 'punctuation alone: +'],
        ['a sign alone, written by a stylesheet', null, '—', 'punctuation alone: —'],
        ['a symbol', '⬡ Backend', '⬡ Backend', 'a symbol: ⬡'],
        ['a symbol alone, said once', '|', '|', 'punctuation alone: |'],
        ['a word written in capitals', 'CYLANDE, Lille', 'CYLANDE, Lille', 'in capitals: CYLANDE'],
        ['a date in figures', 'Depuis 11/2016', 'Depuis 11/2016', 'read as a fraction: Depuis 11/2016'],
        ['a date in figures, with spaces', '04 / 2024', '04 / 2024', 'read as a fraction: 04 / 2024'],
        ['several', 'ALTER ENGINEERING', 'ALTER ENGINEERING', 'in capitals: ALTER, ENGINEERING'],
        ['with an accent, or in Greek', 'ÉNERGIE ΑΘΗΝΑ', 'ÉNERGIE ΑΘΗΝΑ', 'in capitals: ÉNERGIE, ΑΘΗΝΑ'],
        ['beside an acronym that is said well', 'OWASP CYLANDE', 'OWASP CYLANDE', 'in capitals: CYLANDE'],
    ])('is wrong: %s', (_, written, handed, fault) => {
        expect(faultsOf({ written, handed })).toEqual([fault]);
    });
});

describe('what is said twice in a row', () => {
    it.each([
        ['nothing', [], []],
        ['texts that differ', ['a', 'b', 'a'], []],
        ['the same, one after the other', ['a', 'b', 'b'], ['b']],
        ['with other spaces, or nothing between them', ['a b', ' ', '\na  b '], ['a b']],
        ['three times', ['a', 'a', 'a'], ['a', 'a']],
    ])('%s', (_, texts, repeats) => {
        expect(repeatsIn(texts)).toEqual(repeats.map((text) => `twice in a row: ${text}`));
    });
});

/** The words a Blade view writes itself: without its comments, its hidden decoration, its code and its tags. */
const wordsOf = (view) =>
    view
        .replace(/\{\{--.*?--\}\}/gs, ' ')
        .replace(/<(script|style|title)\b.*?<\/\1>/gs, ' ')
        .replace(/<x-decor\b[^>]*>.*?<\/x-decor>/gs, ' ')
        .replace(/@php\b.*?@endphp/gs, ' ')
        .replace(/\{\{.*?\}\}|\{!!.*?!!\}/gs, ' ')
        .replace(/@\w+\s*(\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?/g, ' ')
        .replace(/<!?\/?[a-z](?:"[^"]*"|[^">])*>/gis, ' ');

/** The values of a language file. The sign of a skill is left out: it is stored apart, and the view hides it. */
const valuesOf = (file) =>
    [...file.replace(/'icon' => '[^']*'/g, '').matchAll(/=>\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")/g)].map(
        ([, single, double]) => (single ?? double).replaceAll('\\', ''),
    );

const leavesOf = (texts) => (typeof texts === 'string' ? [texts] : Object.values(texts).flatMap(leavesOf));

/** The texts of the islands, without the name of what fills them. The boot sequence is hidden as a whole. */
const islandTexts = (file) =>
    Object.entries(JSON.parse(file))
        .filter(([part]) => part !== 'boot')
        .flatMap(([, texts]) => leavesOf(texts))
        .map((text) => text.replace(/\{\w+\}/g, ''));

/** What each file of a kind writes that would be said, as « file: symbol ». */
const heardIn = (files, textsOf) =>
    files.flatMap((file) =>
        textsOf(readFileSync(file, 'utf8'))
            .flatMap(symbolsIn)
            .map((symbol) => `${file}: ${symbol}`),
    );

describe('no decoration is written where it would be said', () => {
    it('in a view: it goes in <x-decor>', () => {
        const views = globSync('resources/views/**/*.blade.php').filter(
            (view) => !view.endsWith('components/brand.blade.php'),
        );

        expect(views.length).toBeGreaterThan(30);
        expect(heardIn(views, (view) => [wordsOf(view)])).toEqual([]);
    });

    it('in a translation, of any language: the view adds it', () => {
        const languages = globSync('lang/*/*.php');
        const islands = globSync('resources/js/i18n/*.json');

        expect(languages.length).toBeGreaterThanOrEqual(24);
        expect(islands).toHaveLength(24);
        expect(heardIn(languages, valuesOf)).toEqual([]);
        expect(heardIn(islands, islandTexts)).toEqual([]);
    });

    it('in a stylesheet, without the empty text that silences it', () => {
        const sheets = globSync('resources/css/**/*.scss');
        const added = (sheet) => [...sheet.matchAll(/content:\s*'([^']*)'(?!\s*\/)/g)].map(([, text]) => text);

        expect(sheets.length).toBeGreaterThan(3);
        expect(heardIn(sheets, added)).toEqual([]);
    });
});

/** The two texts of <x-said> or <SaidText>, in an element that holds a text and no element: a browser shows them both. */
const twoTextsWhereOneGoes = (template) =>
    [...template.matchAll(/<(option|textarea|title)\b(?:"[^"]*"|[^">])*>(.*?)<\/\1>/gs)]
        .filter(([, , inside]) => /<(?:x-said|x-brand|SaidText)\b/.test(inside))
        .map(([, element]) => element);

describe('a text for the eye and one for the ear never go where a browser takes a single text', () => {
    it.each([
        ['an option', '<option value="a"><x-said text="A"/></option>', ['option']],
        ['an option, its value holding a sign', '<option :value="$a->b"><x-said text="A"/></option>', ['option']],
        ['a title, over several lines', '<title>\n    <x-brand/>\n</title>', ['title']],
        ['a field, in an island', '<textarea><SaidText text="A" /></textarea>', ['textarea']],
        ['after an option that is right', '<option>A</option><option><x-said text="B"/></option>', ['option']],
        ['beside one, not in it', '<option>A</option><p><x-said text="B"/></p><option>C</option>', []],
        ['an element whose name begins alike', '<titled><x-said text="A"/></titled>', []],
    ])('%s', (_, template, found) => {
        expect(twoTextsWhereOneGoes(template)).toEqual(found);
    });

    it('in any template of the site', () => {
        const templates = ['resources/views/**/*.blade.php', 'resources/js/components/**/*.vue'].flatMap((glob) =>
            globSync(glob),
        );

        expect(templates.length).toBeGreaterThan(35);
        expect(templates.filter((file) => twoTextsWhereOneGoes(readFileSync(file, 'utf8')).length > 0)).toEqual([]);
    });
});
