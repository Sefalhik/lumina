<?php

declare(strict_types=1);

namespace Tests\Feature\Database;

use App\Models\User;
use Illuminate\Support\Facades\Artisan;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\RebootsOnTheTestDatabase;
use Tests\TestCase;

/**
 * Five commands of Laravel empty a database, and `--force` was all it took on a server (LUMN-251).
 * `migrate:rollback` is the one that looks harmless: it undoes the last batch, and an environment
 * created in one go has a single one.
 */
class DestructiveCommandsTest extends TestCase
{
    use RebootsOnTheTestDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mockConsoleOutput = false;
    }

    /** @return iterable<string, array{string, string}> */
    public static function destructiveCommandsWhereVisitorsAre(): iterable
    {
        foreach (self::whereVisitorsAre() as $place => [$environment]) {
            foreach (['migrate:rollback', 'migrate:reset', 'migrate:refresh', 'migrate:fresh', 'db:wipe'] as $command) {
                yield "{$command} — {$place}" => [$command, $environment];
            }
        }
    }

    #[DataProvider('destructiveCommandsWhereVisitorsAre')]
    public function test_it_is_refused_even_when_forced(string $command, string $environment): void
    {
        $this->startIn($environment);
        User::factory()->create();

        $this->assertSame(1, Artisan::call($command, ['--force' => true]));

        $this->assertStringContainsString('prohibited', Artisan::output());
        $this->assertSame(1, User::count());
    }

    public function test_naming_another_environment_on_the_command_line_does_not_open_it(): void
    {
        $arguments = $_SERVER['argv'];
        $this->rebootIn('production');

        try {
            $_SERVER['argv'] = ['artisan', 'migrate:rollback', '--env=local'];
            $this->refreshApplication();
        } finally {
            $_SERVER['argv'] = $arguments;
        }

        $this->refreshDatabase();

        $this->assertSame('local', app()->environment());
        $this->assertSame(1, Artisan::call('migrate:rollback', ['--force' => true]));
    }

    #[DataProvider('whereCodeIsWritten')]
    public function test_a_developer_still_goes_back(string $environment): void
    {
        $this->startIn($environment);

        $this->assertSame(0, Artisan::call('migrate:rollback', ['--step' => 1]));
    }

    public function test_an_application_started_after_production_is_free_again(): void
    {
        // The setting is static: left by a first application, it would lock every one after it.
        $this->startIn('production');
        $this->startIn('testing');

        $this->assertSame(0, Artisan::call('migrate:rollback', ['--step' => 1]));
    }
}
