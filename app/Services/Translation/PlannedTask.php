<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * What one run does to one source in one locale, whatever it is written in.
 */
interface PlannedTask
{
    public FrenchSource $source { get; }

    public string $locale { get; }

    /** @var list<string> the names of the texts to translate */
    public array $keys { get; }

    /**
     * @return array<array-key, string> the French of the texts to translate
     */
    public function strings(): array;
}
