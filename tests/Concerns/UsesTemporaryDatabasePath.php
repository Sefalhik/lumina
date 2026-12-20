<?php

declare(strict_types=1);

namespace Tests\Concerns;

/**
 * Points database_path() at a directory of the test's own, so that a test writing a seed file never
 * touches the one a deployment reads.
 *
 * Laravel calls this by its name, once RefreshDatabase has run the real migrations.
 */
trait UsesTemporaryDatabasePath
{
    use UsesTemporaryDirectory;

    protected function setUpUsesTemporaryDatabasePath(): void
    {
        mkdir($this->temporaryDirectory().'/data');
        $this->app->useDatabasePath($this->temporaryDirectory());
    }
}
