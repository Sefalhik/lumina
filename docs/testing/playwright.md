# Testing conventions — Playwright — sessions, helpers and patterns

Part of [Testing conventions](README.md).

## Playwright — authentication
Admin tests reuse a session created once — **never** call the auth helper in `beforeEach` (causes race conditions under `fullyParallel: true`).

```js
import { ADMIN_SESSION } from './helpers/auth.js';

test.use({ adminSession: ADMIN_SESSION }); // never storageState: see below
```

The sessions are created once by `tests/e2e/auth.setup.js` via `GET /e2e/admin-auth` (helper route in `routes/e2e.php`, loaded in `local` and `testing` only), **on the server of every slot the run uses**: a session exists only in the database that created it. They land in `tests/e2e/.auth/slot-<n>/<group>.json`, gitignored.

**A spec never sets `storageState` itself.** `test.use({ storageState })` does not feed the slot-aware fixture of `helpers/test.js`, it *replaces* it — and sends the test to a session that exists in no slot's database. The first version of LUMN-111 did exactly that: every admin spec landed on the login page, while a diagnostic that opened the same files directly found all sixteen sessions valid. The Vitest guard refuses `storageState` in a spec.

The e2e routes call `session()->save()` explicitly after setting session data. It was required under `SESSION_DRIVER=redis`, which writes in `StartSession::terminate()` — after the response is sent — so the browser could follow the redirect before the session existed. The `database` driver adopted on 2026-09-14 writes during the request, so the call is now belt and braces; it is kept because an explicit save before a redirect is never wrong and it keeps the helper independent of the driver in use.

Form-submission tests must run in serial mode to prevent session flash interference between tests of the same file:
```js
test.describe.configure({ mode: 'serial' });
```

## Playwright — one admin session per spec file
`auth.setup.js` creates **one isolated server-side session per spec file that loads admin pages**, per slot (`tests/e2e/helpers/auth.js`). It asks for them without opening a page: a session is a cookie, and forty-four dashboards to draw took Firefox past the time of a test (2027-01-01):

| Session group | Constant | Used by |
|---------------|----------|---------|
| `admin` | `ADMIN_SESSION` | `homepage.spec.js` (its admin describe) |
| `admin-editor` | `ADMIN_EDITOR_SESSION` | `admin/skills-editor.spec.js` |
| `admin-identity` | `ADMIN_IDENTITY_SESSION` | `site-identity.spec.js` |
| `admin-a11y` | `ADMIN_A11Y_SESSION` | `accessibility.spec.js` |
| `admin-experiences` | `ADMIN_EXPERIENCES_SESSION` | `admin/experiences.spec.js` |
| `admin-csp` | `ADMIN_CSP_SESSION` | `content-security-policy.spec.js` |
| `admin-snow` | `ADMIN_SNOW_SESSION` | `dead-channel.spec.js` (its admin describe) |
| `admin-motion` | `ADMIN_MOTION_SESSION` | `motion.spec.js` (its admin describe) |
| `admin-focus` | `ADMIN_FOCUS_SESSION` | `focus-ring.spec.js` (its admin describe) |
| `admin-keyboard` | `ADMIN_KEYBOARD_SESSION` | `keyboard.spec.js` (its admin describes) |
| `admin-spoken` | `ADMIN_SPOKEN_SESSION` | `spoken-text.spec.js` (its admin describe) |

**Why one per file**: two browser contexts created from the same session file send the same session cookie → the same server-side session store. A flash message set by one spec's submission is consumed by the next page load in *any* spec sharing that session, regardless of browser-context isolation. Per-slot databases do not remove this: two spec files of the same slot still run one after another on one database, and a session left with a pending flash is inherited.

**The trap**: this is not limited to specs that submit forms. **Any page load consumes pending flashes**, so a read-only spec steals them too — that is why the axe-core scans need their own session, and why adding three scans on the shared session was enough to break `homepage-form.spec.js`.

**When adding a spec that loads admin pages**, give it its own group: add a constant in `helpers/auth.js` and to `ADMIN_SESSIONS`, then `test.use({ adminSession })` it. Reusing an existing one produces failures in a *different* spec, which is a miserable thing to debug.

## Playwright — e2e helper routes (`routes/e2e.php`)
Loaded in `local` and `testing` **only** — an allowlist in `bootstrap/app.php`.

