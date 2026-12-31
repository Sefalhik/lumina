// @vitest-environment node
import { Linter } from 'eslint';
import { describe, expect, it, vi } from 'vitest';
import { copiedLabel } from '../eslint/copied-label.js';
import { eslint, ROOT } from './support/project-eslint.js';

/**
 * The rule that refuses a text of the site copied into a browser test (LUMN-255), on texts of its own: it is held to
 * what it decides, whatever the site comes to say.
 */
const TEXTS = {
    fr: new Map([
        ['nav.home', 'Accueil'],
        ['nav.cv', 'CV'],
        ['nav.menu', 'Menu'],
        ['admin.save', 'Enregistrer'],
        ['admin.saved', 'Contenu sauvegardé.'],
        ['admin.also_saved', 'Contenu sauvegardé.'],
        ['admin.still_saved', 'Contenu sauvegardé.'],
        ['admin.last_saved', 'Contenu sauvegardé.'],
        ['admin.linkedin', 'Adresse LinkedIn'],
        ['admin.unit', 'jours'],
        ['home.stack', 'Backend'],
        ['footer.profile', 'Profil :network (nouvelle fenêtre)'],
        ['legal.date', ':date'],
        ['admin.tag', 'Balise title'],
        ['legal.press', 'Touchez sur le côté'],
        ['legal.two', 'Un nom, une adresse'],
        ['js.theme.current', 'Thème actuel : {theme}'],
        ['js.only_here', 'Rien que du français'],
    ]),
    de: new Map([
        ['nav.home', 'Startseite'],
        ['nav.cv', 'Lebenslauf'],
        ['nav.menu', 'Menü'],
        ['admin.save', 'Speichern'],
        ['admin.linkedin', 'LinkedIn-Adresse'],
        ['admin.unit', 'Tage'],
        ['home.stack', 'Backend'],
        ['footer.profile', 'Profil :network (neues Fenster)'],
        ['legal.date', ':date'],
        ['admin.tag', 'Seitentitel'],
        ['legal.press', 'Seitlich tippen'],
        ['legal.two', 'Ein Name und eine Adresse'],
        ['js.theme.current', 'Aktuelles Thema: {theme}'],
    ]),
};

const linter = new Linter();
const lint = (code, readTexts = () => TEXTS) =>
    linter.verify(code, [
        {
            plugins: { lumina: { rules: { 'copied-label': copiedLabel(readTexts) } } },
            rules: { 'lumina/copied-label': 'error' },
        },
    ]);
const ASK = 'A text of the site, copied: its wording may change. Ask the site for it: ';

