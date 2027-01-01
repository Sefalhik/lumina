# Testing conventions — Playwright — finding an element

Part of [Testing conventions](README.md).

## By its role and its name

**An element is found as a visitor perceives it**: « the Save button », never « the third link of that class ». The homepage
and the CV will be laid out again; a test that aims at the structure breaks then, with nothing broken for anyone.

| To find | Write |
|---|---|
| a button, a link, a heading, a field of text | `page.getByRole('button', { name: label('…') })` |
| a field of any kind, a date included | `page.getByLabel(label('…'))` |
| a part of the page | `getByRole('main')`, `'banner'` for the header, `'contentinfo'` for the footer, `'navigation'` or `'region'` and its name |
| a message, a text without a role | `page.getByText(label('…'))` |
| one of several alike | the same, inside what tells them apart: `getByRole('article', { name: 'Trainee' }).getByRole('heading')` |

**An element no role can name is a hint**: a screen reader cannot name it either. Look at the page before the test.

**What several specs press or read is found in one place**, and asked for by what it is:

| Helper | Holds |
|---|---|
| `helpers/header.js` | the switchers, the menu, the navigation, the contact links: `chooseTheme(page, 'sprawl')`, `unfold(page, 'languages')` |
| `helpers/homepage.js` | the subtitle, the button to the CV, the profiles |
| `helpers/forms.js` | the fields of the administration: `fill(page, HOMEPAGE, { tagline: '…', bio: '…' })` |
| `helpers/open-page.js` | what a visitor brings with them, a page opened as they come back to it, two tabs of one browser |
| `helpers/axe.js` | the scan of a page by axe, and its verdict in words |
| `helpers/keyboard.js` | Tab, until an element has the focus |
| `helpers/unnamed.js` | **what no role can name**, each with its reason |

## When a technical selector is right

For what nobody perceives as an element: `<html>`, the `<head>`, a drawing, the boot sequence. **ESLint refuses every other**
(`playwright/no-raw-locators`, and `no-restricted-syntax` when a variable completes it), and a place in a list as well: `first()`, `last()`, `nth()`.

- **Used by several specs**, it goes in `helpers/unnamed.js`. By one alone, it stays there, with its reason:

```js
// eslint-disable-next-line playwright/no-raw-locators -- the rain: an empty box the stylesheet draws on
const rain = page.locator('.rain-overlay');
```

- **An exception without a reason after its `--` fails the tests**, and so does one that no longer excuses anything.
- **A script given to `evaluate()` measures, and does nothing else**: what overlaps, what is drawn, in which colour. ESLint
  refuses to press from there, and nothing more. **A text or a state read that way is for the review to refuse**: a locator
  finds it, and waits for it.
- **Nor does a test act as no visitor can**: no event sent by hand, no mark made for it (`getByTestId`), no `setTimeout`.

On 2027-01-01, 24 selectors and two places in a list remained, each with its reason, and some fifty selectors in scripts
that measure.

## The texts of the site

**An element is named as a visitor perceives it, and its name comes from where the site holds it**:

```js
import { label } from './helpers/labels.js';

await page.getByRole('link', { name: label('nav.home'), exact: true }).click(); // lang/fr/nav.php
await expect(page.getByRole('button', { name: label('js.theme_switcher.label') })).toBeVisible(); // an island
await expect(page.getByRole('link', { name: label('nav.cv', 'de') })).toBeVisible();
const profile = label('footer.social_aria', 'fr', { network: 'GitHub' }); // « Profil :network (nouvelle fenêtre) »
```

On 2026-12-31, fourteen labels were changed as a trial: 49 browser tests out of 546 broke, with no defect, against four in
PHP, which already asks `__()`. `anyLabel('js.skills_editor.remove_category')` finds
every « Supprimer la catégorie {n} ». A key that does not exist is refused, and so is a hole left empty: « undefined » would find
nothing, and a test that expects nothing would pass.

**A copied text fails `npm run lint:js`** (LUMN-255), which names the key to ask for: the rule `lumina/copied-label`
compares the tests with the files of French and German. A name every language writes alike, « LinkedIn », passes in a longer
text. When the wording is what is tested, say so — an exception with no reason after its `--` fails the tests:

```js
// eslint-disable-next-line lumina/copied-label -- the translation is what is tested
```

**What it does not prove**: that the text is the right one. `TranslationCompletenessTest` holds that every language has it.
**What the rule does not see**: a text built from pieces, or a part of one in a table. The proof is the trial: on
2026-12-31, all 824 texts of French and German were changed, and one test broke — a button grown too long left the screen.