`GET /e2e/admin-auth` creates an admin, sets the 2FA session flag and logs the caller in: no
password, no TOTP. It is a backdoor, and it must exist nowhere anyone else can reach.

Until 2026-09-14 the guard was the denylist `! app()->environment('production')`, which published
that route on **every environment name nobody had anticipated** — starting with the preprod site,
which is on the public internet. Same reasoning as `config/seo.php` → `public_routes`: a forgotten
denylist entry exposes something, a forgotten allowlist entry hides something.

Consequence for `.env` on any internet-facing host, preprod included: **`APP_ENV=production`**.
Naming an environment after its role rather than its exposure is how the backdoor gets published.

| Route | Purpose |
|-------|---------|
| `GET /e2e/admin-auth` | Creates `e2e-admin@test.local`, assigns admin role, logs in, sets 2FA session flag |
| `GET /e2e/homepage-content` | Returns current FR homepage content as JSON (for test snapshot) |
| `POST /e2e/homepage-content` | Restores FR homepage content from JSON body (for test teardown) |
| `GET /e2e/site-identity` | Returns the current site identity as JSON (for test snapshot) |
| `POST /e2e/site-identity` | Restores the site identity from JSON body (for test teardown) |
| `GET /e2e/shipped-cv/{lang}` | The CV page with the positions of `database/data/experiences.php`, read from the file: no database is touched (LUMN-146) |
| `GET /e2e/environment` | The server's environment, how many entries Telescope has recorded in its database — the effect, not the setting — and whether it serves the Vite dev server. Read by `tested-build.spec.js` (LUMN-106) |

**The two `POST` routes are exempt from CSRF**, route by route (`withoutMiddleware(PreventRequestForgery::class)`). Playwright's `request` fixture holds no CSRF token: until 2026-11-12 both answered **419**, and every restore the suite ran was refused — silently, since no spec looked at the response. PHPUnit could not have caught it: Laravel skips CSRF verification under unit tests. **Every write to an `/e2e/` route is asserted** — `expect((await request.post(…)).ok()).toBe(true)` — and the Vitest guard counts them.

**Specs that mutate site-wide data must restore it after *every* test, not just at the end.** The identity row feeds the footer of every page, so leaving it modified corrupts the next spec file of the same slot that renders a public page.

Note: `two_factor_confirmed_at` is not in `User::$fillable` — assign it directly on the model instance to bypass the guard.

## Playwright — how a test waits

**A test waits for an event, never for a duration it guessed.** On 2026-12-26 one check failed three times in a row
on a pull request that did not touch it: the CI machine was slow that day (LUMN-180). A duration has two ways to be
wrong, and the second is silent:

| On a slow machine | The test |
|---|---|
| "four frames in half a second" | fails, though the snow runs |
| "nothing moves for half a second" | passes, though the page has not started yet |

| To say that… | Write |
|---|---|
| something comes | an assertion that waits: `await expect(locator).toBeVisible()`, or `expect.poll()` for what only a script can read |
| the page has done all it does on its own | `await pageReady(page)` (`helpers/ready.js`): loaded with its fonts, islands mounted, reports of the security policy delivered |
| a timer runs, or is stopped | `await holdTime(page)` before `goto()`, then `await playTime(page, 1000)` (`helpers/time.js`): the timers of a second fire at once, in order, on any machine |
| an animation of the stylesheet plays, or does not | `getAnimations()`: the browser knows it the moment the style applies. The page's clock does not drive it |
| the boot sequence does not play | `await expectNoBootSequence(page)` (`helpers/boot.js`) |
| each section is marked as it is read | `await readThrough(…)` (`helpers/section-spy.js`) |

- **Before saying that something is absent, wait for a sign that it had its chance to come.** Then break the code, so
  that it comes: the test must turn red.
- **What must not change is looked at after the page has drawn**: `await drawn(page)` (`helpers/time.js`), then look. An
  assertion that waits is content at its first look, which can come before the page has heard of the gesture: it reads
  the state of before, and finds it unchanged. A test of LUMN-180 itself did that, and noticed a fault every other time.
- **`expect(await …)` looks once.** Right when nothing can change any more — after `pageReady()`, after `playTime()`,
  for what the server wrote. Wrong everywhere else.
- **An effect shorter than a frame of a slow machine cannot be caught as it plays.** Pause it from the stylesheet
  before it starts, then set its time: `sprawl-intrusion.spec.js`, `error-pages.spec.js`.
