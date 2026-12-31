<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Models\User;
use App\Services\SpokenTextService;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route as RegisteredRoute;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpFoundation\Response;
use Tests\Concerns\ReadsPages;
use Tests\Support\Html\DrawnCapitals;
use Tests\TestCase;

/**
 * Every page a visitor can open is one the browser tests listen to (LUMN-254): a new one cannot be forgotten. What it
 * says is heard in tests/e2e/spoken-text.spec.js.
 */
class ListenedPagesTest extends TestCase
{
    use ReadsPages, RefreshDatabase;

    /** @return list<string> their address, in the form a route gives it */
    private function publicPages(): array
    {
        return collect(Route::getRoutes()->getRoutes())
            ->filter(fn (RegisteredRoute $route): bool => in_array('GET', $route->methods(), true)
                && str_starts_with($route->uri(), '{lang}')
                && ! in_array(Authenticate::class, app('router')->gatherRouteMiddleware($route), true))
            ->map(fn (RegisteredRoute $route): string => $route->uri())
            ->values()
            ->all();
    }

    public function test_every_public_page_is_listened_to(): void
    {
        $listened = (string) file_get_contents(base_path('tests/e2e/helpers/public-pages.js'));
        preg_match_all("#^    \['/([^']+)'#m", $listened, $paths);
        $pages = $this->publicPages();

        $this->assertContains('{lang}/cv', $pages);
        $this->assertNotContains('{lang}/admin', $pages);
        $forgotten = array_filter($pages, static function (string $uri) use ($paths): bool {
            $pattern = '#^'.preg_replace('/\\\\\{\w+\\\\\}/', '[^/]+', preg_quote($uri, '#')).'/?$#';

            return ! array_any($paths[1], static fn (string $path): bool => preg_match($pattern, $path) === 1);
        });

        $this->assertSame([], array_values($forgotten), 'Add these pages to tests/e2e/helpers/public-pages.js, each with a text it says.');
    }

    public function test_no_component_is_left_unread_in_a_page_nor_any_text_spelt(): void
    {
        foreach ($this->publicPages() as $uri) {
            $this->assertIsWellSaid($this->get(str_replace(['{lang}', '{slug}'], ['fr', 'x'], $uri))->assertOk(), $uri);
        }
    }

    public function test_so_are_the_pages_no_browser_test_opens(): void
    {
        $this->assertIsWellSaid($this->followingRedirects()->from('/fr/login')->post('/fr/login', ['email' => 'nobody'])->assertSeeHtml('<p class="text-error'), 'a refused login');
        $this->assertIsWellSaid($this->get('/fr/no-such-page')->assertNotFound(), 'an error');

        $user = User::factory()->create(['two_factor_confirmed_at' => null]);
        $user->assignRole(Role::findOrCreate('admin', 'web'));
        $this->actingAs($user);
        $this->assertIsWellSaid($this->get('/fr')->assertSee(__('nav.admin_panel')), 'the menus of an account');
        $this->assertIsWellSaid($this->get('/fr/two-factor/setup')->assertOk(), 'the second factor, set up');
        $this->assertIsWellSaid($this->followingRedirects()->from('/fr/two-factor/setup')->post('/fr/two-factor/setup', ['code' => '1'])->assertSeeHtml('<p class="text-error'), 'a refused code');

        $user->forceFill(['two_factor_confirmed_at' => '2026-12-01 08:00:00'])->save();
        $this->assertIsWellSaid($this->get('/fr/two-factor/challenge')->assertOk(), 'the second factor, asked for');
    }

    /** @param TestResponse<Response> $response */
    private function assertIsWellSaid(TestResponse $response, string $page): void
    {
        // A mistake in its attributes, and Blade writes the tag as it is: the text is gone, and nothing fails.
        $response->assertDontSeeHtml('<x-');
        $html = $this->read($response->getContent());
        $this->assertSame([], new DrawnCapitals()->in($html), "{$page}: put these texts in <x-said>.");

        // Said before anything else, and it has one text for the tab and for the ear: it must be right as it is.
        [$title] = $this->texts($html, 'title');
        $this->assertSame(new SpokenTextService()->of($title), $title, "{$page}: write its title in full.");
        $this->assertStringNotContainsString('|', $title, "{$page}: a voice names this sign.");
    }
}
