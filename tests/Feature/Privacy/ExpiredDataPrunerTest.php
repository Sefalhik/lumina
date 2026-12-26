<?php

declare(strict_types=1);

namespace Tests\Feature\Privacy;

use App\Services\Privacy\ExpiredDataPruner;
use Carbon\CarbonImmutable;
use Illuminate\Cache\RateLimiter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\AssertsLogs;
use Tests\Concerns\UsesTemporaryDirectory;
use Tests\TestCase;
use UnexpectedValueException;

/**
 * What the legal page promises about durations is kept here (LUMN-123). It deletes, so most of these cases
 * say what it must leave alone. The files live in a directory of the test's own, never in storage/logs.
 */
class ExpiredDataPrunerTest extends TestCase
{
    use AssertsLogs;
    use RefreshDatabase;
    use UsesTemporaryDirectory;

    private const string NOW = '2027-03-31 12:00:00';

    private string $logs;

    protected function setUp(): void
    {
        parent::setUp();

        $this->logs = $this->temporaryDirectory();
        config([
            'logging.channels.daily.path' => $this->logs.'/laravel.log',
            'logging.channels.daily.days' => 30,
            'cache.default' => 'database',
        ]);
    }

    private function prune(): void
    {
        app(ExpiredDataPruner::class)->prune(CarbonImmutable::parse(self::NOW));
    }

    private function logFile(string $name): string
    {
        File::put($this->logs.'/'.$name, 'a line');

        return $this->logs.'/'.$name;
    }

    /** @return array<string, array{string}> */
    public static function expiredLogs(): array
    {
        return [
            'thirty days old: today is the first of the thirty kept' => ['laravel-2027-03-01.log'],
            'a month older' => ['laravel-2027-02-01.log'],
            'of another year, whose month and day are greater' => ['laravel-2026-12-31.log'],
        ];
    }

    #[DataProvider('expiredLogs')]
    public function test_a_log_past_its_duration_is_deleted_however_few_there_are(string $name): void
    {
        // Monolog keeps the last thirty files, not the last thirty days: alone in its directory, a log
        // of September was still on preprod in December.
        $file = $this->logFile($name);

        $this->prune();

        $this->assertFileDoesNotExist($file);
    }

    /** @return array<string, array{string}> */
    public static function filesToKeep(): array
    {
        return [
            'the log of today' => ['laravel-2027-03-31.log'],
            'the last day kept' => ['laravel-2027-03-02.log'],
            'a date to come' => ['laravel-2027-04-30.log'],
            'the undated log of another channel' => ['laravel.log'],
            'the log of the deployments' => ['deployments.log'],
            'another program, dated the same way' => ['worker-2026-01-01.log'],
            'a name that only begins like a log' => ['laravel-2026-01-01.log.kept'],
            'a name that only ends like a log' => ['my-laravel-2026-01-01.log'],
            'a name on two lines' => ["laravel-2026-01-01.log\n"],
            'a date written otherwise' => ['laravel-2026-1-1.log'],
        ];
    }

    #[DataProvider('filesToKeep')]
    public function test_everything_else_in_the_directory_is_left_alone(string $name): void
    {
        $file = $this->logFile($name);

        $this->prune();

        $this->assertFileExists($file);
    }

    public function test_a_directory_named_like_an_expired_log_is_left_alone(): void
    {
        File::makeDirectory($this->logs.'/laravel-2026-01-01.log');
        $this->spyOnLogs();

        $this->prune();

        $this->assertNotLogged('warning', 'Expired log file could not be deleted');

        $this->assertDirectoryExists($this->logs.'/laravel-2026-01-01.log');
    }

    public function test_the_duration_is_the_one_of_the_channel(): void
    {
        config(['logging.channels.daily.days' => 5]);
        $expired = $this->logFile('laravel-2027-03-26.log');
        $kept = $this->logFile('laravel-2027-03-27.log');

        $this->prune();

        $this->assertFileDoesNotExist($expired);
        $this->assertFileExists($kept);
    }

    public function test_a_log_directory_that_does_not_exist_yet_is_not_an_error(): void
    {
        config(['logging.channels.daily.path' => $this->logs.'/missing/laravel.log']);

        $this->prune();

        $this->assertDirectoryDoesNotExist($this->logs.'/missing');
    }

    public function test_a_log_that_cannot_be_deleted_is_reported_and_the_rest_is_still_done(): void
    {
        $this->logFile('laravel-2026-01-01.log');
        $this->cacheRow('login:someone|192.0.2.1', self::NOW);
        $this->spyOnLogs();
        chmod($this->logs, 0555);

        try {
            $this->prune();
        } finally {
            chmod($this->logs, 0755);
        }

        $this->assertLogged('warning', 'Expired log file could not be deleted', ['step' => 'delete_log', 'file' => 'laravel-2026-01-01.log']);
        $this->assertSame(0, DB::table('cache')->count());
    }

    private function cacheRow(string $key, string $expiration): void
    {
        DB::table('cache')->insert(['key' => $key, 'value' => 'i:5;', 'expiration' => CarbonImmutable::parse($expiration)->getTimestamp()]);
    }

    public function test_expired_cache_rows_leave_the_table_and_the_others_stay(): void
    {
        // A failed login counts under a key that holds the visitor's address, and Laravel's database
        // cache deletes an expired row only when the same key is asked for again: never, for a passer-by.
        $this->cacheRow('expired', '2027-03-31 11:59:59');
        $this->cacheRow('expiring now', self::NOW);
        $this->cacheRow('still valid', '2027-03-31 12:00:01');

        $this->prune();

        $this->assertSame(['still valid'], DB::table('cache')->pluck('key')->all());
    }

    public function test_a_lockout_under_way_survives(): void
    {
        $this->travelTo(CarbonImmutable::parse(self::NOW));
        $limiter = new RateLimiter(Cache::store('database'));
        $limiter->increment('login:someone|192.0.2.1', 60);

        $this->prune();

        $this->assertTrue($limiter->tooManyAttempts('login:someone|192.0.2.1', 1));
    }

    public function test_a_cache_that_names_no_store_is_left_to_whoever_reads_it(): void
    {
        config(['cache.default' => 'misspelt']);
        $this->cacheRow('expired', '2027-03-31 11:59:59');

        $this->prune();

        $this->assertSame(1, DB::table('cache')->count());
    }

    public function test_a_log_directory_that_cannot_be_read_is_said_and_does_not_stop_the_rest(): void
    {
        $this->cacheRow('expired', '2027-03-31 11:59:59');
        chmod($this->logs, 0000);

        try {
            $this->prune();
            $this->fail('A directory that cannot be read passed for an empty one.');
        } catch (UnexpectedValueException) {
            // PruneExpiredData logs it: PruneExpiredDataTest.
        } finally {
            chmod($this->logs, 0755);
        }

        $this->assertSame(0, DB::table('cache')->count());
    }

    public function test_a_cache_kept_elsewhere_is_not_looked_for_in_the_database(): void
    {
        config(['cache.default' => 'array']);
        $this->cacheRow('expired', '2027-03-31 11:59:59');

        $this->prune();

        $this->assertSame(1, DB::table('cache')->count());
    }
}
