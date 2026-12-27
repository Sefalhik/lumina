<?php

declare(strict_types=1);

namespace Tests\Unit\Services\Seo;

use App\Services\Seo\ShareCardService;
use Tests\TestCase;

class ShareCardServiceTest extends TestCase
{
    private ShareCardService $service;

    protected function setUp(): void
    {
        parent::setUp();

        $this->service = new ShareCardService(
            image: ['path' => 'images/other.webp', 'type' => 'image/webp', 'width' => 800, 'height' => 420],
            locales: ['fr' => 'fr_FR', 'en' => 'en_GB'],
        );
    }

    public function test_a_page_without_a_canonical_has_no_card(): void
    {
        $this->assertNull($this->service->card(null, 'fr'));
    }

    public function test_the_card_is_the_canonical_it_is_given_and_the_image_it_was_built_with(): void
    {
        $this->assertSame([
            'url' => 'https://example.test/en/cv',
            'locale' => 'en_GB',
            'image' => url('images/other.webp'),
            'type' => 'image/webp',
            'width' => 800,
            'height' => 420,
            'alt' => __('seo.share_image_alt', locale: 'en'),
        ], $this->service->card('https://example.test/en/cv', 'en'));
    }

    public function test_the_image_is_described_in_the_language_of_the_page_not_in_the_application_s(): void
    {
        app()->setLocale('fr');

        $alt = $this->service->card('https://example.test/en', 'en')['alt'] ?? null;

        $this->assertSame(__('seo.share_image_alt', locale: 'en'), $alt);
        $this->assertNotSame(__('seo.share_image_alt', locale: 'fr'), $alt);
    }
}
