<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * Everything a run of `i18n:translate` would do, computed before it does any of it — so it can be
 * shown, priced and confirmed first.
 *
 * @implements PlannedRun<TranslationTask>
 */
final readonly class TranslationPlan implements PlannedRun
{
    use CountsItsStrings {
        stringCount as keyCount;
    }

    /**
     * @param  list<LangSource>  $sources  the sources that could be read
     * @param  list<string>  $locales  the locales of this run
     * @param  list<TranslationTask>  $tasks  only targets with something to do
     * @param  array<string, list<string>>  $unreadableTargets  source id → locales whose target could not be read
     * @param  list<string>  $errors  what could not be read, for display
     */
    public function __construct(
        public array $sources,
        public array $locales,
        public array $tasks,
        public array $unreadableTargets,
        public array $errors,
    ) {}

    /** Not one whose target could not be read: it stays owed, never written down as done. */
    public function localesOf(FrenchSource $source): array
    {
        return array_values(array_diff($this->locales, $this->unreadableTargets[$source->id] ?? []));
    }
}
