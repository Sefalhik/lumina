# CV timeline (`Experience`)

Delivered by LUMN-18. First entity of the CV page; the pattern below is meant to be replicated for
education, certifications and skills.

## Partial translation — decided at design time

| Field | Translated | Why |
|-------|-----------|-----|
| `employer`, `location` | no | proper nouns and geography |
| `started_at`, `ended_at` | no | dates |
| **`job_title`** | **no** | it is written in English, the language of the trade, and read as it is on every page (decided on 2026-12-28, LUMN-146). The page marks it `lang="en"`, so that a screen reader does not pronounce it in the language around it |
| `description`, `achievements` | yes | prose |

`ExperienceService` reads this split from the model's `$translatable` rather than repeating it, so
changing the model alone changes the service's behaviour — and fails the two tests that guard the
decision.

Declaring `$translatable` is only half of it: `Experience::class` must also sit in
`config('i18n.cms_models')`, or `cms:translate` never walks it. That second half was missed when
LUMN-18 shipped and added on 2026-09-13 — the model was translatable and untranslated for a day,
with nothing reporting it.

## The slug: what a position is recognised by

`slug` names a position from one environment to the next — `sncf-2018` — where its `id` differs.
Left empty in the form, it is proposed from the employer and the first year, numbered when taken
(`ExperienceService::save()`). It never follows a corrected employer: changing it by hand makes
it another position for the next deployment, which would create the old one again.

## Delivering the timeline

The positions ship with the deployment, as the homepage does and for the same reasons:
[Why the translations are committed](homepage-content.md#why-the-translations-are-committed).

```bash
# 1. enter or edit the positions, in French, in the administration — locally
php artisan cms:translate                  # the only API call
php artisan cms:export-seed experiences    # freeze them in database/data/experiences.php
# 2. read the five indexable locales in the diff, then commit the file
```

**The export refuses an incomplete timeline**, and writes nothing then: no position, a locale the site
does not serve, or prose that exists in some locales and not in all 24. Prose that is absent
altogether is a choice, and passes. French edited after `cms:translate` is not seen: run it again first.

**The file itself is tested**, since it can be edited after the export. `ShippedExperiencesTest` refuses a
missing language, French left in another one, a lost paragraph or achievement, contact details and markup.
`/e2e/shipped-cv/{lang}`, a page of `routes/e2e.php`, shows the file in a browser without touching a database:
`cv.spec.js` measures it in the 24 languages, `accessibility.spec.js` scans it.

**`ExperienceSeeder` only adds.** At every deployment it creates the positions whose slug is not in the
database, all or none, and never touches one that is there. Two consequences:

- a correction made in the file does not reach an environment that already has the position: it is
  made in its administration;
- **a position deleted online comes back at the next deployment** while the file still holds it.
  Remove it from the file as well.

Positions are written in the order they were created, because two that start the same month are told
apart by their `id`: [Ordering lives in two places](#ordering-lives-in-two-places-deliberately).

## The page

A career is drawn as the map of a railway line (LUMN-175). Three parts, all Blade, no island:

| Part | Component | Shown |
|---|---|---|
| the map | `<x-cv.map>` | from 1280 pixels, two to nine positions |
| the upright line | `<x-cv.stop>` | always; sticky beside the positions from 1024 pixels |
| the positions | `<x-cv.position>` | always |

**Which line a position is on is computed, never entered.** One that was still held when a later one
started has a line of its own; a shared month is a handover, not an overlap. `CvLineMap` decides, gives
every coordinate, and knows neither the request nor the clock. The view writes them as SVG attributes: the
security policy refuses `style`.

**The map is a double.** It is `aria-hidden` and out of the keyboard's way; the upright line is the
navigation, and says "in parallel" in words. Anything added to the map alone is unknown to a screen reader.

**What the form's text becomes** (`CvService`): paragraphs are separated by a blank line, and the first
one is the hook when others follow it. Each line of the achievements is one, with or without its dash.

**Durations come from ICU**, plurals included, hence `ext-intl` in `composer.json`. Both months count, as on
LinkedIn: the two pages are read side by side. Maltese and Irish are partly abbreviated: ICU has no more.

**The names of the map use the body font**, the same in the three themes: with Neon Noir's, two of them would
touch. Longer than three lines of 17 characters, a name is cut there, and whole in the line beside.

The position being read is marked by `utils/section-spy.js`, shared with the legal page: `aria-current` on
the entry, `data-reading` on the section.

## A null `ended_at` means "still in this position"

A business state, not missing data. It is named rather than implied: `isCurrent()`,
`scopeCurrent()`, a comment on the column, and tests asserting both. See the memory rule on
explicit NULL semantics — an implicit one is re-explained at every reading.

## Ordering lives in two places, deliberately

`Experience::scopeMostRecentFirst()` orders by `started_at` then `id`; `CvService::timeline()`
sorts by `started_at` alone. The second does not override the first — **PHP 8 sorts are stable**,
so positions starting the same month keep the order the query gave them and the `id` tie-breaker
survives.

Both are load-bearing: the service sort makes the page correct whatever the caller hands over, the
scope makes it deterministic. Swapping either for an unstable sort loses the tie-breaker silently.

## The period sentence has one author

`CvService::period()` writes "04/2024 — 09/2026", or "04/2024 — aujourd'hui" while the position is
held, and the same in words for a screen reader: [Abbreviations and figures](screen-readers.md#abbreviations-and-figures).
**Both** the public page and the admin index read it — the latter through
`ExperienceService::adminRows()`. The index used to rebuild that ternary in Blade with its own
label, so the same business rule lived in a service and in a template. Two tests now read the same
string from both pages, so a format change on one side fails unless it is made on both.

The views receive shaped arrays, never models: handing a template a model is what invited the
ternary to be written there in the first place.

## Route URLs take no explicit `lang`

`SetLocale` sets `URL::defaults(['lang' => …])` for the whole request, so
`route('admin.experiences.index')` already carries the locale. Passing `['lang' => app()->getLocale()]`
is redundant, and it invites the argument to drift from the locale actually in effect. Seven call
sites in `app/` still repeat it (auth, 2FA, homepage, identity) — pre-existing, worth a sweep.

## Query cost

The CV page issues **one query for the positions**, whatever their number — the model has no
relation, so nothing can be lazily loaded. `CvPageTest` pins the two queries of the page with one, two and
twelve positions: a second section (LUMN-19) changes that number knowingly, and it still may not follow
the rows. A relation added later is loaded ahead, or it throws: [Database](database.md#relations-are-loaded-ahead).

The weight is elsewhere: **~94 KB of JSON per row** once `cms:translate` has run, since
`spatie/laravel-translatable` stores all twenty-four locales in one column and the page loads them
all to display one. Harmless at CV scale — worth settling before the blog engine reuses the pattern
on article bodies.

## Normalisation is the framework's job

Inputs arrive trimmed: `TrimStrings` sits in the global middleware stack, immediately before
`ConvertEmptyStringsToNull`. A `prepareForValidation()` that only trims is dead code — one was
written here and removed once measured. `SiteIdentityRequest` still carries a half-dead one: its
trimming is redundant, its query-string stripping is not.
