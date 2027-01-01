import { test, expect } from './helpers/test.js';
import { subtitle } from './helpers/homepage.js';
import { LOCALES } from '../../resources/js/utils/language-switcher.js';
import { menuButton, unfold } from './helpers/header.js';
import { label } from './helpers/labels.js';
import { ADMIN_SPOKEN_SESSION } from './helpers/auth.js';
import { openPage } from './helpers/open-page.js';
import { ERROR_PAGES, PUBLIC_PAGES } from './helpers/public-pages.js';
import {
    faultsOf,
    listenTo,
    namesGiven,
    placesOfTheSaid,
    repeatsIn,
    textsHandedOver,
    textsSaid,
} from './helpers/spoken.js';

/**
 * The site is heard as well as seen (LUMN-253). Laurent listened to it on 2026-12-30: nearly every line began with the
 * name of a hexagon, a lozenge or a chevron. axe had nothing to say: it checks that a button has a name, not that a page
 * can be borne by ear.
 *
 * What the browser alone can prove: the symbols a template, a translation, an island or a stylesheet adds, together.
 * The pages it does not open are read in scripts/__tests__/silent-decoration.test.js.
 */

const THEMES = ['sprawl', 'steampunk', 'neon-noir'];

const ADMIN_PAGES = [
    ['/fr/admin', label('admin.card_status_value')],
    ['/fr/admin/homepage', label('admin.homepage_field_tagline')],
    ['/fr/admin/identity', label('admin.identity_field_full_name')],
    ['/fr/admin/experiences', label('admin.experience_index_heading')],
    ['/fr/admin/experiences/create', label('admin.experience_field_employer')],
];

/** What the page says in each theme: a stylesheet adds its own symbols. */
async function listenInEachTheme(page, path) {
    const heard = [];
    for (const theme of THEMES) {
        await openPage(page, path, { theme });
        heard.push({ theme, ...(await listenTo(page)) });
    }
    return heard;
}

/** The texts for the ear that are not where their drawn one is, page by page. The logo is on all of them: none is empty. */
async function misplacedOn(page, paths, width) {
    await page.setViewportSize({ width, height: 800 });
    const misplaced = [];
    for (const path of paths) {
        await openPage(page, path);
        const { over, aside } = await placesOfTheSaid(page);
        misplaced.push(...aside.map((text) => `${path}: ${text}`));
        if (!over.includes('Cardascia IT')) misplaced.push(`${path}: no logo`);
    }
    return misplaced;
}

// Its capitals wait for a ticket of their own (decided on 2026-12-31): the symbols alone are held to here. What a visitor
// opens is held to more, below.
test.describe('the administration', () => {
    test.use({ adminSession: ADMIN_SPOKEN_SESSION });

    for (const [path, text] of ADMIN_PAGES) {
        test(`${path} says its words, and no symbol`, async ({ page }) => {
            const heard = await listenInEachTheme(page, path);

            expect(heard.flatMap(({ theme, symbols }) => symbols.map((said) => `${theme}: ${said}`))).toEqual([]);
            expect(heard.filter(({ said }) => said.includes(text)).map(({ theme }) => theme)).toEqual(THEMES);
        });
    }

    test('on a phone, what is said lies over what is shown', async ({ page }) => {
        expect(
            await misplacedOn(
                page,
                ADMIN_PAGES.map(([path]) => path),
                360,
            ),
        ).toEqual([]);
    });
});

test('the logo is said in words, and the subtitle with a pause', async ({ page }) => {
    await openPage(page, '/fr/');

    await expect(page.getByRole('banner').getByRole('link', { name: 'Cardascia IT', exact: true })).toBeVisible();
    // Drawn with two strokes, said with a pause: whatever the subtitle is.
    await expect(subtitle(page)).toHaveText(/ \/\/ /);
});

// On a phone, TalkBack drew its frame to the right of what it read, on every text said another way than it is drawn. Laurent
// saw it on 2027-01-01 (LUMN-256). Long texts run over several lines there, and over one on a desk.
for (const [screen, width] of [
    ['a phone', 360],
    ['a desk', 1280],
]) {
    test(`on ${screen}, what is said lies over what is shown`, async ({ page }) => {
        expect(
            await misplacedOn(
                page,
                PUBLIC_PAGES.map(([path]) => path),
                width,
            ),
        ).toEqual([]);
    });
}

// The pages hold it in a dozen ways; the next ones will find others. Each place here breaks a layout of its own: a box too
// narrow, a gap added, an element that leaves its place because its text asked for a frame.
test('what is said lies over what is shown wherever it is put', async ({ page }) => {
    await openPage(page, '/fr/projects');
    const places = await page.getByRole('main').evaluate((main) => {
        const two = (text) =>
            `<span class="two-texts"><span aria-hidden="true">${text}</span><span class="sr-only said">${text}</span></span>`;
        const long = 'un texte assez long pour tenir sur plusieurs lignes';
        main.innerHTML = [
            `<p style="width: 8rem; text-align: center">${two(long)}</p>`,
            `<h2 style="width: 8rem"><span aria-hidden="true">⬡</span> ${two(long)}</h2>`,
            `<p dir="rtl" style="width: 8rem">${two(long)}</p>`,
            `<p>Avant <span>${two('beside')}</span> après</p>`,
            `<p>${two('near')} <a href="#">un lien</a></p>`,
            `<p>${two('first')} ${two('second')}</p>`,
            `<button class="btn"><svg width="12" height="12"></svg>${two('button')}</button>`,
            `<table><tr><th>${two('header')}</th><td>${two('cell')}</td></tr></table>`,
            `<fieldset><legend>${two('legend')}</legend><label>${two('label')} <input></label></fieldset>`,
            `<ul class="grid"><li class="flex justify-center">${two('item')}</li></ul>`,
            `<div class="sticky top-0">${two('sticky')}</div><div class="fixed top-2 right-2">${two('fixed')}</div>`,
        ].join('');
        return ['.sticky', '.fixed'].map((placed) => getComputedStyle(main.querySelector(placed)).position);
    });

    const { over, aside } = await placesOfTheSaid(page);

    expect(aside).toEqual([]);
    expect(over.length).toBeGreaterThanOrEqual(16);
    expect(places).toEqual(['sticky', 'fixed']);

    // A stylesheet sees no bare word: without an element of its own, a text beside one frames the whole line. Found out.
    await page.getByRole('main').evaluate((main) => {
        const beside = [...main.querySelectorAll('.two-texts')].find(({ textContent }) =>
            textContent.includes('beside'),
        );
        beside.parentElement.replaceWith(beside);
    });
    expect((await placesOfTheSaid(page)).aside).toEqual(['beside']);
});