describe('a copied label is refused, with the call that asks the site for it', () => {
    it.each([
        ['the name of a role', `page.getByRole('link', { name: 'Accueil' })`, `label('nav.home')`],
        ['a short one', `page.getByRole('link', { name: 'CV' })`, `label('nav.cv')`],
        ['in another case, with spaces around', `page.getByRole('link', { name: ' accueil ' })`, `label('nav.home')`],
        ['of another language', `page.getByRole('link', { name: 'Startseite' })`, `label('nav.home', 'de')`],
        [
            'alike in every language',
            `page.getByRole('heading', { name: 'Backend' })`,
            `label('home.stack') or label('home.stack', 'de')`,
        ],
        ['by a pattern', `page.getByRole('button', { name: /enregistrer/i })`, `label('admin.save')`],
        [
            'by a pattern used from where it stopped',
            `page.getByRole('button', { name: /registrer/y })`,
            `label('admin.save')`,
        ],
        [
            'a short one, in another case, with spaces around',
            `page.getByRole('link', { name: ' cv ' })`,
            `label('nav.cv')`,
        ],
        ['by a pattern of four letters', `page.getByRole('button', { name: /menu/i })`, `label('nav.menu')`],
        [
            'filled, in another case',
            `page.getByRole('list', { name: ' thème actuel : SPRAWL ' })`,
            `label('js.theme.current')`,
        ],
        ['by a part of it', `page.getByRole('button', { name: 'enregist' })`, `label('admin.save')`],
        ['by a part the other language has no text for', `page.getByText(/que du français/)`, `label('js.only_here')`],
        [
            'in a template, with its hole',
            'page.getByRole("link", { name: `Profil ${network} (nouvelle fenêtre)` })',
            `label('footer.profile')`,
        ],
        [
            'with its hole filled',
            `page.getByRole('list', { name: 'Thème actuel : sprawl' })`,
            `label('js.theme.current')`,
        ],
        ['of what holds it', `page.getByRole('listitem').filter({ hasText: 'Accueil' })`, `label('nav.home')`],
        [
            'of what does not hold it',
            `page.getByRole('listitem').filter({ hasNotText: 'Accueil' })`,
            `label('nav.home')`,
        ],
        ['as a description', `page.getByRole('link', { description: 'Accueil' })`, `label('nav.home')`],
        ['in a selector', `page.locator('button[aria-label="Menu"]')`, `label('nav.menu')`],
        ['in a selector, by its beginning', `page.locator("a[title^='Enregist'] > b")`, `label('admin.save')`],
        [
            'in a selector of two attributes',
            `find('[title="Menu"][placeholder*="registrer"]')`,
            `label('nav.menu') or label('admin.save')`,
        ],
        [
            'in a selector, with its hole',
            '`[aria-label="Profil ${network} (nouvelle fenêtre)"]`',
            `label('footer.profile')`,
        ],
        [
            'as the value of an attribute',
            `expect(list).toHaveAttribute('aria-label', 'Thème actuel : sprawl')`,
            `label('js.theme.current')`,
        ],
        ['in a list of texts', `expect(links).toHaveText(['GitHub', 'Accueil'])`, `label('nav.home')`],
        ['in a table the test goes through', `for (const name of ['Accueil']) open(name)`, `label('nav.home')`],
        [
            'of several words, in lower case, in a table',
            `const seen = ['contenu sauvegardé.']`,
            `label('admin.saved') or label('admin.also_saved') or label('admin.still_saved')`,
        ],
        ['filled, in a table', `const names = ['Profil GitHub (nouvelle fenêtre)']`, `label('footer.profile')`],
    ])('%s', (_, code, calls) => {
        expect(lint(code).map(({ message }) => message)).toEqual([`${ASK}${calls}.`]);
    });

    it.each([
        'getByAltText',
        'getByLabel',
        'getByPlaceholder',
        'getByText',
        'getByTitle',
        'toContainText',
        'toHaveAccessibleDescription',
        'toHaveAccessibleName',
        'toHaveText',
    ])('in %s()', (method) => {
        expect(lint(`it.${method}(/enregistrer/i)`)).toHaveLength(1);
    });

    it.each(['alt', 'aria-description', 'aria-label', 'placeholder', 'title'])(
        'in the attribute %s, asked for or selected',
        (attribute) => {
            expect(lint(`expect(field).toHaveAttribute('${attribute}', 'enregist')`)).toHaveLength(1);
            for (const operator of ['=', '*=', '^=', '$=']) {
                expect(lint(`page.locator('[${attribute}${operator}"enregist"]')`)).toHaveLength(1);
            }
        },
    );
});

