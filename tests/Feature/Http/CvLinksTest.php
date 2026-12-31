<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Models\SiteIdentity;
use Dom\Element;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Lang;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * The three ways to the CV (LUMN-146): the hero's button, the navigation, the mobile menu.
 *
 * LUMN-104 had withdrawn them while the page was empty. Each is looked for in its own place: one
 * page-wide search would find any of the three, and stay green with the two others gone.
 */
class CvLinksTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    private const array PLACES = [
        '#hero-actions a.btn-primary' => 'home.cta_cv',
        'header > nav a[href$="/cv"]' => 'nav.cv',
        '#mobile-menu a[href$="/cv"]' => 'nav.cv',
    ];

    /** @return list<Element> */
    private function found(string $path, string $selector): array
    {
        $html = $this->get($path)->assertOk()->getContent();
        $this->assertIsString($html);

        return iterator_to_array(HTMLDocument::createFromString($html, LIBXML_NOERROR)->querySelectorAll($selector), false);
    }

    public function test_each_leads_to_the_cv_in_the_language_of_the_page_and_says_so_in_it(): void
    {
        /** @var list<string> $locales */
        $locales = config('i18n.supported_locales');
        $this->assertCount(24, $locales);

        foreach ($locales as $locale) {
            foreach (self::PLACES as $selector => $key) {
                // No fallback: a label missing in German must not pass on the French one.
                $this->assertTrue(Lang::has($key, $locale, false), "{$key} is missing in {$locale}");

                $links = $this->found("/{$locale}", $selector);

                $this->assertCount(1, $links, "{$selector} in {$locale}");
                $this->assertSame(url("/{$locale}/cv"), $links[0]->getAttribute('href'));
                $this->assertSame([trans($key, [], $locale)], $this->texts($this->read($this->get("/{$locale}")->getContent()), $selector));
            }
        }
    }

    public function test_the_header_leads_there_from_the_other_pages_too(): void
    {
        foreach (['/fr/cv', '/fr/legal', '/fr/projects'] as $page) {
            foreach (['header > nav a[href$="/fr/cv"]', '#mobile-menu a[href$="/fr/cv"]'] as $selector) {
                $this->assertCount(1, $this->found($page, $selector), "{$selector} on {$page}");
            }
        }
    }

    public function test_the_hero_opens_the_cv_first_and_in_the_same_window(): void
    {
        $identity = SiteIdentity::firstOrNew([]);
        $identity->fill(['linkedin_url' => 'https://www.linkedin.com/in/someone/', 'mastodon_url' => 'https://mastodon.social/@someone']);
        $identity->save();

        $buttons = $this->found('/fr', '#hero-actions a');

        $this->assertSame(
            [__('home.cta_cv'), 'LinkedIn', 'Mastodon'],
            $this->texts($this->read($this->get('/fr')->getContent()), '#hero-actions a'),
        );
        // A page of this site: it opens where the visitor is, unlike the profiles beside it.
        $this->assertFalse($buttons[0]->hasAttribute('target'));
        $this->assertFalse($buttons[0]->hasAttribute('rel'));
    }

    public function test_the_hero_leads_to_the_cv_when_there_is_no_profile_to_show(): void
    {
        // The state of a fresh install, right after migrating.
        $this->assertSame(0, SiteIdentity::count());

        $this->assertCount(1, $this->found('/fr', '#hero-actions a'));
    }
}
