<?php

declare(strict_types=1);

namespace Tests\Feature\Seo;

use App\Models\HomepageContent;
use App\Models\User;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\URL;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

/**
 * What a public page announces to the network or the messaging app its link is shared on (LUMN-101).
 */
class ShareCardTest extends TestCase
{
    use RefreshDatabase;

    /** Messaging apps drop the picture of a card, in silence, when the file is too heavy. */
    private const int MAX_IMAGE_BYTES = 300 * 1024;

    #[DataProvider('publicPages')]
    public function test_every_public_page_carries_the_whole_card_once(string $path): void
    {
        $page = $this->document($this->get($path)->assertOk());

        $this->assertSame([
            'og:type' => 'website',
            'og:title' => $page->querySelector('title')?->textContent,
            'og:description' => $page->querySelector('meta[name="description"]')?->getAttribute('content'),
            'og:url' => $page->querySelector('link[rel="canonical"]')?->getAttribute('href'),
            'og:locale' => 'fr_FR',
            'og:image' => url('images/share-neon-rail.jpg'),
            'og:image:type' => 'image/jpeg',
            'og:image:width' => '1200',
            'og:image:height' => '630',
            'og:image:alt' => __('seo.share_image_alt', locale: 'fr'),
            'twitter:card' => 'summary_large_image',
        ], $this->card($page));
    }

    /** @return array<string, array{string}> */
    public static function publicPages(): array
    {
        return [
            'home' => ['/fr'],
            'cv' => ['/fr/cv'],
            'projects' => ['/fr/projects'],
            'blog' => ['/fr/blog'],
            'blog.show' => ['/fr/blog/guzzle-8-major-bump'],
            'legal' => ['/fr/legal'],
        ];
    }

    public function test_the_pages_checked_here_are_all_the_public_ones(): void
    {
        $this->assertSame(config('seo.public_routes'), array_keys(self::publicPages()));
    }

    public function test_the_card_names_the_canonical_and_the_language_of_the_page_in_every_locale(): void
    {
        $locales = (array) config('i18n.supported_locales');
        $this->assertCount(24, $locales);

        foreach ($locales as $locale) {
            $page = $this->document($this->get("/{$locale}/cv")->assertOk());
            $card = $this->card($page);

            $this->assertSame(url("/{$locale}/cv"), $card['og:url'] ?? null);
            $this->assertSame($page->querySelector('link[rel="canonical"]')?->getAttribute('href'), $card['og:url']);
            $this->assertSame(config("seo.share_locales.{$locale}"), $card['og:locale'] ?? null);
            $this->assertSame(__('seo.share_image_alt', locale: $locale), $card['og:image:alt'] ?? null);
        }
    }

    public function test_every_served_locale_has_its_open_graph_form(): void
    {
        $forms = (array) config('seo.share_locales');

        $this->assertSame(config('i18n.supported_locales'), array_keys($forms));

        foreach ($forms as $locale => $form) {
            $this->assertMatchesRegularExpression("/^{$locale}_[A-Z]{2}$/", $form);
        }
    }

    /** Where a language has several variants, the card names the one the translations are asked for. */
    #[DataProvider('variants')]
    public function test_the_card_names_the_variant_the_site_is_written_in(string $locale, string $form, string $asked): void
    {
        $this->assertSame($asked, config("i18n.translation_languages.{$locale}"));
        $this->assertSame($form, config("seo.share_locales.{$locale}"));
    }

    /** @return array<string, array{string, string, string}> */
    public static function variants(): array
    {
        return [
            'English' => ['en', 'en_GB', 'British English'],
            'Spanish' => ['es', 'es_ES', 'Spanish as written in Spain'],
            'Portuguese' => ['pt', 'pt_PT', 'European Portuguese'],
        ];
    }

