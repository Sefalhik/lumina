# Environment variables

`.env.example` declares **which** variables exist. This file says what each one means and, for the
ones a server needs, **where its value comes from** — never the value itself.

They are grouped by where the value originates rather than by the feature that reads them.
That grouping is the useful one in practice: "what do I have to put in this file, and who gives it
to me" is the question being asked, and it is also what makes the last table — the variables that
must **never** exist on a server — a group rather than a footnote.

`tests/Feature/Documentation/EnvironmentVariablesTest.php` fails on a variable declared in
`.env.example` and missing here, and on a credential carrying a value in the example file.

A credential also has its row in [Security incident](security-incident.md#3-replace): where it lives, how to change it,
what that breaks.

Related: [Deployment](deployment/README.md) for the sequence and the server settings,
[the preprod `.env` ready to fill](deployment/environments.md#the-preprod-env-ready-to-fill), and
[One driver everywhere](deployment/environments.md#one-driver-everywhere) for why session, cache and queue are
the same in every environment that serves a browser.

## Decided per environment

| Variable | Preprod value | Notes |
|---|---|---|
| `APP_ENV` | `production` | **See the warning below.** Not `preprod` |
| `APP_DEBUG` | `false` | A stack trace on a public URL names paths, packages and queries |
| `APP_URL` | the site's own https URL | Used by every generated absolute URL and by the sitemap |
| `LOG_LEVEL` | `warning` | `debug` on a public site writes a lot, and writes things worth not writing |
| `SESSION_DOMAIN` | the site's hostname | A mismatch here is a silent "login does nothing" |
| `SESSION_SECURE_COOKIE` | `true` | The host sets `HTTPS=on` itself; no trusted proxy is needed — see [Traps](deployment/history.md#traps-this-file-exists-because-of) |
| `SITE_INDEXABLE` | absent, or `false` | Whether search engines may index the site: `false` sends `X-Robots-Tag: noindex, nofollow` on every response. **Absent or misspelt reads as `false`**, so preprod needs nothing. Production goes live without it too, and gets `true` the day its content deserves an index — one line, no deployment of code. Never deduced from `APP_ENV`. See [SEO conventions](seo-conventions.md#indexing-is-decided-by-one-variable) |

> ⚠️ **`APP_ENV` must be `production` on every internet-facing host, preprod included.**
> `routes/e2e.php` defines `GET /e2e/admin-auth`, which creates an admin account, sets
> the 2FA session flag and logs the caller in — no password, no TOTP. It is loaded on
> an **allowlist** of `local` and `testing` (`bootstrap/app.php`). Any other value keeps
> it off, but `production` is the one that also turns off debug output and matches what
> the framework itself expects. Naming the environment after its role instead of its
> exposure is how a backdoor ends up on a public URL.

## Generated on the machine

| Variable | How |
|---|---|
| `APP_KEY` | `php artisan key:generate` — **once per environment**, never copied between them. Changing it invalidates every session and every encrypted column |

## From the alwaysdata admin panel

| Variable | Where |
|---|---|
| `DB_CONNECTION` | `pgsql` |
| `DB_HOST`, `DB_PORT` | *Databases → PostgreSQL* |
| `DB_HOST` | `postgresql-cardascia-it.alwaysdata.net` — resolves to the account's PostgreSQL server |
| `DB_DATABASE` | **`cardascia-it_preprod`** — the forced prefix is the *account name*, hyphen included. Not `cardascia_it_`: that spelling cost a `database does not exist` on the first deployment |
| `DB_USERNAME` | **One user per environment** — `cardascia-it_preprod` here, its own for production. A leaked preprod `.env` then grants nothing on production, and revoking one touches neither the other nor the account's own user |
| `DB_PASSWORD` | Set from the panel; it is not displayed, only replaced |

The database was created with locale **`C.UTF-8`** rather than a language-specific one.
The site serves 24 languages, so no single collation is the right one for its content,
and `C.UTF-8` is the only choice immune to the glibc collation-version breakage that
silently corrupts indexes when the host upgrades its C library. Sorting for display is
the application's job, not the database's.

## Chosen once, and the same everywhere

| Variable | Value | Why |
|---|---|---|
| `SESSION_DRIVER` | `database` | See [One driver everywhere](deployment/environments.md#one-driver-everywhere) |
| `CACHE_STORE` | `database` | Same |
| `QUEUE_CONNECTION` | `sync` | There is not one job in this application |
| `APP_MAINTENANCE_DRIVER` | `file` | Maintenance mode is often engaged *because* the database is unavailable. A maintenance page that needs the database to render is a maintenance page that will not render |

## The administrator is no variable

No address, no name and above all no password: `php artisan admin:create` asks for them (LUMN-168) —
[The administrator account](authentication.md#the-administrator-account). They were three variables, read
by a seeder that fell back on credentials written in this public repository as soon as the configuration
was cached. An `ADMIN_…` line still in a `.env` is read by nothing: delete it.

## The application's own settings, the same everywhere

These would be this project's knobs rather than the framework's: none secret, none differing between
environments. **There is none left**, and that is the rule this section states — a value that never
varies has no business being decided per environment. The last one, `ANTHROPIC_MODEL`, went to
`config/i18n.php` with LUMN-33: the translation models are chosen by a measure, one per kind of
text, and that choice belongs to the repository — [Two trades, two prompts, two models](i18n/translation.md#two-trades-two-prompts-two-models).

## Left at Laravel's default, on purpose

`APP_NAME`, `APP_LOCALE`, `APP_FALLBACK_LOCALE`, `APP_FAKER_LOCALE`, `BCRYPT_ROUNDS`, `LOG_CHANNEL`,
`LOG_DEPRECATIONS_CHANNEL`, `SESSION_LIFETIME`, `SESSION_ENCRYPT`, `SESSION_PATH`,
`BROADCAST_CONNECTION`, `FILESYSTEM_DISK`, `MAIL_MAILER`, `MAIL_SCHEME`, `MAIL_HOST`, `MAIL_PORT`,
`MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `VITE_APP_NAME`.

They are listed here rather than omitted so that this file answers for **every** line of
`.env.example` — an undocumented variable and a deliberately-default one look identical otherwise,
and only one of the two is fine.

Two of them are worth a sentence anyway:

- **`APP_LOCALE` decides nothing on a public page.** `SetLocale` reads the `{lang}` route prefix, and
  `LocaleResolver` reads `Accept-Language` on `/`. The framework default only shows through for
  something rendered outside a request, such as a console command.
- **`MAIL_MAILER=log` is the current state of the mail story**: nothing is sent, and mail is written
  to the log. The day it changes, `SmokeCoverageTest` fails and asks for a probe — see
  [Smoke tests](smoke-tests/probes.md#when-a-new-capability-needs-a-probe).

## Deliberately absent from preprod and production

| Variable | Why |
|---|---|
| `ANTHROPIC_API_KEY` | Since LUMN-29 the translated content ships **with the deployment**, in `database/data/homepage-content.php`. Neither `i18n:translate` nor `cms:translate` runs on a server. A key that is never used can only be leaked |
| `OCTANE_SERVER`, `OCTANE_HTTPS` | Octane is the development server. alwaysdata serves through Apache |
| `SMOKE_BASIC_USER`, `SMOKE_BASIC_PASSWORD`, `SMOKE_TIMEOUT` | `deploy:smoke` looks at a deployment **from the outside**, so it runs on a developer's machine or a CI runner — never on the server it probes. Putting the Basic credentials in the server's `.env` would store the password to the door inside the room it guards, for a command that host never runs. Same reasoning as `ANTHROPIC_API_KEY` above. In CI they are GitHub environment secrets |

FrankenPHP's development settings are no variable at all: they are in the `php_ini` block of the
`Caddyfile`, which `npm start` alone reads —
[The development server](architecture.md#the-development-server). Until LUMN-153 `.env` named their
directory in `PHP_INI_SCAN_DIR`, which reached every PHP the application started and left it without
its extensions.
