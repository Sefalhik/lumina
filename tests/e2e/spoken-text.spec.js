import { test, expect } from './helpers/test.js';
import { menuButton } from './helpers/header.js';
import { label } from './helpers/labels.js';
import { ADMIN_SPOKEN_SESSION } from './helpers/auth.js';
import { openPage } from './helpers/open-page.js';
import { ERROR_PAGES, PUBLIC_PAGES } from './helpers/public-pages.js';
import { faultsOf, listenTo, namesGiven, repeatsIn, textsHandedOver } from './helpers/spoken.js';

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
});

test('the logo is said in words, and the subtitle with a pause', async ({ page }) => {
    await openPage(page, '/fr/');

    await expect(page.getByRole('banner').getByRole('link', { name: 'Cardascia IT', exact: true })).toBeVisible();
    // Drawn with two strokes, said with a pause: whatever the subtitle is.
    await expect(page.getByRole('heading', { level: 2, name: /^[^/]+, [^/]+$/ })).toHaveText(/ \/\/ /);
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