    /** The title and the description are written twice from one reading: escaped once, not twice, not never. */
    public function test_a_text_with_markup_reaches_the_page_and_the_card_as_it_was_written(): void
    {
        $written = '"R&D" <script>alert(1)</script> l\'atelier';
        HomepageContent::create([
            'tagline' => ['fr' => 'T'],
            'subtitle' => ['fr' => 'S'],
            'bio' => ['fr' => 'B'],
            'meta_description' => ['fr' => $written],
            'skills' => ['fr' => '[]'],
        ]);

        $page = $this->document($this->get('/fr')->assertOk());

        $this->assertSame($written, $page->querySelector('meta[name="description"]')?->getAttribute('content'));
        $this->assertSame($written, $this->card($page)['og:description'] ?? null);
        $this->assertSame(0, $page->querySelectorAll('head > script:not([nonce])')->length);
    }

    /**
     * The name of the site's owner is in the layout: a page that repeats it shows it twice on the card. In
     * every language: a translation had once turned Laurent into Laurents, which a search for the whole name
     * would not see twice.
     */
    public function test_the_title_of_the_card_names_its_owner_once_in_every_language(): void
    {
        foreach ((array) config('i18n.supported_locales') as $locale) {
            foreach (['', '/cv', '/legal'] as $page) {
                $title = $this->card($this->document($this->get("/{$locale}{$page}")))['og:title'] ?? '';

                $this->assertStringEndsWith(' | Laurent Bernard-Cardascia', $title);
                $this->assertSame(1, substr_count($title, 'Cardascia'), "/{$locale}{$page}: {$title}");
            }
        }
    }

    /** On a database without content the homepage gives an empty description: a card says who the site is of. */
    #[DataProvider('publicPages')]
    public function test_the_card_never_has_an_empty_description(string $path): void
    {
        $this->assertDatabaseCount('homepage_contents', 0);

        $description = $this->card($this->document($this->get($path)))['og:description'] ?? '';

        $this->assertGreaterThan(20, mb_strlen($description));
    }

    public function test_an_authentication_page_announces_nothing(): void
    {
        $this->assertSame([], $this->card($this->document($this->get('/fr/login')->assertOk())));
    }

    public function test_an_administration_page_announces_nothing(): void
    {
        Role::create(['name' => 'admin', 'guard_name' => 'web']);
        $admin = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $admin->assignRole('admin');

        $response = $this->actingAs($admin)->withSession(['auth.two_factor_verified' => true])->get('/fr/admin')->assertOk();

        $this->assertSame([], $this->card($this->document($response)));
    }

    public function test_an_error_page_announces_nothing(): void
    {
        $this->assertSame([], $this->card($this->document($this->get('/fr/no-such-page')->assertNotFound())));
    }

    /** The layout can be rendered with no route at all: nothing to announce, and no error. */
    public function test_the_layout_without_a_route_announces_nothing(): void
    {
        URL::defaults(['lang' => 'fr']);

        $page = HTMLDocument::createFromString(view('layouts.app')->render(), LIBXML_NOERROR);

        $this->assertNotNull($page->querySelector('title'));
        $this->assertSame([], $this->card($page));
    }

    public function test_the_image_is_the_one_announced_and_light_enough_for_a_messaging_app(): void
    {
        $image = (array) config('seo.share_image');
        $file = public_path($image['path']);

        $this->assertFileExists($file);
        $size = getimagesize($file);

        $this->assertIsArray($size);
        $this->assertSame([1200, 630, 'image/jpeg'], [$size[0], $size[1], $size['mime']]);
        $this->assertSame([$size[0], $size[1], $size['mime']], [$image['width'], $image['height'], $image['type']]);
        $this->assertLessThanOrEqual(self::MAX_IMAGE_BYTES, filesize($file));
    }

    /** @param TestResponse<Response> $response */
    private function document(TestResponse $response): HTMLDocument
    {
        return HTMLDocument::createFromString((string) $response->getContent(), LIBXML_NOERROR);
    }

    /**
     * Every Open Graph and Twitter tag of the head, in order; a tag written twice fails.
     *
     * @return array<string, string|null>
     */
    private function card(HTMLDocument $page): array
    {
        $card = [];

        foreach ($page->querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]') as $tag) {
            $name = $tag->getAttribute('property') ?? (string) $tag->getAttribute('name');

            $this->assertSame('head', strtolower((string) $tag->parentElement?->tagName), $name.' sits outside the head');
            $this->assertArrayNotHasKey($name, $card, $name.' is written twice');
            $card[$name] = $tag->getAttribute('content');
        }

        return $card;
    }
}
