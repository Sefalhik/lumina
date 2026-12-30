import { test, expect } from './helpers/test.js';
import { ADMIN_SPOKEN_SESSION } from './helpers/auth.js';
import { openPage } from './helpers/open-page.js';
import { listenTo } from './helpers/spoken.js';

/**
 * The site is heard as well as seen (LUMN-253). Laurent listened to it on 2026-12-30: nearly every line began with the
 * name of a hexagon, a lozenge or a chevron. axe had nothing to say: it checks that a button has a name, not that a page
 * can be borne by ear.
 *
 * What the browser alone can prove: the symbols a template, a translation, an island or a stylesheet adds, together.
 * The pages it does not open are read in scripts/__tests__/silent-decoration.test.js.
 */

const THEMES = ['sprawl', 'steampunk', 'neon-noir'];

/** Each with a text it must say: a page that said nothing would please the rest of the test. */
const PUBLIC_PAGES = [
    ['/fr/', 'Backend'],
    ['/e2e/shipped-cv/fr', 'Parcours'],
    ['/fr/login', 'Identifiant'],
    ['/fr/legal', 'Mentions légales et confidentialité'],
    ['/fr/projects', 'Coming soon'],
    ['/fr/blog', 'Coming soon'],
];
const ADMIN_PAGES = [
    ['/fr/admin', 'Système en ligne'],
    ['/fr/admin/homepage', 'Accroche'],
    ['/fr/admin/identity', 'Nom complet'],
    ['/fr/admin/experiences', 'Parcours professionnel'],
    ['/fr/admin/experiences/create', 'Employeur'],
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

for (const [who, adminSession, pages] of [
    ['a visitor', null, PUBLIC_PAGES],
    ['the administrator', ADMIN_SPOKEN_SESSION, ADMIN_PAGES],
]) {
    test.describe(`to ${who}`, () => {
        test.use({ adminSession });

        for (const [path, text] of pages) {
            test(`${path} says its words, and no symbol`, async ({ page }) => {
                const heard = await listenInEachTheme(page, path);

                expect(heard.flatMap(({ theme, symbols }) => symbols.map((said) => `${theme}: ${said}`))).toEqual([]);
                expect(heard.filter(({ said }) => said.includes(text)).map(({ theme }) => theme)).toEqual(THEMES);
            });
        }
    });
}

test('the logo is said in two words, and the subtitle with a pause', async ({ page }) => {
    await openPage(page, '/fr/');

    await expect(page.getByRole('banner').getByRole('link', { name: /^CARDASCIA\sIT$/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: /^Tech Lead ?, Interfaces bio-machines$/ })).toBeVisible();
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
