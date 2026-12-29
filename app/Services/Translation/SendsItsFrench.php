<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * What a {@see PlannedTask} sends: the French of the texts it names, and no other.
 */
trait SendsItsFrench
{
    /**
     * @return array<array-key, string>
     */
    public function strings(): array
    {
        return array_intersect_key($this->source->strings, array_flip($this->keys));
    }
}
