<?php

declare(strict_types=1);

namespace Tests\Feature\Http;

use App\Services\ErrorPageService;
use Illuminate\Contracts\Foundation\MaintenanceMode;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Lang;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Vite;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Concerns\ReadsPages;
use Tests\TestCase;

/**
 * LUMN-105: an error answers with a page of the site, in the visitor's language, says nothing of the inside, and
 * leans on nothing that may be what broke. Which language and which text: ErrorPageServiceTest.
 */
class ErrorPagesTest extends TestCase
{
    use ReadsPages;

    /** What no visitor may read: a path, a query, a class. */
    private const string SECRET = '/srv/app/Secret.php select * from users App\\Secret';

    protected function setUp(): void
    {
        parent::setUp();

        // What preprod and production run with.
        config(['app.debug' => false]);
        Route::get('/lumina-test-boom', fn () => throw new RuntimeException(self::SECRET));
        Route::get('/lumina-test-abort/{status}', fn (int $status) => abort($status, self::SECRET));
    }

    #[DataProvider('statuses')]
    public function test_an_error_answers_with_a_page_of_the_site_and_nothing_of_its_message(int $status, string $text): void
    {
        $response = $this->get("/lumina-test-abort/{$status}", ['Accept-Language' => 'fr'])->assertStatus($status);

        $this->assertIsOurPage($response, $status, $text, 'fr');
        $this->assertTellsNothing($response);
    }

    /** @return array<int, array{int, string}> */
    public static function statuses(): array
    {
        return [
            // Laravel ships a page for these two, and the site has no text of its own for them.
            '401' => [401, '4xx'],
            '402' => [402, '4xx'],
            '403' => [403, '403'],
            '404' => [404, '404'],
            // Laravel ships none for this one.
            '405' => [405, '4xx'],
            '419' => [419, '419'],
            '429' => [429, '429'],
            '500' => [500, '500'],
            '502' => [502, '5xx'],
            '503' => [503, '503'],
        ];
    }

    public function test_no_page_of_laravel_s_is_left_to_show_through(): void
    {
        // Laravel falls back on its own views: one that a later version adds must get ours.
        $shipped = File::glob(base_path('vendor/laravel/framework/src/Illuminate/Foundation/Exceptions/views/[0-9]*.blade.php'));
        $this->assertNotEmpty($shipped);

        foreach ($shipped as $view) {
            $this->assertFileExists(resource_path('views/errors/'.basename((string) $view)));
        }
        $this->assertFileDoesNotExist(resource_path('views/errors/minimal.blade.php'));
    }

    public function test_an_exception_nobody_planned_says_nothing_of_itself(): void
    {
        $response = $this->get('/lumina-test-boom', ['Accept-Language' => 'fr'])->assertStatus(Response::HTTP_INTERNAL_SERVER_ERROR);

        $this->assertIsOurPage($response, 500, '500', 'fr');
        $this->assertTellsNothing($response);
    }

    public function test_a_developer_keeps_laravel_s_debug_page(): void
    {
        config(['app.debug' => true]);

        // Not told by its title: the debug page quotes the source of this very test.
        $this->get('/lumina-test-boom')
            ->assertStatus(Response::HTTP_INTERNAL_SERVER_ERROR)->assertSee('RuntimeException')->assertDontSeeHtml('<body class="error-page');
    }

    public function test_the_page_shows_when_the_database_does_not_answer(): void
    {
        Exceptions::fake();
        $connection = (string) config('database.default');
        // Port 1 refuses at once. The session is read there first, as on the real site.
        config(["database.connections.{$connection}.port" => 1, 'session.driver' => 'database']);
        DB::purge($connection);

        $response = $this->get('/fr')->assertStatus(Response::HTTP_INTERNAL_SERVER_ERROR);

        $this->assertIsOurPage($response, 500, '500', 'fr');
        $this->assertTellsNothing($response);
        // One error, the database's: drawing the page raised no second one.
        Exceptions::assertReportedCount(1);
    }

    public function test_without_compiled_styles_the_error_still_answers_and_still_says_nothing(): void
    {
        $this->withVite();
        Vite::useBuildDirectory('lumina-no-such-build');

        $response = $this->get('/lumina-test-boom')->assertStatus(Response::HTTP_INTERNAL_SERVER_ERROR);

        $this->assertTellsNothing($response);
    }

    public function test_the_language_of_the_address_wins_over_the_browser_s(): void
    {
        $response = $this->get('/de/lumina-no-such-page', ['Accept-Language' => 'it'])->assertNotFound();

        $this->assertIsOurPage($response, 404, '404', 'de');
    }

    public function test_an_address_without_a_language_follows_the_browser(): void
    {
        $response = $this->get('/lumina-no-such-page', ['Accept-Language' => 'it-IT,it;q=0.9'])->assertNotFound();

        $this->assertIsOurPage($response, 404, '404', 'it');
    }

    public function test_too_many_requests_say_when_to_come_back(): void
    {
        Route::get('/lumina-test-throttled', fn () => 'ok')->middleware('throttle:1,1');
        $this->get('/lumina-test-throttled')->assertOk();

        $response = $this->get('/lumina-test-throttled', ['Accept-Language' => 'fr'])->assertTooManyRequests();

        $this->assertIsOurPage($response, 429, '429', 'fr');
        $this->assertGreaterThan(0, (int) $response->headers->get('Retry-After'));
    }

    public function test_the_maintenance_page_says_when_to_come_back(): void
    {
        // Laravel's own switch is a file beside the application: this one touches nothing.
        $this->app->instance(MaintenanceMode::class, new class implements MaintenanceMode
        {
            /** @param array<string, mixed> $payload */
            public function activate(array $payload): void {}

            public function deactivate(): void {}

            public function active(): bool
            {
                return true;
            }

            /** @return array<string, mixed> */
            public function data(): array
            {
                return ['retry' => 60];
            }
        });

        $response = $this->get('/fr')->assertServiceUnavailable();

        $this->assertIsOurPage($response, 503, '503', 'fr');
        $response->assertHeader('Retry-After', '60');
    }

    /** @param TestResponse<Response> $response */
    private function assertIsOurPage(TestResponse $response, int $status, string $key, string $locale): void
    {
        $title = app(ErrorPageService::class)->title($status);
        // Without this, a missing text falls back on the French one, and the page passes for translated.
        $this->assertTrue(Lang::hasForLocale("errors.{$key}", $locale), "errors.{$key} is not written in {$locale}.");

        $response->assertSee(__("errors.{$key}", locale: $locale))->assertSeeHtml("<html lang=\"{$locale}\"")->assertSeeHtml('<meta name="viewport" content="width=device-width')->assertSeeHtml("<title>{$status} — {$title} — cardascia-it</title>")->assertSeeHtml('href="'.route('home', ['lang' => $locale]).'"')
            ->assertSee(__('errors.home', locale: $locale));

        $page = $this->read((string) $response->getContent());
        $this->assertSame([$title], $this->texts($page, 'h1[lang="en"]'));
        $this->assertSame([$title], $this->said($page, 'h1[lang="en"]'));
    }

    /** @param TestResponse<Response> $response */
    private function assertTellsNothing(TestResponse $response): void
    {
        foreach (explode(' ', self::SECRET) as $word) {
            if (strlen($word) > 4) {
                $response->assertDontSee($word);
            }
        }
        foreach (['Stack trace', 'vendor/', 'Illuminate\\', 'SQLSTATE', base_path()] as $marker) {
            $response->assertDontSee($marker);
        }
    }
}
