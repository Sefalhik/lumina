<?php

declare(strict_types=1);

namespace App\Services\Seo;

/**
 * What a public page announces when its link is shared: the address, the image and the language of its
 * Open Graph card (LUMN-101). The title and the description are the page's own, written by the layout.
 *
 * The one place that says which image a card shows: a later one — the portrait of LUMN-100 — replaces it
 * here, and the layout does not change.
 */
class ShareCardService
{
    /**
     * @param  array{path: string, type: string, width: int, height: int}  $image  the file, under public/
     * @param  array<string, string>  $locales  each served locale as Open Graph writes it: language_TERRITORY
     */
    public function __construct(
        private readonly array $image,
        private readonly array $locales,
    ) {}

    /**
     * The card of a page, or null when the page has no canonical.
     *
     * The canonical is given, never rebuilt: the card and the page cannot name two addresses, and a page
     * outside the public routes — which has none — announces nothing.
     *
     * @return array{url: string, locale: string, image: string, type: string, width: int, height: int, alt: string}|null
     */
    public function card(?string $canonical, string $locale): ?array
    {
        if ($canonical === null) {
            return null;
        }

        return [
            'url' => $canonical,
            'locale' => $this->locales[$locale],
            'image' => asset($this->image['path']),
            'type' => $this->image['type'],
            'width' => $this->image['width'],
            'height' => $this->image['height'],
            'alt' => __('seo.share_image_alt', locale: $locale),
        ];
    }
}
