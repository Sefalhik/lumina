# cardascia-it.org

Personal website and portfolio of **Laurent Bernard-Cardascia** — Lead Developer.

## Stack

| Layer | Technology |
|-------|------------|
| Backend | Laravel 13, PHP (the version in `.php-version`), PostgreSQL 18 (production; 19 accepted on a developer machine) |
| Server | FrankenPHP via Laravel Octane (worker mode) |
| Auth | Laravel Sanctum (session-based) + TOTP 2FA enforced for admin |
| Roles | `spatie/laravel-permission` — `admin`, `maintainer`, `member`, `public` |
| Frontend | Blade (SSR/SEO) + Vue 3.5 islands (`<script setup>`) |
| Assets | Vite 8, Tailwind CSS v4, DaisyUI v5, SCSS |
| Named routes | Ziggy 2.x — `route()` helper shared from Blade to JS |
| Monitoring | Laravel Telescope (dev only — entries older than 48h pruned daily) |

## Requirements

- PHP command line, the version written in `.php-version`, with `pdo_pgsql` and `pcov` — `composer install` names any other extension
  missing
- Composer 2
- PostgreSQL 18 or later (local port: 5433) — production runs 18
- Node.js, the major written in `.nvmrc` — `engines` in `package.json` holds it as a floor
- [mkcert](https://github.com/FiloSottile/mkcert) for local HTTPS, and `certutil` (`nss-tools` on
  Fedora, `libnss3-tools` on Debian) to trust it without root
- `curl`, `jq` and `sha256sum`, which fetch and verify the FrankenPHP binary
- `setcap` (`libcap`), and an entry in `/etc/hosts`

## Installation

A fresh clone, from nothing to `npm start`. Steps marked **root** change the machine rather than the
repository; each is needed once per machine.

1. **PHP's command line, set for development — root.** A distribution's default `php.ini` is a
   production one: on Fedora, PCOV is off (the tests and the pre-commit hook then run nothing),
   128 MB stops PHPStan, and assertions are compiled away. The settings are in the repository:

   ```bash
   sudo install -D -m 644 config/php/cli-development.ini /etc/php.d/99-lumina.ini
   # Debian, Ubuntu: /etc/php/<version>/cli/conf.d/99-lumina.ini — `php --ini` names the directory elsewhere
   ```

2. **Dependencies.**

   ```bash
   composer install
   npm install
   ```

3. **Environment.** Copy the example, then fill in `DB_USERNAME`, `DB_PASSWORD` and the `ADMIN_*`
   block, which seeds the admin account — [Environment variables](docs/environment-variables.md).

   ```bash
   cp .env.example .env
   php artisan key:generate
   ```

4. **Database.** A PostgreSQL role and a database it owns, on port 5433, as `.env` names them; then
   the schema, the admin account and the homepage content:

   ```bash
   createdb -h 127.0.0.1 -p 5433 cardascia_it
   php artisan migrate
   php artisan db:seed
   ```

