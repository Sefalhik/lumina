<?php

declare(strict_types=1);

namespace Tests\Feature\Auth;

use App\Models\User;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Nobody has to remember nor to copy by hand what opens the site to them: a password manager fills the forms, and a
 * code can be pasted (WCAG 2.2, 3.3.8, LUMN-244). It rests on one attribute, that nothing else would miss.
 */
class AccessibleAuthenticationTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string, bool, array<string, string>}> */
    public static function forms(): array
    {
        return [
            'the login' => ['/fr/login', false, ['email' => 'email', 'password' => 'current-password']],
            'the setup of the second factor' => ['/fr/two-factor/setup', false, ['code' => 'one-time-code']],
            'the second factor' => ['/fr/two-factor/challenge', true, ['code' => 'one-time-code']],
        ];
    }

    /** @param array<string, string> $expected */
    #[DataProvider('forms')]
    public function test_a_password_manager_can_fill_it(string $path, bool $enrolled, array $expected): void
    {
        if ($path !== '/fr/login') {
            $this->actingAs(User::factory()->create(['two_factor_confirmed_at' => $enrolled ? now() : null]));
        }

        $page = HTMLDocument::createFromString((string) $this->get($path)->assertOk()->getContent(), LIBXML_NOERROR);
        $fields = [];

        foreach ($page->querySelectorAll('form input:not([type="hidden"])') as $field) {
            $fields[(string) $field->getAttribute('name')] = $field->getAttribute('autocomplete');
            $this->assertFalse($field->hasAttribute('onpaste'));
        }

        $this->assertSame($expected, array_intersect_key($fields, $expected));
    }
}
