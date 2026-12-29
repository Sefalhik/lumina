<?php

declare(strict_types=1);

namespace App\Services\Translation;

use App\Services\AnthropicTranslator;

/**
 * What both translations do with a plan once it is made, whether it is about files
 * ({@see LangFileTranslation}) or about records ({@see CmsTranslation}): price it, run it, and keep
 * the registry of what each locale received and still owes.
 */
final readonly class PlanRunner
{
    public function __construct(
        private AnthropicTranslator $translator,
        private TranslationSources $sources,
        private TranslationContext $context,
    ) {}

    /**
     * What running the plan would send.
     *
     * @param  PlannedRun<PlannedTask>  $plan
     */
    public function estimate(PlannedRun $plan): TranslationEstimate
    {
        $estimate = new TranslationEstimate;
        foreach ($plan->tasks as $task) {
            $estimate = $estimate->plus($this->translator->estimate($task->strings(), $task->locale, $this->context, $task->source->textFormat()));
        }

        return $estimate;
    }

    public function model(): string
    {
        return $this->translator->model($this->context);
    }

    /**
     * @return array<array-key, string>|null null when nothing usable came back
     */
    public function translate(PlannedTask $task): ?array
    {
        return $this->translator->translate($task->strings(), $task->locale, $this->context, $task->source->textFormat());
    }

    /**
     * Runs a plan, then records in the registry what each locale received and what it still owes.
     *
     * @template TTask of PlannedTask
     *
     * @param  PlannedRun<TTask>  $plan
     * @param  callable(TTask): bool  $run  does one task, and says whether it is done
     * @param  list<string>  $allLocales  every target locale, not only this run's
     * @param  (callable(TTask, bool): void)|null  $onTask  told the outcome of each task
     * @return bool whether the plan had no error and every task was done
     */
    public function apply(PlannedRun $plan, callable $run, array $allLocales, ?callable $onTask): bool
    {
        $succeeded = ! $plan->hasErrors();
        $owed = [];

        foreach ($plan->tasks as $task) {
            $done = $run($task);
            if ($onTask !== null) {
                $onTask($task, $done);
            }
            if (! $done) {
                $owed[$task->source->id][$task->locale] = $task->keys;
                $succeeded = false;
            }
        }

        foreach ($plan->sources as $source) {
            $outcome = ($owed[$source->id] ?? []) + array_fill_keys($plan->localesOf($source), []);
            $this->sources->record($source->id, $source->strings, $outcome, $allLocales);
        }

        return $succeeded;
    }
}
