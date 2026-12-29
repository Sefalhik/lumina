<?php

declare(strict_types=1);

namespace App\Console\Concerns;

use App\Services\Translation\PlannedRun;
use App\Services\Translation\PlannedTask;
use Illuminate\Support\Facades\Log;

/**
 * What `i18n:translate` and `cms:translate` share as commands: which locales a run targets, the one
 * question asked before anything is spent, and how a run ends (LUMN-110, LUMN-33). The work itself is in their
 * services; this is the conversation with whoever runs them.
 *
 * The using command declares the `--locale`, `--dry-run` and `--yes` options.
 */
trait TranslatesFromFrench
{
    /**
     * @return list<string>|int an exit code when the run goes no further
     */
    private function targetLocales(): array|int
    {
        if ((string) config('services.anthropic.api_key', '') === '' && ! $this->option('dry-run')) {
            $this->error('ANTHROPIC_API_KEY is not set. Add it to your .env file.');

            return self::FAILURE;
        }

        $requested = $this->option('locale');
        if ($requested === null) {
            return $this->allTargetLocales();
        }

        if ($requested === 'fr') {
            $this->warn('French is the source of truth — nothing to translate.');

            return self::SUCCESS;
        }

        if (! in_array($requested, $this->allTargetLocales(), true)) {
            $this->error("Locale '{$requested}' is not in the supported locales list.");

            return self::FAILURE;
        }

        return [$requested];
    }

    /**
     * @return list<string>
     */
    private function allTargetLocales(): array
    {
        /** @var list<string> $supported */
        $supported = config('i18n.supported_locales', []);

        return array_values(array_diff($supported, ['fr']));
    }

    /**
     * Once the plan is shown: whether the run ends there, and how. A plan that sends nothing is run
     * without a question, since it costs nothing.
     *
     * @param  PlannedRun<PlannedTask>  $plan
     * @return int|null an exit code when the run goes no further
     */
    private function stopsBeforeWriting(PlannedRun $plan, string $question): ?int
    {
        if ($this->option('dry-run')) {
            return $plan->hasErrors() ? self::FAILURE : self::SUCCESS;
        }

        if ($plan->needsTranslation() && ! $this->consents($question, $plan->stringCount())) {
            return $this->input->isInteractive() ? self::SUCCESS : self::FAILURE;
        }

        return null;
    }

    /** The last words of a run, and its exit code. */
    private function conclude(bool $succeeded, string $done): int
    {
        $this->newLine();
        $succeeded ? $this->info($done) : $this->error('Completed with errors: what failed is left to translate.');

        return $succeeded ? self::SUCCESS : self::FAILURE;
    }

    /**
     * Asks once for the whole plan. Outside a terminal there is no one to ask: without `--yes`,
     * the run stops before writing — never the silent "no" that left 138 lines to undo on 2026-11-12.
     */
    private function consents(string $question, int $count): bool
    {
        if ($this->option('yes')) {
            return true;
        }

        if (! $this->input->isInteractive()) {
            $this->error('Not run: outside a terminal, accept the plan with --yes.');
            Log::warning('Translation command refused to run without consent', $this->logContext(__FUNCTION__, 'refused_without_consent', [
                'command' => $this->getName(),
                'count' => $count,
            ]));

            return false;
        }

        if ($this->confirm($question, false)) {
            return true;
        }

        $this->info('Nothing translated, nothing written.');

        return false;
    }

    /**
     * @param  array<string, mixed>  $extra
     * @return array<string, mixed>
     */
    private function logContext(string $method, string $step, array $extra): array
    {
        return ['service' => self::class, 'method' => $method, 'step' => $step] + $extra;
    }
}
