<?php

declare(strict_types=1);

namespace Tests\Feature\Admin;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * What every page of the administration shows around its form: its heading, and the reasons a form was refused.
 */
class AdminPagesTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'admin', 'guard_name' => 'web']);
        $this->actingAs(User::factory()->create(['two_factor_confirmed_at' => now()])->assignRole('admin'));
        $this->withSession(['auth.two_factor_verified' => true]);
    }

    /** @return array<string, array{string, string, string}> path, what the page is about, its title */
    public static function headings(): array
    {
        return [
            'the dashboard' => ['/fr/admin', 'dashboard_subtitle', 'dashboard_heading'],
            'the homepage' => ['/fr/admin/homepage', 'homepage_edit_subtitle', 'homepage_edit_heading'],
            'the identity' => ['/fr/admin/identity', 'identity_edit_subtitle', 'identity_edit_heading'],
            'the positions' => ['/fr/admin/experiences', 'experience_index_subtitle', 'experience_index_heading'],
            'a new position' => ['/fr/admin/experiences/create', 'experience_index_subtitle', 'experience_create_heading'],
        ];
    }

    #[DataProvider('headings')]
    public function test_the_page_says_what_it_is(string $path, string $kicker, string $heading): void
    {
        $page = $this->read($this->get($path)->assertOk()->getContent());

        $this->assertSame([__("admin.{$heading}")], $this->texts($page, 'h1'));
        $this->assertSame(['// '.__("admin.{$kicker}")], $this->texts($page, 'div:has(> h1) > p'));
    }

    public function test_the_line_above_the_title_takes_the_colour_it_is_given(): void
    {
        $line = fn (string $path) => $this->read($this->get($path)->getContent())->querySelector('div:has(> h1) > p');

        $this->assertStringStartsWith('text-secondary ', (string) $line('/fr/admin')?->getAttribute('class'));
        $this->assertStringStartsWith('text-base-content/70 ', (string) $line('/fr/admin/experiences')?->getAttribute('class'));
    }

    /** @return array<string, array{string, string}> */
    public static function forms(): array
    {
        return [
            'the homepage' => ['/fr/admin/homepage', 'put'],
            'the identity' => ['/fr/admin/identity', 'put'],
            'a new position' => ['/fr/admin/experiences', 'post'],
        ];
    }

    #[DataProvider('forms')]
    public function test_a_refused_form_says_every_reason_and_an_untouched_one_none(string $path, string $method): void
    {
        $form = $method === 'post' ? "{$path}/create" : $path;
        $box = 'main div.text-error';

        $this->assertNull($this->read($this->get($form)->assertOk()->getContent())->querySelector($box));

        // Too long for the identity, and nothing of what the two others require.
        $this->from($form)->{$method}($path, ['full_name' => str_repeat('a', 5000), 'contact_email' => 'nobody'])->assertRedirect($form);
        $reasons = Arr::flatten((array) data_get(session('errors'), 'default.messages'));
        $this->assertGreaterThan(1, count($reasons));

        $this->assertSame(
            array_map(static fn (string $reason): string => "✗ {$reason}", $reasons),
            $this->texts($this->read($this->get($form)->assertOk()->getContent()), "{$box} > p"),
        );
    }
}
