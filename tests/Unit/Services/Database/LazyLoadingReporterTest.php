<?php

declare(strict_types=1);

namespace Tests\Unit\Services\Database;

use App\Models\Experience;
use App\Models\User;
use App\Services\Database\LazyLoadingReporter;
use Illuminate\Database\LazyLoadingViolationException;
use Tests\Concerns\AssertsLogs;
use Tests\TestCase;

/**
 * What is written, and how often. That it is called, and where it is not, is
 * tests/Feature/Database/LazyLoadingTest.php.
 */
class LazyLoadingReporterTest extends TestCase
{
    use AssertsLogs;

    public function test_it_names_the_model_and_the_relation_and_keeps_the_way_there(): void
    {
        $this->spyOnLogs();
        $violation = new LazyLoadingViolationException(new User, 'roles');

        (new LazyLoadingReporter)->report($violation);

        $this->assertLogged('warning', 'Relation loaded lazily', [
            'service' => LazyLoadingReporter::class,
            'method' => 'report',
            'step' => 'lazy_loading',
            'model' => User::class,
            'relation' => 'roles',
            'exception' => $violation,
        ]);
    }

    public function test_a_relation_is_reported_once_however_many_rows_read_it(): void
    {
        $this->spyOnLogs();
        $reporter = new LazyLoadingReporter;

        for ($row = 0; $row < 100; $row++) {
            $reporter->report(new LazyLoadingViolationException(new User, 'roles'));
        }

        $this->logSpy()->shouldHaveReceived('warning')->once();
    }

    public function test_each_relation_of_each_model_is_reported(): void
    {
        $this->spyOnLogs();
        $reporter = new LazyLoadingReporter;

        $reporter->report(new LazyLoadingViolationException(new User, 'roles'));
        $reporter->report(new LazyLoadingViolationException(new User, 'permissions'));
        $reporter->report(new LazyLoadingViolationException(new Experience, 'roles'));

        $this->logSpy()->shouldHaveReceived('warning')->times(3);
    }
}
