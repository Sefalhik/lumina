<?php

declare(strict_types=1);

namespace App\Services\Content;

use RuntimeException;

/**
 * Content that cannot be exported as it stands. Nothing has been written: the message is made to be
 * shown, and the step and the context to be logged.
 */
final class SeedExportRefused extends RuntimeException
{
    /** @param array<string, string> $context */
    public function __construct(
        string $message,
        public readonly string $step,
        public readonly array $context = [],
    ) {
        parent::__construct($message);
    }
}
