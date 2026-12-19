<?php

declare(strict_types=1);

namespace Tests\Feature\Http\Middleware;

use App\Services\Privacy\ExpiredDataPruner;
use Illuminate\Support\Lottery;
use Mockery\MockInterface;
use RuntimeException;
use Tests\Concerns\AssertsLogs;
use Tests\TestCase;

/**
 * The visits do the cleaning, as they already do for the sessions: nothing to schedule on a server, and so
 * nothing whose silence would have to be watched (LUMN-123).
 */
class PruneExpiredDataTest extends TestCase
{
    use AssertsLogs;

    public function test_a_visit_that_is_drawn_prunes_once(): void
    {
        Lottery::alwaysWin();
        $this->mock(ExpiredDataPruner::class, fn (MockInterface $pruner) => $pruner->shouldReceive('prune')->once());

        $this->get('/fr/login')->assertOk();
    }

    public function test_one_visit_in_fifty_is_drawn(): void
    {
        // Every other case here decides the draw: none would notice odds that never win.
        $odds = [];
        Lottery::setResultFactory(function (int|float $chances, ?int $outOf) use (&$odds): bool {
            $odds[] = [$chances, $outOf];

            return false;
        });

        $this->get('/fr/login')->assertOk();

        $this->assertSame([[1, 50]], $odds);
    }

    public function test_a_visit_that_is_not_drawn_prunes_nothing(): void
    {
        Lottery::alwaysLose();
        $this->mock(ExpiredDataPruner::class, fn (MockInterface $pruner) => $pruner->shouldReceive('prune')->never());

        $this->get('/fr/login')->assertOk();
    }

    public function test_the_suite_draws_no_visit_so_no_test_deletes_the_logs_of_the_machine(): void
    {
        $this->mock(ExpiredDataPruner::class, fn (MockInterface $pruner) => $pruner->shouldReceive('prune')->never());

        for ($visit = 0; $visit < 5; $visit++) {
            $this->assertFalse(Lottery::odds(1, 1)->choose());
        }
        $this->get('/fr/login')->assertOk();
    }

    public function test_a_failure_is_logged_and_never_reaches_the_visitor(): void
    {
        Lottery::alwaysWin();
        $failure = new RuntimeException('the database is away');
        $this->mock(ExpiredDataPruner::class, fn (MockInterface $pruner) => $pruner->shouldReceive('prune')->andThrow($failure));
        $this->spyOnLogs();

        $this->get('/fr/login')->assertOk();

        $this->assertLogged('error', 'Expired data could not be pruned', ['step' => 'prune', 'exception' => $failure]);
    }
}
