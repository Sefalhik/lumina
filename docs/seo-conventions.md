# SEO — conventions

Reference for canonical and `hreflang` handling on cardascia-it.org, for the card of a shared link, and for
whether the site may be indexed at all.

## Two locale lists, two different questions

`config/i18n.php` holds **two** locale lists. Confusing them is the main trap in this area.

| Key | Answers | Size |
|-----|---------|------|
| `supported_locales` | What does the site **serve**? | 24 |
| `indexable_locales` | What does the site **declare to crawlers**? | 5 |

`supported_locales` drives routing (`/{lang}/` constraint), the language switcher, and both
translation commands. It stays at all 24 official EU languages.

`indexable_locales` drives `hreflang` only — currently `fr`, `en`, `de`, `it`, `nl`.

**Restricting the second list does not remove any locale from the site.** A visitor on `/mt/`
still gets a fully rendered Maltese page; `i18n:translate` still feeds it; the switcher still
offers it. Only the set of languages advertised to search engines shrinks.

### Why not advertise all 24

Not because machine translation is penalised — it is not. Google's spam policy targets scaled
production of content with no user value, not the translation method, and Google has withdrawn
its former advice to block auto-translated pages via `robots.txt`.

The reason is that it does not work. Search engines collapse equivalent content across
languages and serve a single version of a given concept — usually the one carrying the most
authority. A translated page that adds no market-specific intent is almost never served.
Declaring 24 languages multiplies crawl surface by 24 for a site with no established authority,
and returns nothing.

`indexable_locales` must be a **subset** of `supported_locales`. Entries outside it are dropped
at runtime and logged as a warning — the site keeps working, but the configuration is wrong and
says so.

## Public routes are an allowlist

`config/seo.php` → `public_routes` lists the route names allowed to carry SEO tags.

This is deliberately an **allowlist, never a denylist**, because auth and admin routes live
under the same `/{lang}/` prefix as public pages.

Consider the failure mode of each:

- **Allowlist** — forget to add a new public route: that page loses its SEO tags. Silent,
  harmless, fixed in one line.
- **Denylist** — forget to exclude a new admin route: the admin URL structure gets published in
  the `<head>` of every page on the site.

The asymmetry decides it. **When a new public page ships, add its route name to
`config/seo.php`.**

## canonical and hreflang follow different rules

They are not two halves of the same feature.

**`canonical` is always self-referencing**, in every served locale — indexed or not. A Maltese
page is *distinct content*, not a duplicate of the French one. Pointing its canonical at `/fr/`
would ask search engines to drop 19 languages from the index.

**`hreflang` requires reciprocity.** Every declared variant must reference all the others,
itself included. A page in a non-indexed locale therefore declares **no** `hreflang` at all: if
`/mt/` listed the five indexed locales while none of them listed `mt` back, the whole group
would be invalid.

Resulting behaviour:

| Page | canonical | hreflang |
|------|-----------|----------|
| Public, indexed locale (`/de/cv`) | self | 5 locales + `x-default` |
| Public, non-indexed locale (`/mt/cv`) | self | none |
| Auth / admin (`/fr/login`) | none | none |

`x-default` points at the site root `/`, which `LocaleResolver` already resolves from the
`Accept-Language` header — exactly `x-default` semantics: what to serve when no declared locale
fits the visitor.

## The card of a shared link

A link shared on LinkedIn, Mastodon or a messaging app shows a card: a title, a description, an image. They
come from the Open Graph tags of the page (LUMN-101), and three rules hold them:

