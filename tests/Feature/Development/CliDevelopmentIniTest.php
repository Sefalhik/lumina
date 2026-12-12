<?php

declare(strict_types=1);

namespace Tests\Feature\Development;

use Tests\TestCase;

/**
 * The settings of PHP's command line that the project needs, in the file the README installs
 * (LUMN-153).
 *
 * A distribution's php.ini is a production one. Each requirement below was measured on 2026-12-07
 * against Fedora's defaults: without it, the tooling fails, or quietly checks less. The file only
 * reaches a machine when it is installed, so a setting taken out of it would go unnoticed on every
 * machine already set up — and fail the next newcomer.
 */
class CliDevelopmentIniTest extends TestCase
{
    private const string FILE = 'config/php/cli-development.ini';

    /** @return array<string, string> */
    private function settings(): array
    {
        // Raw: read as written, `off` stays `off` rather than becoming an empty string.
        $settings = parse_ini_file(base_path(self::FILE), false, INI_SCANNER_RAW);
        $this->assertIsArray($settings, self::FILE.' cannot be read as an ini file.');

        /** @var array<string, string> $settings */
        return $settings;
    }

    public function test_pcov_is_enabled_or_the_tests_do_not_run(): void
    {
        // Off, PHPUnit found Xdebug, not in coverage mode, and stopped: `composer test` and the
        // pre-commit hook ran no test at all.
        $this->assertSame('1', $this->settings()['pcov.enabled'] ?? null);
    }

    public function test_memory_is_enough_for_phpstan(): void
    {
        // 128M, Fedora's default, stopped PHPStan.
        $this->assertGreaterThanOrEqual(ini_parse_quantity('512M'), ini_parse_quantity($this->settings()['memory_limit'] ?? '0'));
    }

    public function test_assertions_are_compiled_and_run(): void
    {
        // -1 compiles every assert() away, and the coverage of its line with it.
        $this->assertSame('1', $this->settings()['zend.assertions'] ?? null);
    }

    public function test_xdebug_stays_off_unless_a_run_asks_for_it(): void
    {
        // `develop`, the mode the package installs, makes the suite 68% slower
        // (docs/testing/doctrine.md, "Branches — Xdebug, on demand").
        $this->assertSame('off', $this->settings()['xdebug.mode'] ?? null);
    }

    public function test_the_readme_installs_this_file(): void
    {
        $this->assertStringContainsString(
            'sudo install -D -m 644 '.self::FILE.' ',
            (string) file_get_contents(base_path('README.md')),
        );
    }
}