// Two texts for one, and a selection took both: « LES ARRÊTSLes arrêts », for whoever copies the CV.
test('what is copied is what is shown, once', async ({ page }) => {
    await openPage(page, '/fr/cv');
    const copied = await page.getByRole('main').evaluate((main) => {
        getSelection().selectAllChildren(main);
        return getSelection().toString().replace(/\s+/g, ' ');
    });

    // Chromium copies what is drawn, Firefox what is written.
    const times = (key) => copied.toLowerCase().split(label(key).toLowerCase()).length - 1;
    expect([times('cv.stops_label'), times('cv.subtitle')]).toEqual([1, 1]);
});

test('a symbol the site has never used is heard, from a template as from a stylesheet', async ({ page }) => {
    // The other tests expect none: a listener that heard nothing would please them all.
    await openPage(page, '/fr/projects');
    await page.getByRole('main').evaluate((main) => {
        main.insertAdjacentHTML('beforeend', '<p>☂ Pluie</p><p class="drawn">Vent</p>');
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(".drawn::before { content: '☄'; }");
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });

    expect((await listenTo(page)).symbols).toEqual(['☂ Pluie', '☄Vent']);
});

/**
 * Capitals drawn by a class reached the voice as capitals, and it spelt « Neuromatrix » letter by letter (LUMN-254).
 * Laurent heard it on a phone, on 2026-12-31, with every other test of this file green.
 */
test.describe('what the browser hands to a screen reader', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'no other browser says what it hands over');

    const faults = async (page) => {
        const texts = await textsHandedOver(page);
        const names = (await namesGiven(page)).map((name) => ({ written: null, handed: name }));
        return [...[...texts, ...names].flatMap(faultsOf), ...repeatsIn(texts.map(({ handed }) => handed))];
    };

    for (const [path, text] of PUBLIC_PAGES) {
        test(`${path} is handed over as it is written`, async ({ page }) => {
            for (const theme of THEMES) {
                await openPage(page, path, { theme });

                expect(await faults(page), theme).toEqual([]);
                expect((await textsHandedOver(page)).map(({ handed }) => handed)).toContain(text);
            }
        });
    }

    for (const [path, text] of ERROR_PAGES) {
        test(`${path} is handed over as it is written`, async ({ page }) => {
            await page.goto(path);

            expect(await faults(page)).toEqual([]);
            expect((await textsHandedOver(page)).map(({ handed }) => handed)).toContain(text);
        });
    }

    test('so is the menu of a phone, once open', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openPage(page, '/fr/');
        await menuButton(page).click();
        await expect(page.getByRole('link', { name: label('nav.home'), exact: true })).toBeVisible();

        expect(await faults(page)).toEqual([]);
    });

    for (const [screen, viewport] of [
        ['phone', { width: 390, height: 844 }],
        ['desk', { width: 1280, height: 800 }],
    ]) {
        for (const [which, names] of [
            ['languages', LOCALES.map(({ name }) => name)],
            [
                'themes',
                ['neon-noir', 'sprawl', 'steampunk'].map((theme) =>
                    ['label', 'hint'].map((text) => label(`js.theme_switcher.themes.${theme}.${text}`)).join(' '),
                ),
            ],
        ]) {
            test(`so are the ${which}, on a ${screen}: each by its name, once, without its drawing`, async ({
                page,
            }) => {
                await page.setViewportSize(viewport);
                await openPage(page, '/fr/');

                // What the voice was given before LUMN-112: « 🇫🇷 Français ✓ ».
                const entries = await (await unfold(page, which)).ariaSnapshotJSON();
                expect(entries.flatMap(textsSaid).slice(1)).toEqual(names);
                expect(await faults(page)).toEqual([]);
            });
        }
    }

    test('a fault of each kind is reported, a code and the words of a stylesheet apart', async ({ page }) => {
        // The other tests expect none: a listener that heard nothing would please them all.
        await openPage(page, '/fr/projects');
        await page.getByRole('main').evaluate((main) => {
            main.insertAdjacentHTML(
                'beforeend',
                '<p class="uppercase">Pluie</p><p>Vent<b>,</b> fort</p><p>ORAGE</p><p><code class="uppercase">x_Y</code></p><p class="drawn"></p><p>☂ Pluie</p><p>Encore</p><p>Encore</p><img alt="NUAGES">',
            );
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(".drawn::before { content: 'Vent'; }");
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        });

        expect((await textsHandedOver(page)).map(({ handed }) => handed)).toContain('Vent');
        expect(await faults(page)).toEqual([
            'changed by the style: PLUIE',
            'punctuation alone: ,',
            'in capitals: ORAGE',
            'a symbol: ☂',
            'in capitals: NUAGES',
            'twice in a row: Encore',
        ]);
    });
});
