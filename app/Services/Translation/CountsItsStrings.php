<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * What a {@see PlannedRun} says of itself from its tasks and its errors.
 */
trait CountsItsStrings
{
    public function stringCount(): int
    {
        return array_sum(array_map(static fn (PlannedTask $task): int => count($task->keys), $this->tasks));
    }

    public function hasErrors(): bool
    {
        return $this->errors !== [];
    }

    public function needsTranslation(): bool
    {
        return $this->stringCount() > 0;
    }
}
