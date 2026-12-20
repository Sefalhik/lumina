<?php

declare(strict_types=1);

namespace Tests\Feature\Database;

use App\Models\User;
use Illuminate\Database\LazyLoadingViolationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\Concerns\RebootsInEnvironment;
use Tests\Concerns\UsesTemporaryDirectory;
use Tests\TestCase;

/**
 * A relation read in a loop without having been loaded costs one query per row, and shows nowhere
 * (LUMN-173). It is an error where code is written, and a line in the logs where visitors are.
 *
 * Every case has two users: Laravel only watches rows that were loaded together, and one alone would
 * make each of these tests pass on nothing — test_a_row_loaded_alone_is_not_watched() says so.
 */
class LazyLoadingTest extends TestCase
{
    use RebootsInEnvironment;
    use RefreshDatabase;
    use UsesTemporaryDirectory;

    /** Starts the application again, as it would in that environment, on the test database. */
    private function startIn(string $environment): void
    {
        $this->rebootIn($environment);
        $this->refreshDatabase();
    }

    private function users(int $count): void
    {
        $role = Role::create(['name' => 'member', 'guard_name' => 'web']);
        User::factory()->count($count)->create()->each(static fn (User $user) => $user->assignRole($role));
    }

    /** What a page listing users with their roles would do. @return list<string> */
    private function rolesOfEveryUser(bool $loadedAhead = false): array
    {
        return array_values(($loadedAhead ? User::with('roles') : User::query())->get()
            ->map(static fn (User $user): string => $user->roles->implode('name', ', '))
            ->all());
    }

    /** @return array<string, array{string}> */
    public static function whereCodeIsWritten(): array
    {
        return ['a developer\'s machine' => ['local'], 'the tests' => ['testing']];
    }

    #[DataProvider('whereCodeIsWritten')]
    public function test_it_is_an_error_that_names_the_model_and_the_relation(string $environment): void
    {
        $this->startIn($environment);
        $this->users(2);

        $this->expectException(LazyLoadingViolationException::class);
        $this->expectExceptionMessageIsOrContains('[roles] on model [App\Models\User]');

        $this->rolesOfEveryUser();
    }

    public function test_a_relation_loaded_ahead_is_read_freely(): void
    {
        $this->users(2);

        $this->assertSame(['member', 'member'], $this->rolesOfEveryUser(loadedAhead: true));
    }

    /** @return array<string, array{string}> */
    public static function whereVisitorsAre(): array
    {
        return ['production, and preprod, which runs as it' => ['production'], 'an environment nobody thought of' => ['staging']];
    }

    #[DataProvider('whereVisitorsAre')]
    public function test_a_visitor_gets_the_page_and_the_logs_get_one_line(string $environment): void
    {
        $this->startIn($environment);
        $this->users(3);
        Route::get('/users-and-roles', fn (): array => $this->rolesOfEveryUser());
        // The channel and the level of the servers, written for real: a line below that level, or one
        // Monolog could not write, would be seen by a spy and by nobody else.
        config([
            'logging.default' => 'daily',
            'logging.channels.daily.level' => 'warning',
            'logging.channels.daily.path' => $this->temporaryDirectory().'/laravel.log',
        ]);

        $this->get('/users-and-roles')->assertOk()->assertExactJson(['member', 'member', 'member']);

        $files = glob($this->temporaryDirectory().'/laravel-*.log') ?: [];
        $this->assertCount(1, $files);
        $log = (string) file_get_contents($files[0]);
        $this->assertSame(1, substr_count($log, 'WARNING: Relation loaded lazily'));
        $this->assertStringContainsString('"relation":"roles"', $log);
        // The way to the line that read the relation, this file here.
        $this->assertStringContainsString(basename(__FILE__), $log);
    }

    public function test_an_application_started_after_production_is_strict_again(): void
    {
        // The setting is static: left by a first application, it would silence every one after it.
        $this->startIn('production');
        $this->startIn('testing');
        $this->users(2);

        $this->expectException(LazyLoadingViolationException::class);

        $this->rolesOfEveryUser();
    }

    public function test_a_row_loaded_alone_is_not_watched(): void
    {
        // Laravel's limit, not a choice: a test of a list starts from two rows, or checks nothing.
        $this->users(1);

        $this->assertSame(['member'], $this->rolesOfEveryUser());
    }
}
