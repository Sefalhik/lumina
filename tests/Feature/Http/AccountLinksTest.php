<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Models\User;
use Dom\HTMLDocument;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * What an account leads to from a public page: once in the menu of a phone, once in that of a desk (LUMN-254).
 */
class AccountLinksTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    private const string LINKS = 'header a[href$="/fr/admin"]';

    private const string WAY_OUT = 'header form[action$="/fr/logout"]';

    private function home(?string $role = null): HTMLDocument
    {
        if ($role !== null) {
            $user = User::factory()->create(['name' => 'Someone']);
            $user->assignRole(Role::findOrCreate($role, 'web'));
            $this->actingAs($user);
        }

        return $this->read($this->get('/fr/')->assertOk()->getContent());
    }

    public function test_an_administrator_reaches_the_administration_and_the_way_out_from_both_menus(): void
    {
        $page = $this->home('admin');

        $this->assertSame([__('nav.admin_panel'), __('nav.admin_panel')], $this->said($page, self::LINKS));
        $this->assertSame([__('nav.admin_panel'), __('nav.admin_panel')], $this->texts($page, self::LINKS));
        $this->assertSame([__('nav.logout'), __('nav.logout')], $this->said($page, self::WAY_OUT.' button'));
        $this->assertCount(1, $page->querySelectorAll('#mobile-menu form[action$="/fr/logout"]'));
        // Laravel does not check the token in a test: without it, nobody could leave.
        $this->assertCount(2, $page->querySelectorAll(self::WAY_OUT.' input[name="_token"]'));
    }

    public function test_a_member_has_the_way_out_alone(): void
    {
        $page = $this->home('member');

        $this->assertCount(0, $page->querySelectorAll(self::LINKS));
        $this->assertCount(2, $page->querySelectorAll(self::WAY_OUT));
    }

    public function test_a_visitor_has_neither(): void
    {
        $page = $this->home();

        $this->assertCount(0, $page->querySelectorAll(self::LINKS.', '.self::WAY_OUT));
    }
}
