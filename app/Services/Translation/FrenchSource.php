<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * A French text and its name in the registry: a file of the repository, a record of the database.
 */
interface FrenchSource
{
    public string $id { get; }

    /** @var array<array-key, string> the French, flat */
    public array $strings { get; }

    /** The syntax of its texts, which a translation must leave intact. */
    public function textFormat(): TextFormat;
}
