<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Models\SiteIdentity;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Lang;
use Tests\TestCase;

/**
 * The header's navigation landmark and its mobile menu button are announced by
 * name, and that name follows the page's language. Both were written in French
 * in the layout, so a German screen reader heard « Navigation principale ».
 */
class NavigationAccessibleNamesTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{nav: ?string, phone: ?string, menu: ?string} */
    private function namesOn(string $path): array
    {
        $html = $this->get($path)->assertOk()->getContent();
        $this->assertIsString($html);

        $document = HTMLDocument::createFromString($html, LIBXML_NOERROR);

        return [
            'nav' => $document->querySelector('header > nav')?->getAttribute('aria-label'),
            // Under 1024 pixels the one above is hidden: without this one, a phone has no navigation at all.
            'phone' => $document->querySelector('header nav:has(#mobile-menu)')?->getAttribute('aria-label'),
            'menu' => $document->querySelector('header button.lg\:hidden')?->getAttribute('aria-label'),
        ];
    }

    public function test_the_names_are_those_of_the_page_language(): void
    {
        $this->assertSame(['nav' => 'Navigation principale', 'phone' => 'Navigation principale', 'menu' => 'Menu'], $this->namesOn('/fr/'));

        $this->assertSame([
            'nav' => trans('nav.main_label', [], 'de'),
            'phone' => trans('nav.main_label', [], 'de'),
            'menu' => trans('nav.menu', [], 'de'),
        ], $this->namesOn('/de/'));
    }

    public function test_every_locale_has_every_name(): void
    {
        /** @var list<string> $locales */
        $locales = config('i18n.supported_locales');

        foreach ($locales as $locale) {
            foreach (['nav.main_label', 'nav.menu', 'nav.skip_to_content'] as $key) {
                // No fallback: a locale without the key would silently show the French one.
                $this->assertTrue(Lang::has($key, $locale, false), "{$key} is missing in {$locale}");
            }
        }
    }

    public function test_a_translated_name_is_not_the_french_one(): void
    {
        // Guards the test above against a translation file that merely copied
        // the French: Greek shares neither word with it.
        $greek = $this->namesOn('/el/');

        $this->assertNotSame('Navigation principale', $greek['nav']);
        $this->assertNotSame('Menu', $greek['menu']);
        $this->assertNotNull($greek['nav']);
        $this->assertNotNull($greek['menu']);
    }

    /**
     * Whoever commands by voice says what they read (WCAG 2.5.3, LUMN-244). The number before each link is an
     * ornament, drawn like a function key.
     */
    public function test_a_contact_link_is_named_after_what_it_shows(): void
    {
        SiteIdentity::create(['github_url' => 'https://github.com/example', 'contact_email' => 'contact@example.test']);
        $document = HTMLDocument::createFromString((string) $this->get('/fr/')->assertOk()->getContent(), LIBXML_NOERROR);
        $names = [];

        foreach ($document->querySelectorAll('footer nav a') as $link) {
            $this->assertFalse($link->hasAttribute('aria-label'), 'A label would replace what the link shows.');
            foreach ($link->querySelectorAll('[aria-hidden="true"]') as $ornament) {
                $ornament->remove();
            }
            $names[] = trim((string) preg_replace('/\s+/', ' ', $link->textContent));
        }

        $this->assertSame(['Profil GitHub (nouvelle fenêtre)', 'Contact , Envoyer un e-mail à contact@example.test'], $names);
    }
}
