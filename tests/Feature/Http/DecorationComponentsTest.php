<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use Dom\Element;
use Dom\HTMLDocument;
use Illuminate\Support\Facades\Blade;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * The components that part what is drawn from what is said (LUMN-253, LUMN-254). What the pages say in the end is heard in
 * tests/e2e/spoken-text.spec.js.
 */
class DecorationComponentsTest extends TestCase
{
    use ReadsPages;

    private function body(string $blade): Element
    {
        $body = HTMLDocument::createFromString(Blade::render($blade), LIBXML_NOERROR)->body;
        $this->assertInstanceOf(Element::class, $body);

        return $body;
    }

    public function test_a_decoration_is_drawn_hidden_and_left_out_of_the_contrast_scan(): void
    {
        $decoration = $this->body('<x-decor class="text-primary">⬡</x-decor>')->firstElementChild;

        $this->assertInstanceOf(Element::class, $decoration);
        $this->assertSame('⬡', $decoration->textContent);
        $this->assertSame('true', $decoration->getAttribute('aria-hidden'));
        $this->assertSame('decorative', $decoration->getAttribute('data-a11y-role'));
        $this->assertSame('text-primary', $decoration->getAttribute('class'));
    }

    public function test_a_decoration_shows_the_text_it_is_given_as_text(): void
    {
        $body = $this->body("<x-decor>{{ '<b>⬡</b>' }}</x-decor>");

        $this->assertNull($body->querySelector('b'));
        $this->assertSame('<b>⬡</b>', trim((string) $body->textContent));
    }

    /** @return array<string, array{string, string, string}> the component, what it shows, what it says */
    public static function saidTexts(): array
    {
        return [
            'the same text, apart from its capitals' => ['<x-said text="Accueil"/>', 'Accueil', 'Accueil'],
            'a text said another way' => ['<x-said text="Mon CV"/>', 'Mon CV', 'Mon C.V.'],
            'other words' => ['<x-said text="GitHub" as="Profil GitHub"/>', 'GitHub', 'Profil GitHub'],
            'other words, said another way' => ['<x-said text="x" as="Mon CV"/>', 'x', 'Mon C.V.'],
            'nothing to say' => ['<x-said text="//" as=""/>', '//', ''],
            'a name' => ['<x-said text="CYLANDE" name/>', 'CYLANDE', 'Cylande'],
            'a name, other words' => ['<x-said text="CYLANDE · X" as="CYLANDE, X" name/>', 'CYLANDE · X', 'Cylande, X'],
            'no name, capitals kept' => ['<x-said text="OWASP"/>', 'OWASP', 'OWASP'],
            'drawn as it is written, said another way' => ['<x-said text="PHP 8.6" :capitals="false"/>', 'PHP 8.6', 'PHP, 8.6'],
            'a text that looks like markup' => ['<x-said text="<b>x</b>"/>', '<b>x</b>', '<b>x</b>'],
        ];
    }

    #[DataProvider('saidTexts')]
    public function test_a_text_is_shown_one_way_and_said_another(string $component, string $shown, string $said): void
    {
        $page = $this->read(Blade::render("<p>{$component}</p>"));

        $this->assertSame([$shown], $this->texts($page, 'p'));
        $this->assertSame([$said], $this->said($page, 'p'));
        $this->assertCount(2, $page->querySelectorAll('p > *'));
        // `said` takes it out of the capitals of whatever holds it, and out of what is copied: _effects.scss.
        $this->assertSame('sr-only said', $page->querySelector('p > :last-child')?->getAttribute('class'));
    }

    public function test_its_class_and_attributes_go_to_what_is_drawn(): void
    {
        $page = $this->read(Blade::render('<p><x-said class="glitch" data-text="CV" text="CV"/></p>'));

        $this->assertSame('glitch', $page->querySelector('p > [aria-hidden="true"]')?->getAttribute('class'));
        $this->assertCount(1, $page->querySelectorAll('[data-text]'));
    }

    public function test_a_text_that_is_right_as_it_is_stands_alone(): void
    {
        $this->assertSame('<p>Vue 3.5</p>', trim(str_replace("\n", '', Blade::render('<p><x-said text="Vue 3.5" :capitals="false"/></p>'))));
    }

    public function test_the_logo_is_drawn_in_one_piece_and_said_in_two_words(): void
    {
        $logo = $this->read(Blade::render('<p><x-brand/></p>'));

        $this->assertSame(['CARDASCIA::IT'], $this->texts($logo, 'p'));
        $this->assertSame(['Cardascia IT'], $this->said($logo, 'p'));
    }
}