5. **The FrankenPHP binary.** Fetched from its GitHub release and verified — origin, release age,
   SHA-256 — by the same script that updates it:
   [The FrankenPHP binary](docs/dependencies/frankenphp.md#the-frankenphp-binary).

   ```bash
   npm run update:frankenphp
   ```

6. **Port 443 for the binary — root.** The capability belongs to the file, and is lost each time the
   binary is replaced: `npm run update:frankenphp` restores it when it can, and prints this command
   when it cannot.

   ```bash
   sudo setcap cap_net_bind_service=+ep ./frankenphp
   ```

7. **Octane's worker**, which FrankenPHP starts the application with. Generated, so not in the
   repository: a copy of Octane's own.

   ```bash
   cp vendor/laravel/octane/src/Commands/stubs/frankenphp-worker.php public/frankenphp-worker.php
   ```

8. **Certificates.** mkcert's authority, trusted by the browser, and a certificate for the
   development host. `TRUST_STORES=nss` puts the authority in the browsers' own stores only, without
   root; `mkcert -install` alone writes it to the system's, which takes root. Vite runs
   `mkcert -install` on its own at each start: keep the variable exported in the shell that runs
   `npm start`.

   ```bash
   export TRUST_STORES=nss
   mkcert -install
   mkdir -p storage/certs
   mkcert -cert-file storage/certs/cert.pem -key-file storage/certs/key.pem dev.cardascia-it.org
   ```

9. **The host name — root.** Add this line to `/etc/hosts`:

   ```
   127.0.0.1 dev.cardascia-it.org
   ```

10. **Start**: `npm start`, then <https://dev.cardascia-it.org>. PHP's development settings for the
    server are in the `Caddyfile`, and need no step:
    [The development server](docs/architecture.md#the-development-server).

## Admin CMS

The admin panel (`/{lang}/admin/`) lets the `admin` role manage site content without touching the codebase.

| Section | Route | What's editable |
|---------|-------|-----------------|
| Homepage | `GET/POST /{lang}/admin/homepage` | Tagline, subtitle, bio, meta description, skills grid |

### Skills grid
The skills section on the homepage is managed via a drag-and-drop editor (`SkillsEditor` Vue component). Each category has:
- A decorative icon (picked from a curated glyph set — `App\Enums\SkillIcon`)
- A name
- A list of technology labels (drag-sortable within the category)

The `skills` field is stored as a JSON column via `spatie/laravel-translatable` — one JSON value per locale. Server-side validation is enforced by `App\Rules\ValidSkillsJson`.

After editing content in the CMS, run `php artisan cms:translate` to propagate French content to the 23 other EU locales.

## i18n translation commands

Two Artisan commands translate content from French (source of truth) to all 23 other EU locales via the Anthropic API. Both require `ANTHROPIC_API_KEY` in `.env`.

```bash
php artisan i18n:translate              # Translate lang/fr/*.php + resources/js/i18n/fr.json — shows the plan, asks once
php artisan i18n:translate --locale=de  # Single locale
php artisan i18n:translate --dry-run    # The plan only: no API call, no file written
php artisan i18n:translate --yes        # Accept the plan without asking — required outside a terminal
php artisan i18n:translate --force      # Translate every key again, not only those that need it

php artisan cms:translate               # Translate CMS DB content (HomepageContent, Experience)
php artisan cms:translate --locale=de   # Single locale
php artisan cms:translate --dry-run     # Preview without API calls or DB writes
php artisan cms:translate --force       # Translate every field again
```

Only what needs it is translated: a missing key, a key whose French changed, or one a failed run
left owed. The translations in the repository — and, for CMS content, in the database — are the
reference: nothing expires, and a correction made by hand survives. Details, and the registry
`lang/.translation-sources.json` to commit with the files: [docs/i18n/README.md](docs/i18n/README.md).

The list of CMS models to translate is declared in `config/i18n.php` under `cms_models`.

## Development

```bash
npm start
```

Starts FrankenPHP (HTTPS on `https://dev.cardascia-it.org`) and Vite HMR in parallel. What it needs
the first time is in [Installation](#installation).

## Authentication

All auth routes (`/login`, `/logout`, `/two-factor/*`) are under the `/{lang}/` prefix and fully localised.

The admin access chain enforces three middleware in order: `auth` → `role:admin` → `two_factor_verified`.

| Step | Route | Description |
|------|-------|-------------|
| Login | `GET/POST /{lang}/login` | Credential check — session-based |
| 2FA setup | `GET/POST /{lang}/two-factor/setup` | First-time TOTP enrolment (QR + manual key) |
| 2FA challenge | `GET/POST /{lang}/two-factor/challenge` | Per-session TOTP verification |
| Admin | `GET /{lang}/admin` | Accessible only after all three steps |

Admin credentials are seeded from `.env`:

| Variable | Description |
|----------|-------------|
| `ADMIN_EMAIL` | Admin account email |
| `ADMIN_NAME` | Admin account display name |
| `ADMIN_PASSWORD` | Admin account password (min. 12 chars recommended) |

## Themes

Three retro-futuristic themes selectable via the navbar switcher:

| Theme | Vibe |
|-------|------|
| **Sprawl** | Gibson cyberpunk — terminal green, scanlines, RGB glitch, CRT flicker |
| **Steampunk** | Victorian industrial — brass, copper, Cinzel typography |
| **Neon Noir** | Blade Runner — cyan/magenta, animated rain, scanlines |

## Roles

| Role | Access |
|------|--------|
| `admin` | Everything — monitoring (Telescope), private tools, CMS |
| `maintainer` | Private sections in read-only |
| `member` | Semi-private sections |
| `public` | CV, blog, projects |

## Code Quality

```bash
# Full audit (recommended before pushing)
npm run check:full     # ESLint + Stylelint + PHPStan + PHPUnit + Vitest + Playwright (~40s)

# Linting & formatting
npm run lint:js        # ESLint — check JS + Vue (eslint:recommended + vue3-recommended + vuejs-accessibility)
npm run lint:js:fix    # ESLint — auto-fix
npm run lint:scss      # Stylelint — check SCSS
npm run lint:fix       # Stylelint — auto-fix SCSS
npm run format         # Prettier — format SCSS, Vue, JS
./vendor/bin/pint      # Laravel Pint — format PHP (PSR-12)

# Static analysis — PHPStan (larastan/larastan)
composer analyse       # app/ at level 8, then tests/ at level 5 (two configs in sequence)

# Tests — JS (Vitest)
npm run test:unit               # Vitest — watch mode
npm run test:unit:run           # Vitest — single run
npm run test:unit:coverage      # Vitest — single run + coverage (80% threshold enforced)

# Tests — E2E (Playwright)
npm run test:e2e                # Playwright — headless (starts its own server on :8001)
npm run test:e2e:ui             # Playwright — interactive UI mode

# Tests — PHP (PHPUnit + PCOV)
composer test                   # Full test suite (Unit + Feature)
composer test:unit              # Unit suite only
composer test:coverage          # Unit suite + line coverage enforcement (≥ 80%)
# Branch coverage, on demand with Xdebug: docs/testing/doctrine.md, "Branches — Xdebug, on demand"
```

The pre-commit hook (Husky + lint-staged) runs lint-staged, JS coverage, and PHP coverage
automatically on each `git commit`. Coverage gates block the commit if thresholds are not met.

### E2E prerequisite (one-time setup)

E2E tests use a dedicated database and start their own server on port 8001 — the dev server does not need to be running.

```bash
createdb -h 127.0.0.1 -p 5433 -U <your_pg_user> cardascia_it_e2e
```

## Maintenance

### FrankenPHP

The `./frankenphp` binary is a standalone file versioned separately from Composer/npm. To update it:

```bash
npm run update:frankenphp                         # Interactive — shows current vs latest, asks confirmation
npm run update:frankenphp -- --force              # Non-interactive (CI/CD) — skips the prompt, never a verification
npm run update:frankenphp -- --min-release-age=0  # Install a release younger than the project's release age
```

The script detects the current platform, asks `php/frankenphp` for its latest release, and replaces the binary only once three checks have passed: the answer and the download address are that repository's own, the release is at least as old as the `min-release-age` of `.npmrc` (3 days — a younger one is held back, not refused), and the downloaded file has the SHA-256 GitHub publishes for it. It needs `curl`, `jq`, and `sha256sum` or `shasum`. What each check covers, and what it does not, is in [`docs/dependencies/frankenphp.md`](docs/dependencies/frankenphp.md#the-frankenphp-binary).

It also tries to re-apply `cap_net_bind_service` — the Linux capability required to bind port 443 is tied to the binary inode and is lost whenever the file is replaced. Where it cannot, without `sudo`, it prints the command to run as root. Run without a binary in place, it installs the first one, with the same checks: [Installation](#installation), step 5.

## Continuous integration

GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every PR targeting `main`, on every push to `main`, and on demand from the Actions tab.

`php`, `js` and a dependency review in parallel, `e2e` after `php` passes:

| Job | What runs |
|-----|-----------|
| PHP | PHPStan (app level 8 + tests level 5) → PHPUnit + PCOV coverage (80% threshold enforced) |
| JS | ESLint → Stylelint → Vitest |
| E2E | Playwright Chromium against a dedicated `cardascia_it_e2e` PostgreSQL database |
| Security | On pull requests: fails when the change introduces a dependency with a known vulnerability |
