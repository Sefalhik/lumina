<?php

declare(strict_types=1);

use Rector\Config\RectorConfig;
use RectorLaravel\Rector\Class_\AddMockConsoleOutputFalseToConsoleTestsRector;

// Rector (LUMN-160) rewrites what a new version of PHP or Laravel replaces or deprecates, from rules
// published for each version. It is a permanent check, not a tool run once per upgrade: the audit
// and CI run it with --dry-run, and code that has fallen behind the level fails them.
//
// No version is written here. withPhpSets() reads the "php" floor of composer.json, which
// php-version.test.js holds to .php-version; withComposerBased() reads the installed Laravel. Moving
// PHP or Laravel moves Rector with it — and every change Rector then makes is due to that move.
return RectorConfig::configure()
    ->withPaths([
        __DIR__.'/app',
        __DIR__.'/config',
        __DIR__.'/database',
        __DIR__.'/routes',
        __DIR__.'/tests',
    ])
    ->withPhpSets()
    ->withComposerBased(laravel: true)
    ->withSkip([
        // It sets $mockConsoleOutput = false in every console test, after which artisan() returns an
        // int instead of the PendingCommand that carries expectsOutputToContain(): it assumes tests
        // that do not read the output. Ours read it everywhere — applied on 2026-12-12, it broke 65.
        AddMockConsoleOutputFalseToConsoleTestsRector::class,
    ]);
