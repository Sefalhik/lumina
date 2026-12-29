<?php

declare(strict_types=1);

namespace App\Services\Translation;

/**
 * What one run does to one record in one locale: the fields it translates.
 */
final readonly class CmsTask implements PlannedTask
{
    use SendsItsFrench;

    /**
     * @param  list<string>  $keys  the fields to translate
     */
    public function __construct(
        public CmsSource $source,
        public string $locale,
        public array $keys,
    ) {}
}
