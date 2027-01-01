# Architecture — where things live

The rules of the architecture — islands, named routes, the service layer — are in
[CLAUDE.md](../CLAUDE.md#architecture), because every task needs them. This document holds what is
looked up rather than known: the map of the repository, the reasoning behind one routing rule, how
the development server runs, and where the fonts come from.

## Key directories

**A new service, model, controller or rule gets its row here in the same ticket that creates it.**

| Path | Role |
|------|------|
| `app/Http/Controllers/Auth/` | Login, logout, 2FA setup + challenge |
| `app/Http/Controllers/Public/` | Public-facing controllers |
| `app/Http/Controllers/Dashboard/` | Private sections (auth required) |
| `app/Http/Controllers/Admin/` | CMS and user management |
| `app/Http/Requests/Auth/` | `LoginRequest`, `TwoFactorCodeRequest` — validation isolated from controllers |
| `app/Http/Middleware/SetLocale.php` | Sets `App::setLocale()` from `{lang}` route param |
| `app/Http/Middleware/EnsureTwoFactorVerified.php` | 2FA gate — three-state redirect logic |
| `app/Http/Middleware/SecurityHeaders.php` | Sets the security headers on **every** response, error pages, `/up` and the API included — first of the global middleware. Draws the CSP nonce before the view renders (LUMN-37) |
| `app/Services/` | Business logic — unit-tested, no HTTP dependency |
| `app/Services/Auth/LoginService.php` | Post-login redirect resolution (role-based) |
| `app/Services/Auth/AdminAccountService.php` | The rules of that account and its creation, all or nothing; throws `AdminAccountRefused` with a message made to be shown |
| `app/Services/Auth/TwoFactorService.php` | Secret generation, QR SVG, TOTP verify, DB confirm — and a code accepted once: `claim()` records its step in one conditional `UPDATE` (LUMN-91) |
| `app/Services/Auth/AuthThrottleService.php` | Counts failed login and 2FA attempts, says when to refuse the next — keys and limits in `docs/authentication.md` |
| `app/Services/HomepageContentService.php` | The bio's hook and paragraphs, the subtitle, the skills |
| `app/Services/SpokenTextService.php`, `TwoTexts.php`, `app/View/Components/Said.php` | What a voice is given to say |
| `database/data/`, `app/Services/Content/` | What a deployment seeds — homepage, CV —, 24 locales, and what writes and reads those files |
| `app/Console/Concerns/TranslatesFromFrench.php` | What `i18n:translate` and `cms:translate` share as commands: the locales of a run, and the one question asked before spending — the work itself is in their services |
| `app/Console/Commands/CmsExportSeed.php` | Writes them from the database; third step of the content pipeline |
| `app/Console/Commands/AdminCreate.php` | Asks for the administrator of an environment and creates it — see `docs/authentication.md` |
| `app/Services/AnthropicTranslator.php` | The Anthropic API call, shared by both translation commands: a system prompt and a model per context, every key or nothing, a translation that breaks its format refused |
| `app/Services/Translation/` | `i18n:translate` and `cms:translate`'s logic (LUMN-110, LUMN-33): `TranslationPlanner` decides which keys need a translation, `TranslationSources` records which French each was made from, `LangFiles` reads and writes `lang/` and the islands' JSON, `LangFileTranslation` and `CmsTranslation` plan each command, `PlanRunner` prices and applies both; `TranslationPrompt` builds the system prompt, `TranslationContext` (interface, prose), `TextFormat` (Laravel, vue-i18n, plain) and `TranslationModel` name what each request is — see [i18n](i18n/translation.md#translation-commands--shared-infrastructure) |
| `resources/prompts/translation/` | The translation prompts, as text: one per trade (`interface.md`, `prose.md`), one per file syntax (`formats/`), and the rules of every text (`rules.md`) — [Two trades, two prompts, two models](i18n/translation.md#two-trades-two-prompts-two-models) |
| `app/Models/Contracts/TranslatableContent.php` | What a model of `config('i18n.cms_models')` implements; `HasTranslations` fulfils it |
| `lang/.translation-sources.json` | The committed registry of where each translation of `lang/` and the islands comes from |
| `app/Services/Seo/` | `LocalizedUrlService`: canonical, `hreflang`. `ShareCardService`: a shared link's card |
| `app/Services/Http/SecurityHeaders.php` | Decides the security headers from the configuration and two facts of the request — HTTPS or not, the nonce. Refuses any value that would add a directive to a header (LUMN-37) |
| `app/Services/Database/` | Reports lazy loading — [Database](database.md) |
| `app/Services/Smoke/` | `deploy:smoke` — probes a deployed environment from the outside; see `docs/smoke-tests/README.md` |
| `app/Services/SiteIdentityService.php` | Filters the `SiteIdentity` row into renderable links — footer and homepage hero today, `sameAs` next |
| `app/Services/LegalNoticeService.php`, `app/Services/Privacy/`, `app/Http/Middleware/PruneExpiredData.php` | The facts of the legal page (`Public/LegalController`), and the deletion of a visitor's traces once their time is up — [Privacy](privacy.md) |
| `app/Services/CvService.php`, `app/Services/CvLineMap.php` | **CV read side** — shape `Experience` records into rows, and into [the map](cv-timeline.md#the-page). Neither queries |
| `app/Services/ExperienceService.php` | **CV write side** — applies an admin submission onto an `Experience`, keeps it, gives it its slug. Reads `$translatable` from the model. Also shapes the admin index (`adminRows()`) |
| `app/Models/SiteIdentity.php` | Single-row site identity. **Nothing is translated**, `job_title` included — it is a `sameAs` cross-reference key (LUMN-15) |
| `app/Models/Experience.php` | One position in the CV timeline. Partially translated: prose only — `job_title` is a cross-reference key, not prose |
| `app/Http/Controllers/Public/CvController.php` | Public CV page — queries, delegates shaping to `CvService` |
| `app/Http/Controllers/Admin/ExperienceController.php` | CV timeline CRUD — validates, delegates to `ExperienceService`, persists |
| `resources/views/` | Blade templates. `components/`: `<x-said>`, `<x-decor>` — [Screen readers](screen-readers.md) |
| `resources/views/errors/`, `resources/views/layouts/error.blade.php`, `app/Services/ErrorPageService.php` | The error pages: one layout, no query, session or island — any may be what broke (LUMN-105) |
| `resources/js/` | Vue islands + utilities — [JavaScript](javascript.md) |
| `resources/js/utils/` | Pure JS utility modules (unit-tested) |
| `resources/js/i18n/` | vue-i18n locale files — one JSON per locale (24 EU languages) |
| `resources/css/app.css` | Tailwind + DaisyUI entry point (`@import`/`@plugin`); utilities come from there |
| `resources/css/scss/` | Hand-written SCSS — themes and the `_effects.scss` glow/glitch layer |
| `config/themes.php` | The themes — default, favicons — read from `resources/js/themes.json`: one list for all |
| `config/i18n.php` | Supported locales, **indexable locales**, default locale, native names, cache path, `cms_models` list |
| `config/seo.php` | `public_routes` allowlist — route names allowed to carry canonical/`hreflang` — and `indexable`, read from `SITE_INDEXABLE` |
| `config/security-headers.php` | HSTS duration and the content security policy (LUMN-37) |
| `config/php/cli-development.ini` | Not Laravel's: the settings of PHP's command line the tooling needs, installed once per machine as root (README, Installation). Laravel reads only the `.php` files of `config/` (LUMN-153) |
| `lang/fr/` | PHP translation files — French source of truth for Blade `__()` |
| `storage/app/i18n/` | `cms-sources.json`, the registry of where each CMS translation comes from, beside the local database it describes (gitignored) |
| `docs/` | Technical documentation: `CLAUDE.md` is the map, `docs/rules/` the rules each loaded by Claude Code when a file of its domain is read or written, the rest the references — [Rules](rules/README.md) |
| `.claude/rules/` | Symbolic links to the rules of `docs/rules/`, which Claude Code reads there — never copies; checked by `scripts/claude-rules.js` |
| `docs/blog-prep/` | Session brain dumps, one file per session |
| `renovate.json5` | Renovate configuration — see `docs/dependencies/README.md` |
| `scripts/` | Dev tooling scripts (coverage check, audit, E2E preflight, advisory audit against `accepted-advisories.json`, verified FrankenPHP update, JIRA's `jira-*.sh`, `deployed-issues.sh`, `released-issues.sh`, `version-commit.sh`, `probe-site.sh`, the deployment scripts `release.sh` → `deploy.sh`, `rollback.sh` and their SSH gate `deploy-gate.sh`, `check-deploy-key.sh`, `watch-switch.sh`, CI's `e2e-jobs.js`, `install-browser-packages.sh`, the theme contrasts `palette-contrast.js`, the check of the boot origins `verify-boot-origins.js`, Claude Code's rules `claude-rules.js`, the readers of the PostgreSQL major `postgres-version.js` and of the pinned actions `pinned-actions.js`, the age of the versions a branch adds to the lock files `lock-ages.js`, what loads a package `loads-module.js`, the requirers of a copy `lock-requirers.js`, our ESLint rule `eslint/`) — linted by ESLint, tested by Vitest in `scripts/__tests__/` |
| `app/Enums/` | PHP backed enums — single source of truth for constrained value sets, optionally shared with JS via a `forJs()` method (e.g., `SkillIcon`) |
| `app/Rules/` | Custom Laravel validation rules — framework-agnostic, fully unit-tested (e.g., `ValidSkillsJson`, `ProfileUrl`) |

## Route parameters and the `{lang}` prefix

Laravel passes route parameters to a controller **positionally**. Every public and admin route sits
under `Route::prefix('{lang}')`, so `{lang}` would arrive as the *first* argument of any action — an
action typed `edit(Experience $experience)` receives the locale string instead of the bound model.

`SetLocale` therefore calls `$request->route()?->forgetParameter('lang')` once it has set the locale
and the URL default. Without it, every controller taking a route-model-bound parameter would need a
`string $lang` first argument, spreading a routing detail through the whole controller layer.

Safe because nothing reads the parameter afterwards: URL generation goes through
`URL::defaults(['lang' => …])`, and `LocalizedUrlService` always passes an explicit `lang` when
building alternates.

## The development server

**`npm start` serves the site the way `.env` describes it** — HTTPS, the real host, a session cookie
bound to `dev.cardascia-it.org` — through the repository's `Caddyfile` and Octane's worker
(configuration in `config/octane.php`). The workers keep the application booted, so the `Caddyfile`
restarts them when the code changes: its `watch` directives, FrankenPHP's own watcher, logged as
`filesystem changes detected`. They repeat the `watch` list of `config/octane.php`, which
`octane:start --watch` feeds to the same watcher; `DevServerWatchParityTest` fails when the two
differ.

**PHP's development settings are in the `Caddyfile` too**, in the `php_ini` block of its
`frankenphp` option: errors shown, assertions on, OPcache revalidating every file, 512 MB,
Europe/Paris, no `X-Powered-By`. They are read by the server that `npm start` runs, and by no other
PHP. `DevServerPhpSettingsTest` starts FrankenPHP with that block and asks every setting back — a
key PHP does not know is ignored without a word; it is skipped where there is no binary, CI
included. Until LUMN-153 they were in a directory named by `PHP_INI_SCAN_DIR` in `.env` — which
`npm start` never applied, and which reached every PHP the application started, leaving it without
its extensions: [No `PHP_INI_SCAN_DIR`](quality/audit-and-analysis.md#no-php_ini_scan_dir).

`php artisan octane:start` serves plain HTTP on `127.0.0.1`, where a browser refuses a cookie bound
to another domain, and shows the restarts only with `--log-level=info`. It runs Octane's own
`Caddyfile`, so PHP's defaults rather than the development settings. Octane's Node watcher, the
one that needs `chokidar`, only serves Swoole and RoadRunner: `chokidar` is not a dependency of this
project (LUMN-88).

Worker mode keeps the application booted between requests: state kept in a static property or a
singleton outlives the request that set it. Production does not run Octane — Apache serves PHP over
FastCGI ([Deployment](deployment/README.md)) — so a bug of that kind shows in development only, and is
still a bug.

## Fonts

**The site serves its own fonts. Never load one from Google Fonts**, nor from any other font CDN: each
page would send the visitor's IP address to Google, a transfer of personal data the GDPR does not
allow without consent — the Munich regional court ruled so in January 2022, about Google Fonts loaded
exactly this way. The content security policy enforces it: `font-src` and `style-src` allow `'self'`
alone (`config/security-headers.php`), and `tests/e2e/content-security-policy.spec.js` fails on any
request to Google's font hosts (LUMN-102).

The fonts come from [Fontsource](https://fontsource.org) packages, imported at the top of
`resources/css/app.css` — the one stylesheet every layout loads, the authentication one included,
which loads no JavaScript. Vite fingerprints the files, and Renovate updates the packages.

| Font | Package | Used for | Licence |
|---|---|---|---|
| Space Mono | `@fontsource/space-mono` (regular and bold imported) | headings — Sprawl; buttons in its regular weight (LUMN-103) | SIL OFL 1.1 |
| Orbitron | `@fontsource-variable/orbitron` | headings — Neon Noir | SIL OFL 1.1 |
| Cinzel | `@fontsource-variable/cinzel` | headings — steampunk | SIL OFL 1.1 |
| Share Tech Mono | `@fontsource/share-tech-mono` | body text, every theme | SIL OFL 1.1 |
| VT323 | `@fontsource/vt323` | `.font-pixel` in Sprawl (`--font-pixel`): the hero's command prompt; other themes fall back to their body font. `.font-vt323` is used by no page | SIL OFL 1.1 |

**A variable font is named after its package, not after the font**: `'Orbitron Variable'`,
`'Cinzel Variable'`. Written `'Orbitron'`, the browser silently falls back to `monospace`. Two tests
catch it: `scripts/__tests__/fonts.test.js` fails on a family the stylesheets name that no imported
package declares, and `tests/e2e/fonts.spec.js` checks the font each theme actually renders.

Each package is split by alphabet (`unicode-range`): a browser downloads only the subsets a page
uses, and a declared font no page uses costs nothing. **Coverage is narrower than the 24 locales**,
exactly as it was with Google's files: Orbitron and Share Tech Mono cover basic Latin only, Cinzel
adds Latin Extended, VT323 Latin Extended and Vietnamese, and none covers Greek or Cyrillic. A
letter outside a font's range — `ł`, `ř` or `ő` in Orbitron, any letter of an `el` or `bg` page —
is drawn in the next font of the stack, the system one.

**Adding a font**: check its licence allows self-hosting; install its Fontsource package (the
`-variable` one when it exists — one file for every weight); `@import` it in `resources/css/app.css`;
use the family name its `index.css` declares; add its row here. Nothing changes in the content
security policy.
