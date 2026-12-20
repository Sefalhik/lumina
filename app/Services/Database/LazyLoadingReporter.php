<?php

declare(strict_types=1);

namespace App\Services\Database;

use Illuminate\Database\LazyLoadingViolationException;
use Illuminate\Support\Facades\Log;

/**
 * Writes down that a page read a relation it had not loaded — one query per row (LUMN-173).
 *
 * Only where visitors are: where code is written, Laravel throws instead. See
 * AppServiceProvider::forbidLazyLoading().
 *
 * One instance per request: the hundred rows of a list are one mistake, and one line.
 */
final class LazyLoadingReporter
{
    /** @var array<string, true> */
    private array $reported = [];

    public function report(LazyLoadingViolationException $violation): void
    {
        $relation = "{$violation->model}::{$violation->relation}";

        if (isset($this->reported[$relation])) {
            return;
        }

        $this->reported[$relation] = true;

        Log::warning('Relation loaded lazily', [
            'service' => self::class,
            'method' => __FUNCTION__,
            'step' => 'lazy_loading',
            'model' => $violation->model,
            'relation' => $violation->relation,
            // Its trace leads to the line that read the relation.
            'exception' => $violation,
        ]);
    }
}
