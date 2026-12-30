<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use Dom\Element;
use Dom\HTMLDocument;
use Illuminate\Support\Facades\Blade;
use Tests\TestCase;

/**
 * The two components that draw a symbol without having it said (LUMN-253). What the pages say in the end is heard in
 * tests/e2e/spoken-text.spec.js.
 */
class DecorationComponentsTest extends TestCase
{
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

    public function test_the_logo_is_drawn_in_one_piece_and_said_in_two_words(): void
    {
        $logo = $this->body('<x-brand/>');
        $colons = $logo->querySelector('[aria-hidden="true"][data-a11y-role="decorative"]');

        $this->assertInstanceOf(Element::class, $colons);
        $this->assertSame('::', $colons->textContent);
        // The space is said, never seen: it is the only thing written for screen readers alone.
        $this->assertSame("\u{00A0}", $logo->querySelector('.sr-only')?->textContent);
        $colons->remove();
        $this->assertSame("CARDASCIA\u{00A0}IT", trim((string) $logo->textContent));
    }
}