- **A test that holds a file back never waits for the page to be loaded**: `goto(…, { waitUntil: 'commit' })`, then
  `waitForRequest()`. In Safari's engine the end of the loading waits for a file asked for before it, here for ever:
  green nine runs out of ten in CI, on 2026-12-26. Aborting the file is no such trap: it answers.
- **To prove that a wait waits, what it waits for never comes, and the wait must give up**: `rejects.toThrow()`. To
  look, after a while, whether it is still waiting is to measure the machine: `waiting.spec.js` did, and missed its
  fault on a slow one.
- **Never compare how many frames or positions were seen on the way**: that is the speed of the machine.

**ESLint refuses** `waitForTimeout`, `networkidle`, `waitForSelector`, `waitForNavigation`, a Playwright assertion
without `await`, and `expect(await locator.isVisible())`. It does not see a look taken through a function of ours.

**Green at the second attempt is red.** CI tries a failed test again to tell one that wavers from one that always
fails, and `failOnFlakyTests` fails the run all the same.

**A failure in CI leaves its report** on the page of the run, for fourteen days: `playwright-<browser>-…`, unzipped
then opened with `npx playwright show-report <folder>`. It holds the trace of the attempt that failed: each gesture
with its time, the console, the error. Neither the page nor the network, which would slow the whole suite: for those, run
the test again here with `--trace on`.

**To try the suite as a slow machine runs it**, tie it to two processors, or give Safari's container a processor and a
half, one test at a time:

```bash
taskset -c 0,1 npx playwright test --retries=0          # Chromium, or Firefox with E2E_BROWSER=firefox
# WebKit: --cpus=1.5 on the container, then --workers=1 — see Playwright — environments
```

## Playwright — the texts of the site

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

**What several specs press or read is found in one place**: the switchers, the menu and the navigation in
`helpers/header.js` (`chooseTheme(page, 'sprawl')`), two tabs of one browser with `openTwoTabs()` in `helpers/open-page.js`.

**A copied text fails `npm run lint:js`** (LUMN-255), which names the key to ask for: the rule `lumina/copied-label`
compares the tests with the files of French and German. A name every language writes alike, « LinkedIn », passes in a longer
text. When the wording is what is tested, say so — an exception with no reason after its `--` fails the tests:

```js
// eslint-disable-next-line lumina/copied-label -- the translation is what is tested
```

**What it does not prove**: that the text is the right one. `TranslationCompletenessTest` holds that every language has it.
**What the rule does not see**: a text built from pieces, or a part of one in a table. The proof is the trial: on
2026-12-31, all 824 texts of French and German were changed, and one test broke — a button grown too long left the screen.

## Playwright — misc patterns
- `fill()` respects HTML `maxlength` — use `locator.evaluate((el) => { el.value = '...' })` to bypass it in tests that check server-side max-length validation
- `context.addInitScript()` applies to all pages created after the call; `page.addInitScript()` applies only to that page
- **`toBeVisible()` does not wait for a fade.** Playwright calls an element visible at any opacity, 0
  included. An axe scan of something that fades in — DaisyUI's dropdowns, for 200 ms — measures it
  half drawn, and fails at random on a fast machine (LUMN-157). Scan it with
  `test.use({ reducedMotion: 'reduce' })` rather than waiting for the animation to end: DaisyUI fades
  only under `prefers-reduced-motion: no-preference`, so the state is final at once, and the site's
  glows freeze at their brightest — the state their contrast is checked in. Waiting for an opacity
  ties the test to how the fade is made. Then check the premise rather than assume it: no animation
  runs in what is scanned (`getAnimations({ subtree: true })`). Without that check, losing the
  emulation fails at random, and only on a fast machine.

## Playwright — boot overlay
Most E2E tests need to skip the boot sequence overlay. Use `page.addInitScript()` **before** `page.goto()`:
```js
await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
await page.goto('/fr/');
```
With it set, the sequence is not even downloaded (`utils/boot-gate.js`). To assert that it does **not**
play, use `expectNoBootSequence()`: [Testing that something is absent](../javascript.md#testing-that-something-is-absent).

When asserting on `[role="option"]`, always scope to the target listbox to avoid matching options from other components on the page:
```js
languageList(page).getByRole('option') // helpers/header.js
```
