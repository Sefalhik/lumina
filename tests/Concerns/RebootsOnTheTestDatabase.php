<?php

declare(strict_types=1);

namespace Tests\Concerns;

use Illuminate\Foundation\Testing\RefreshDatabase;

/**
 * Starts the application again under another APP_ENV, on the test database, and says which environments
 * are on which side: where code is written, everything is allowed and nothing is hidden; anywhere else,
 * an unknown name included, visitors and their data come first.
 */
trait RebootsOnTheTestDatabase
{
    use RebootsInEnvironment;
    use RefreshDatabase;

    private function startIn(string $environment): void
    {
        $this->rebootIn($environment);
        $this->refreshDatabase();
    }

    /** @return array<string, array{string}> */
    public static function whereCodeIsWritten(): array
    {
        return ['a developer\'s machine' => ['local'], 'the tests' => ['testing']];
    }

    /** @return array<string, array{string}> */
    public static function whereVisitorsAre(): array
    {
        return ['production, and preprod, which runs as it' => ['production'], 'an environment nobody thought of' => ['staging']];
    }
}
