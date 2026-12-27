<?php

return [

    /*
    | Route names that may carry canonical, hreflang and Open Graph tags.
    |
    | Deliberately an allowlist, not a denylist. Auth and admin routes live
    | under the same /{lang}/ prefix as public pages, so a denylist that
    | someone forgets to extend would publish the admin URL structure in the
    | <head> of every page. With an allowlist, forgetting a new public route
    | only costs that page its SEO tags — the failure stays silent and
    | harmless instead of leaking structure.
    |
    | Add a route name here when a new PUBLIC page ships.
    | See docs/seo-conventions.md.
    */
    'public_routes' => [
        'home',
        'cv',
        'projects',
        'blog',
        'blog.show',
        'legal',
    ],

    /*
    | Whether search engines may index the site (LUMN-37). False sends
    | X-Robots-Tag: noindex, nofollow on every response.
    |
    | Never deduced from APP_ENV: preprod runs APP_ENV=production on purpose.
    |
    | Only a recognised boolean makes the site indexable. Absent, empty or
    | misspelt ("flase", "oui") reads as false: a site left out of the index
    | by mistake shows and is fixed in one line, a preprod indexed by mistake
    | is not taken back. .env.example says true — the nominal case — while
    | this fallback guards the forgotten one.
    |
    | robots.txt stays permissive on purpose: a crawler forbidden to fetch a
    | page never sees its noindex. See docs/seo-conventions.md.
    */
    'indexable' => filter_var(env('SITE_INDEXABLE'), FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE) === true,

    /*
    | The card a shared link shows on a network or in a messaging app
    | (LUMN-101): one image for every page and every language, so it carries
    | no word to translate. Read by ShareCardService, and by it alone.
    |
    | A new image takes a new file name. Networks keep the one they fetched
    | under its address, and would go on showing the old picture.
    */
    'share_image' => [
        'path' => 'images/share-neon-rail.jpg',
        'type' => 'image/jpeg',
        'width' => 1200,
        'height' => 630,
    ],

    /*
    | Each served locale as Open Graph writes it, language_TERRITORY. The
    | territory is the variant the site is written in — British English, the
    | Portuguese of Portugal: see translation_languages in config/i18n.php.
    */
    'share_locales' => [
        'bg' => 'bg_BG', 'cs' => 'cs_CZ', 'da' => 'da_DK', 'de' => 'de_DE',
        'el' => 'el_GR', 'en' => 'en_GB', 'es' => 'es_ES', 'et' => 'et_EE',
        'fi' => 'fi_FI', 'fr' => 'fr_FR', 'ga' => 'ga_IE', 'hr' => 'hr_HR',
        'hu' => 'hu_HU', 'it' => 'it_IT', 'lt' => 'lt_LT', 'lv' => 'lv_LV',
        'mt' => 'mt_MT', 'nl' => 'nl_NL', 'pl' => 'pl_PL', 'pt' => 'pt_PT',
        'ro' => 'ro_RO', 'sk' => 'sk_SK', 'sl' => 'sl_SI', 'sv' => 'sv_SE',
    ],

];
