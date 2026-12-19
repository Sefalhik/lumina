# Privacy — what the site keeps about a visitor

The reference behind the page `/{lang}/legal`: the legal notice, then the privacy policy (LUMN-123).
**Read it before storing anything new about a visitor**, in a log, a table, a cookie or the browser —
the page declares every one of them, and tests compare the two.

## The rule: the page cannot lie

A privacy policy is written once, and the site goes on changing. So nothing that could make the page
false is written in its text:

| What the page states | Where it comes from |
|---|---|
| The publisher's name and address | `SiteIdentity`, edited in the administration — [Site identity](site-identity.md) |
| How long the application's logs are kept | `config('logging.channels.daily.days')`, the value the application applies |
| The session, its duration and its cookie | `config/session.php` |
| What the scripts store in the browser | `LegalNoticeService::STORED`, compared with the scripts by `PersonalDataRegistryTest` |
| The host, its logs and its backups | `config/legal.php` — facts of the account, see [The server's side](#the-servers-side) |

`LegalNoticeService` gathers them, `lang/fr/legal.php` holds the sentences, and
`resources/views/legal.blade.php` puts one into the other. `tests/e2e/legal.spec.js` then makes a
real visit and compares what the browser holds with what the page declares.

## What is kept, and for how long

| Trace | Holds | Deleted |
|---|---|---|
| The server's logs | IP address, date, URL, referrer, user agent | by alwaysdata, after 30 days |
| The application's logs | the IP address of a refused or locked-out login (`AuthThrottleService`) | after 30 days, by `ExpiredDataPruner` |
| The `cache` table | the same address, in the key that counts the failures | an hour at most after the failure, then by `ExpiredDataPruner` |
| The `sessions` table | IP address, user agent, last page seen | by Laravel, after `SESSION_LIFETIME` |
| The backups | all of the above, and the mail | by alwaysdata, after 30 days |

**The durations add up.** A backup made on the last day of a log keeps it for as long as backups are
kept: the last copy goes after about 60 days, and that is the figure the page gives.

### Deleted by age, by the visits

Two traces outlived their duration until LUMN-123, and nothing showed it:

- **Monolog's `days` counts files, not days.** It keeps the last N files, and the application only
  writes one on a day when something is logged. Measured on preprod on 2026-12-19: a log of
  September 14th was still there.
- **An expired cache row is deleted only when its own key is read again** — never, for an address that
  failed to log in once and left.

`ExpiredDataPruner` deletes both by age. `PruneExpiredData`, a middleware of the `web` group, calls it
after one response in fifty, the way Laravel sweeps its sessions. **Not a scheduled task, on purpose**:
no scheduler runs on the server, and one would have to be set up, then watched — its silence would
look exactly like success. The site answers several hundred requests a day, so a trace leaves within
hours. A failure is logged as an error, and never reaches the visitor.

It also runs on a developer's machine: a log older than 30 days leaves `storage/logs` there too. The
test suite draws no visit (`Lottery::alwaysLose()` in `tests/TestCase.php`), so no test deletes one.

## The server's side

Measured on the account on 2026-12-19, and stated by `config/legal.php`. **Change a setting at
alwaysdata, change it there the same day**: nothing can compare the two.

- **HTTP logs: 30 days**, set in the panel. `~/admin/logs/http/<year>` held one file a day, the oldest
  31 days old.
- **The backups contain the logs**: `~/admin/backup/<day>/files/admin/logs` exists, beside the database
  and the mail. They are kept 30 days.
- **The data stays in France**: alwaysdata's servers and backups are in the Paris region.

## Changing the text

1. Write the French, in `lang/fr/legal.php` — with a no-break space before a colon, which otherwise
   starts a line alone.
2. `LegalTextDateTest` fails: set the new date in `config/legal.php`, then its two constants.
3. Run `php artisan i18n:translate` and have the five indexable languages read:
   [Internationalisation](i18n/README.md). Every translation says that the French prevails, and links
   to it. `TranslationCompletenessTest` fails while a language owes a key: Laravel would show the French
   in its place, in silence.

## The legal ground

Checked at the source, on 2026-11-14 and 2026-12-19.

- **No postal address and no phone number of the publisher.** LCEN, article 1-1, II: someone who
  publishes on a non-professional basis may give only the host's, once the host knows who they are —
  it does. "Non-professional" is not defined by the text. **The day the site serves a paid activity,
  article 1-1, I applies** and both become mandatory.
- **No consent banner.** The CNIL's guidelines on cookies (§ 49) exempt what authenticates and what
  remembers a choice of language or presentation. Its recommendation, consolidated in January 2026,
  still advises to mention them: the page does. **A measure of audience would change this.**
- **30 days of logs, not the CNIL's six months to a year.** That recommendation (2021-122, § 2) is
  about tracing what *authorised users* do in an information system, and leaves out the logs of
  network equipment. It is not prescriptive either. The logs of a showcase site's visitors are
  another matter, where the GDPR asks for the shortest useful duration.
