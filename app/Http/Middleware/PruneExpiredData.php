<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Services\Privacy\ExpiredDataPruner;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Lottery;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * One visit in fifty, once answered, deletes the traces whose time is up (LUMN-123) — how Laravel sweeps its
 * sessions. Nothing to schedule on the server, and so nothing that could stop without anyone noticing.
 */
class PruneExpiredData
{
    private const int DRAWN = 1;

    private const int OUT_OF = 50;

    public function __construct(private readonly ExpiredDataPruner $pruner) {}

    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }

    public function terminate(): void
    {
        if (! Lottery::odds(self::DRAWN, self::OUT_OF)->choose()) {
            return;
        }

        try {
            $this->pruner->prune(CarbonImmutable::now());
        } catch (Throwable $e) {
            Log::error('Expired data could not be pruned', [
                'service' => self::class,
                'method' => __FUNCTION__,
                'step' => 'prune',
                'exception' => $e,
            ]);
        }
    }
}
