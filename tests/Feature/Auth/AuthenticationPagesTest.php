<?php

declare(strict_types=1);

namespace Tests\Feature\Auth;

use App\Models\User;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * What the pages that ask who is there say, and where their form goes. The two of the second factor share one form
 * (LUMN-253): sent to the wrong one of the two addresses, a good code would be refused.
 */
class AuthenticationPagesTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    private function page(string $path, ?bool $enrolled = null): HTMLDocument
    {
        if ($enrolled !== null) {
            $this->actingAs(User::factory()->create(['two_factor_confirmed_at' => $enrolled ? now() : null]));
        }

        return $this->read($this->get($path)->assertOk()->getContent());
    }

    /** @return array<string, array{string, ?bool, string, bool}> path, enrolled, prefix of its texts, has a hint */
    public static function headings(): array
    {
        return [
            'the login' => ['/fr/login', null, 'login', false],
            'the setup of the second factor' => ['/fr/two-factor/setup', false, 'setup', true],
            'the second factor' => ['/fr/two-factor/challenge', true, 'challenge', true],
        ];
    }

    #[DataProvider('headings')]
    public function test_the_page_says_what_it_is(string $path, ?bool $enrolled, string $texts, bool $hinted): void
    {
        $page = $this->page($path, $enrolled);

        $this->assertSame([__("auth.{$texts}_heading")], $this->texts($page, 'h1'));
        // Around the title: what the page is about, then what to do — and no empty paragraph where nothing is said.
        $this->assertSame(
            ['// '.__("auth.{$texts}_subtitle"), ...($hinted ? [__("auth.{$texts}_hint")] : [])],
            $this->texts($page, 'div:has(> h1) > p'),
        );
    }

    /** @return array<string, array{string, bool, string}> path, enrolled, prefix of its texts and name of its route */
    public static function codeForms(): array
    {
        return [
            'when it is set up' => ['/fr/two-factor/setup', false, 'setup'],
            'at each login' => ['/fr/two-factor/challenge', true, 'challenge'],
        ];
    }

    #[DataProvider('codeForms')]
    public function test_the_code_is_asked_for_and_sent_where_it_is_checked(string $path, bool $enrolled, string $name): void
    {
        $page = $this->page($path, $enrolled);
        $forms = $page->querySelectorAll('form');

        $this->assertCount(2, $forms);
        $this->assertSame(route("two-factor.{$name}.store", ['lang' => 'fr']), $forms->item(0)?->getAttribute('action'));
        $this->assertSame(['› '.__("auth.{$name}_label_code")], $this->texts($page, 'label[for="code"]'));
        $this->assertSame(['› '.__("auth.{$name}_submit")], $this->texts($page, 'form:has(#code) button'));

        // The way out, for whoever has no code at hand.
        $this->assertSame(route('logout', ['lang' => 'fr']), $forms->item(1)?->getAttribute('action'));
        $this->assertSame([__('auth.abort_logout')], $this->texts($page, 'form:not(:has(#code)) button'));

        // Laravel does not check the token in a test: without it, every visitor would be answered 419, and no other
        // test would say so.
        foreach ($forms as $form) {
            $this->assertNotNull($form->querySelector('input[type="hidden"][name="_token"]'));
        }
    }

    #[DataProvider('codeForms')]
    public function test_the_code_is_six_figures_typed_on_a_numeric_keypad(string $path, bool $enrolled, string $name): void
    {
        $field = $this->page($path, $enrolled)->querySelector('#code');

        $this->assertSame('numeric', $field?->getAttribute('inputmode'), $name);
        $this->assertSame('[0-9]{6}', $field->getAttribute('pattern'));
        $this->assertSame('6', $field->getAttribute('maxlength'));
        $this->assertTrue($field->hasAttribute('required'));
    }
}
