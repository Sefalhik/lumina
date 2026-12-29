<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * Everything a run would do, decided before it does any of it, so it can be shown, priced and
 * accepted first. {@see PlanRunner} carries it out.
 *
 * @template-covariant TTask of PlannedTask
 */
interface PlannedRun
{
    /** @var list<FrenchSource> every source read, one with nothing to do included */
    public array $sources { get; }

    /** @var list<TTask> only what has something to do */
    public array $tasks { get; }

    /**
     * The locales this run takes care of for a source: those it may write down as up to date.
     *
     * @return list<string>
     */
    public function localesOf(FrenchSource $source): array;

    public function stringCount(): int;

    public function hasErrors(): bool;

    /** Whether running it calls the API: a plan that only removes keys does not. */
    public function needsTranslation(): bool;
}