describe('what is not a copied label is let through', () => {
    it.each([
        ['the call that asks for it', `page.getByRole('link', { name: label('nav.home') })`],
        ['a name every language writes alike, in a longer text', `page.getByRole('link', { name: /LinkedIn/ })`],
        ['the same, by a pattern used again and again', `page.getByRole('link', { name: /LinkedIn/g })`],
        ['a word of three letters, by a pattern that bounds it', String.raw`page.getByText(/\bsur\b/)`],
        ['a word of the site that is data elsewhere', `const skills = ['Backend']`],
        ['a single word in lower case, elsewhere', `const unit = 'jours'`],
        ['a part of a text, elsewhere', `const words = ['Contenu']`],
        ['a pattern, elsewhere', `expect(url).toMatch(/enregistrer/)`],
        ['the second argument of what names', `expect(link).toHaveText(value, 'enregist')`],
        ['the option of a function that takes none', `const data = { name: 'enregist' }`],
        ['another option', `page.getByRole('link', { role: 'enregist' })`],
        ['a part too short to be a word of it', `page.getByText('Acc')`],
        ['a pattern with no word', `page.getByRole('heading', { name: /^[^/]+, [^/]+$/ })`],
        ['a pattern whose letters are not words', String.raw`page.getByText(/\w\w\w\w\d/)`],
        ['a part of another language', `page.getByRole('link', { name: 'Startseit' })`],
        ['any text at all, though one of the site is nothing but a hole', `page.getByText('31 décembre')`],
        ['a name computed by the test', 'page.getByRole("link", { [`x`]: "enregist" })'],
        ['a function called by itself', `getByText('enregist')`],
        ['the name of an attribute', `expect(link).toHaveAttribute('enregist', value)`],
        ['a selector of anything else', `page.locator('a[hreflang="de"], [data-smoke="bio"]')`],
        ['the name of an attribute that holds a text', `expect(link).toHaveAttribute('title', value)`],
        ['an attribute nobody reads', `expect(html).toHaveAttribute('data-theme', 'enregist')`],
        ['a selector of one', `page.locator('[data-smoke="enregist"]')`],
        ['a number', `page.getByText(42)`],
    ])('%s', (_, code) => {
        expect(lint(code)).toEqual([]);
    });
});

it('the texts are read once, and only when a file is linted', () => {
    const readTexts = vi.fn(() => TEXTS);
    const rule = copiedLabel(readTexts);
    expect(readTexts).not.toHaveBeenCalled();

    for (const code of ['a', 'b']) {
        linter.verify(code, [{ plugins: { lumina: { rules: { rule } } }, rules: { 'lumina/rule': 'error' } }]);
    }

    expect(readTexts).toHaveBeenCalledTimes(1);
});

describe('on the site itself', () => {
    const PROBE = 'tests/e2e/probe.spec.js';
    const copied = `page.getByRole('link', { name: 'Accueil' });`;
    const exception = (reason) => `// eslint-disable-next-line lumina/copied-label${reason}\n${copied}\n`;

    /** The exceptions to the rule that give no reason, as « file:line ». */
    const unexplained = (results) =>
        results.flatMap(({ filePath, suppressedMessages }) =>
            suppressedMessages
                .filter(({ ruleId }) => ruleId === 'lumina/copied-label')
                .filter(({ suppressions }) => suppressions.some(({ justification }) => justification.trim() === ''))
                .map(({ line }) => `${filePath.replace(ROOT, '')}:${line}`),
        );
    const lintProbe = (code) => eslint.lintText(code, { filePath: `${ROOT}${PROBE}` });

    it('the rule guards the browser tests', async () => {
        const [{ messages }] = await lintProbe(copied);

        expect(messages.map(({ ruleId }) => ruleId)).toContain('lumina/copied-label');
    });

    it('an exception is found out when it gives no reason, and accepted when it gives one', async () => {
        expect(unexplained(await lintProbe(exception('')))).toEqual([`${PROBE}:2`]);
        expect(unexplained(await lintProbe(exception(' --  ')))).toEqual([`${PROBE}:2`]);
        expect(unexplained(await lintProbe(exception(' -- the translation is what is tested')))).toEqual([]);
    });

    it('every exception of the browser tests gives its reason', async () => {
        const results = await eslint.lintFiles(['tests/e2e/**/*.js']);

        expect(results.length).toBeGreaterThan(20);
        expect(unexplained(results)).toEqual([]);
    });
});