- **Public routes only**, by [the same allowlist](#public-routes-are-an-allowlist). The card is built from the
  canonical: no canonical, no card. `og:url` is that canonical, never a second computation.
- **The title and the description are the page's own**, read once by the layout and written for both. The
  layout adds the owner's name to every title: a page that writes it too shows it twice on the card.
- **One image for every page and every language**, so nothing on it needs translating; its description does
  (`lang/fr/seo.php`). `config/seo.php` → `share_image` is the one place that names it.

**A new image takes a new file name.** Networks keep the one they fetched under its address. It measures
1200×630 and stays under 300 KB: past a few hundred, some messaging apps show the card without it, and say
nothing. `ShareCardTest` checks both, on the file.

Networks fetch the page themselves: **a page behind a password shows no card**. Preprod cannot be checked with
their inspection tools, only the open domain can. `X-Robots-Tag: noindex` is written for search engines; that no
network takes it for itself is checked there too, on the day the domain opens.

## Indexing is decided by one variable

`SITE_INDEXABLE` says whether search engines may index the site. When it is not `true`, every
response carries `X-Robots-Tag: noindex, nofollow` — pages, errors, `/up` and the API alike
(LUMN-37). Switching the site into the index is one line of the server's `.env`, not a deployment.

Three rules come with it:

- **It is never deduced from `APP_ENV`.** Preprod runs `APP_ENV=production` on purpose — see
  [Environment variables](environment-variables.md#decided-per-environment). A decision about exposure
  carried by a name chosen for something else is the defect LUMN-38 removed from the e2e routes.
- **Absent or misspelt reads as `false`.** Only a recognised boolean (`true`, `1`, `yes`, `on`)
  makes the site indexable; `flase`, `oui` or an empty value keep it out. A site left out of the
  index by mistake shows and is fixed in a line; a preprod indexed by mistake is not taken back.
  `.env.example` says `true`, the nominal case, while the fallback in `config/seo.php` guards the
  forgotten one.
- **`robots.txt` stays permissive, and static.** A crawler forbidden to fetch a page never reads
  its `noindex` — Google documents it ("Block Search indexing with noindex") — and the bare URL can
  still be indexed, without content, from any link pointing at it: a Mastodon profile, a LinkedIn
  post. Blocking the crawl would undo what the header does. `IndexabilityTest` fails on a
  `Disallow` that forbids anything.

The site goes live **without** the variable, so out of the index, and gets `true` once its content
deserves one — the decision recorded in LUMN-35.

## Where the code lives

| Path | Role |
|------|------|
| `app/Services/Seo/LocalizedUrlService.php` | Builds canonical + alternates. No Request dependency, unit-tested. |
| `app/Services/Seo/ShareCardService.php` | Builds the card of a shared link from the canonical it is given. |
| `app/Providers/AppServiceProvider.php` | Binds the services, and a `layouts.app` view composer feeds `$seoCanonical`, `$seoAlternates` and `$seoShareCard`. Glue only. |
| `resources/views/layouts/app.blade.php` | Renders the tags. No logic. |
| `config/i18n.php` | `indexable_locales` |
| `config/seo.php` | `public_routes`, `share_image`, `share_locales`, and `indexable` from `SITE_INDEXABLE` |
| `app/Services/Http/SecurityHeaders.php` | Adds `X-Robots-Tag` when the site is not indexable, among the other security headers |

The view composer means no controller wires anything: a new public page gets its tags by being
added to `config/seo.php`, nothing else.

Route parameters are preserved when swapping locales — `blog.show` carries a `{slug}`, and
alternates must keep it. Only the `lang` parameter is substituted, overriding the value set by
`URL::defaults()` in `app/Http/Middleware/SetLocale.php`.

## Tests

| Suite | File |
|-------|------|
| Unit | `tests/Unit/Services/Seo/LocalizedUrlServiceTest.php`, `ShareCardServiceTest.php` |
| Feature | `tests/Feature/Seo/HreflangTest.php` |
| Feature | `tests/Feature/Seo/ShareCardTest.php` — the card, page by page, and the image's file |
| E2E | `tests/e2e/share-card.spec.js` — the announced image is served, at the announced size |
| Feature | `tests/Feature/Seo/IndexabilityTest.php` — how the variable is read, `robots.txt`, `.env.example` |
| Feature | `tests/Feature/Http/SecurityHeadersTest.php` — the header on every kind of response |

The Feature suite asserts on rendered HTML, including the **absence** of tags on auth pages —
that assertion is the regression guard for [the allowlist rule](#public-routes-are-an-allowlist). Do not weaken it.
