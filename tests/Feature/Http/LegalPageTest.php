<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Models\SiteIdentity;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/** The legal notice and the privacy policy (LUMN-123). The look of the page is tests/e2e/legal.spec.js. */
class LegalPageTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    private function page(string $path = '/fr/legal'): HTMLDocument
    {
        return HTMLDocument::createFromString((string) $this->get($path)->assertOk()->getContent(), LIBXML_NOERROR);
    }

    private function text(string $path = '/fr/legal'): string
    {
        return (string) preg_replace('/\s+/u', ' ', (string) $this->page($path)->querySelector('main')?->textContent);
    }

    private function identity(string $name, string $email): void
    {
        $identity = SiteIdentity::firstOrNew([]);
        $identity->fill(['full_name' => $name, 'contact_email' => $email])->save();
    }

    public function test_it_names_the_host_and_its_address(): void
    {
        $text = $this->text();

        foreach (['ALWAYSDATA, SARL', '91 rue du Faubourg Saint-Honoré, 75008 Paris, France', 'RCS Paris 492 893 490'] as $fact) {
            $this->assertStringContainsString($fact, $text);
        }
    }

    public function test_it_leads_to_the_authority_a_visitor_may_complain_to(): void
    {
        $this->assertNotNull($this->page()->querySelector('#rights a[href="https://www.cnil.fr/fr/plaintes"]'));
    }

    public function test_the_only_phone_and_the_only_postal_address_are_the_host_s(): void
    {
        // LCEN, article 1-1, II: Laurent's own are known to the host, and shown nowhere.
        $this->identity('Ada Lovelace', 'ada@example.test');
        $text = $this->text();

        preg_match_all('/(?:\+33|\b0)\s?[1-9](?:[\s.]?\d{2}){4}/', $text, $phones);
        preg_match_all('/\b\d{5} [A-ZÀ-Ý][a-zà-ÿ]+/u', $text, $towns);

        $this->assertSame(['+33 1 84 16 23 40'], $phones[0]);
        $this->assertSame(['75008 Paris'], $towns[0]);
    }

    public function test_a_change_of_the_identity_shows_at_once(): void
    {
        $this->identity('Ada Lovelace', 'ada@example.test');
        $this->assertStringContainsString('Ada Lovelace', $this->text());

        $this->identity('Grace Hopper', 'grace@example.test');
        $main = $this->page()->querySelector('main');

        $this->assertNotNull($main);
        $this->assertStringContainsString('Grace Hopper', (string) $main->textContent);
        $this->assertStringNotContainsString('Ada Lovelace', (string) $main->textContent);
        $this->assertCount(2, $main->querySelectorAll('a[href="mailto:grace@example.test"]'), 'The contact, and the way to exercise one\'s rights.');
    }

    public function test_without_an_identity_the_page_stands_and_offers_no_empty_link(): void
    {
        $main = $this->page()->querySelector('main');

        $this->assertNotNull($main);
        $this->assertCount(0, $main->querySelectorAll('a[href^="mailto:"]'));
        $this->assertCount(0, $main->querySelectorAll('dd:empty'));
        $this->assertStringContainsString('ALWAYSDATA, SARL', (string) $main->textContent);
    }

    public function test_the_identity_is_escaped(): void
    {
        $this->identity('<script>alert(1)</script>', 'ada@example.test');

        $this->get('/fr/legal')->assertOk()->assertDontSeeHtml('<script>alert(1)</script>');
    }

    public function test_the_duration_it_announces_is_the_one_the_application_applies(): void
    {
        config(['logging.channels.daily.days' => 47]);
        $text = $this->text();

        $this->assertStringContainsString('47 jours.', $text);
        $this->assertStringContainsString('77 jours environ', $text);
    }

    public function test_the_session_and_its_cookie_are_the_configured_ones(): void
    {
        config(['session.lifetime' => 45, 'session.cookie' => 'renamed-session']);
        $text = $this->text();

        $this->assertStringContainsString('après 45 minutes', $text);
        $this->assertStringContainsString('renamed-session', $text);
    }

    public function test_a_translation_says_the_french_prevails_and_leads_to_it(): void
    {
        $toFrench = 'main a[hreflang="fr"][href="'.url('/fr/legal').'"]';

        $this->assertNotNull($this->page('/de/legal')->querySelector($toFrench));
        $this->assertNull($this->page('/fr/legal')->querySelector($toFrench), 'The French page does not lead to itself.');
    }

    public function test_no_placeholder_is_left_in_the_text(): void
    {
        $this->assertDoesNotMatchRegularExpression('/(?<!\w):[a-z_]{3,}|legal\.[a-z_]+/', $this->text());
    }

    public function test_the_headings_go_down_one_level_at_a_time(): void
    {
        $levels = array_map(
            fn ($heading): int => (int) substr($heading->tagName, 1),
            iterator_to_array($this->page()->querySelectorAll('main :is(h1, h2, h3, h4, h5, h6)'), false),
        );

        $this->assertSame(1, $levels[0]);
        $this->assertSame(1, count(array_keys($levels, 1, true)));
        foreach (array_slice($levels, 1) as $index => $level) {
            $this->assertLessThanOrEqual($levels[$index] + 1, $level);
        }
    }

    public function test_every_fact_has_its_label_shown_and_said(): void
    {
        $page = $this->page('/fr/legal');
        $labels = $this->texts($page, 'dt');

        $this->assertNotSame([], $labels);
        $this->assertSame($labels, $this->said($page, 'dt'));
        $this->assertSame([], array_diff($labels, array_values((array) __('legal.labels'))));
    }

    public function test_the_contents_name_every_section_in_the_order_of_the_page(): void
    {
        // Two lists: the service's, which the contents follow, and the template's, which writes the sections.
        $page = $this->page();
        $entries = array_map(fn ($link): string => substr((string) $link->getAttribute('href'), 1), iterator_to_array($page->querySelectorAll('[data-section-spy] a'), false));
        $sections = array_map(fn ($place): string => (string) $place->id, iterator_to_array($page->querySelectorAll('main section h2[id], main section div[id]'), false));

        $this->assertCount(10, $entries);
        $this->assertSame($entries, $sections);
    }

    public function test_the_template_decides_nothing(): void
    {
        foreach ([resource_path('views/legal.blade.php'), ...(glob(resource_path('views/components/legal/*.blade.php')) ?: [])] as $template) {
            $code = (string) file_get_contents($template);

            $this->assertDoesNotMatchRegularExpression('/@php\b|<\?php|\{!!|config\(/', $code, basename($template).': a decision belongs in LegalNoticeService, and raw HTML nowhere.');
        }
    }

    /** @return array<string, array{string}> */
    public static function pagesWithAFooter(): array
    {
        return [
            'the homepage' => ['/de'],
            'the CV' => ['/de/cv'],
            'the legal page itself' => ['/de/legal'],
            'the login page, which logs an address' => ['/de/login'],
        ];
    }

    #[DataProvider('pagesWithAFooter')]
    public function test_every_footer_leads_to_it_in_the_language_of_the_page(string $path): void
    {
        $link = $this->page($path)->querySelector('footer a[href="'.url('/de/legal').'"]');

        $this->assertNotNull($link);
        $this->assertSame($path === '/de/legal' ? 'page' : null, $link->getAttribute('aria-current'));
    }

    public function test_search_engines_hear_of_it_like_of_any_public_page(): void
    {
        $this->get('/fr/legal')->assertOk()
            ->assertSeeHtml('<link rel="canonical" href="'.url('/fr/legal').'">')
            ->assertSeeHtml('hreflang="x-default"');
    }
}
