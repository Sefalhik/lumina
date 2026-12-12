<?php

declare(strict_types=1);

namespace Tests\Feature\Development;

use Dotenv\Dotenv;
use Illuminate\Support\Facades\Process;
use Tests\TestCase;

/**
 * A PHP process the application starts runs with the PHP of the command line, its extensions loaded
 * (LUMN-153).
 *
 * Dotenv copies `.env` into the environment of the process, and every child inherits it. A
 * `PHP_INI_SCAN_DIR` there replaces the directory PHP reads its extensions from. On 2026-12-06 it
 * pointed at FrankenPHP's settings, and a child PHP — a worker of PHPStan, a nested PHPUnit —
 * started with 21 modules out of 56, phar not among them: `Class "Phar" not found`. It was worked
 * around by exporting, before each command, a path that exists on Ubuntu alone.
 *
 * Two environments are tried: the one this test runs in, the developer's `.env` loaded; and the one
 * a fresh clone gets, `.env.example` as Dotenv reads it.
 */
class ChildPhpProcessTest extends TestCase
{
    /** Two extensions the command line loads from its scan directory, and the project cannot do without. */
    private const string PROBE = 'echo json_encode(["phar" => extension_loaded("phar"), "pdo_pgsql" => extension_loaded("pdo_pgsql")]);';

    private const array LOADED = ['phar' => true, 'pdo_pgsql' => true];

    /**
     * @param  array<string, string>  $environment  added to the one the child inherits
     * @return array<string, bool>
     */
    private function extensionsOfAChild(array $environment = []): array
    {
        $result = Process::path(base_path())->env($environment)->run([PHP_BINARY, '-r', self::PROBE]);
        $this->assertTrue($result->successful(), $result->errorOutput());

        /** @var array<string, bool> $loaded */
        $loaded = json_decode($result->output(), true, flags: JSON_THROW_ON_ERROR);

        return $loaded;
    }

    public function test_a_php_the_application_starts_loads_the_extensions_of_the_command_line(): void
    {
        $this->assertSame(self::LOADED, $this->extensionsOfAChild());
    }

    /**
     * The workaround exported a scan directory before each command. It held only where that
     * directory exists — on Ubuntu, which CI runs — so putting it back fails nothing there: this
     * test is what does.
     */
    public function test_no_tool_of_the_project_sets_a_scan_directory(): void
    {
        $tools = ['composer.json', 'package.json', 'scripts/check.sh', '.env.example', 'phpunit.xml',
            ...array_map(fn (string $path): string => 'workflows/'.basename($path), glob(base_path('.github/workflows/*.yml')) ?: [])];
        // Proof the workflows were found, without which an empty list would pass.
        $this->assertContains('workflows/ci.yml', $tools);

        $setting = array_values(array_filter($tools, fn (string $tool): bool => str_contains(
            (string) file_get_contents(base_path(str_starts_with($tool, 'workflows/') ? '.github/'.$tool : $tool)),
            'PHP_INI_SCAN_DIR',
        )));

        $this->assertSame([], $setting, 'These tools set PHP_INI_SCAN_DIR again: docs/quality/audit-and-analysis.md#no-php_ini_scan_dir.');
    }

    public function test_so_does_one_started_with_what_a_fresh_clone_gets_from_env_example(): void
    {
        $example = Dotenv::parse((string) file_get_contents(base_path('.env.example')));
        // Proof the file was read, without which an empty environment would pass for a clean one.
        $this->assertArrayHasKey('APP_KEY', $example);

        $this->assertSame(self::LOADED, $this->extensionsOfAChild(array_filter($example, fn (?string $value): bool => $value !== null)));
    }
}
