<?php

declare(strict_types=1);

namespace Tests\Feature\Development;

use Illuminate\Support\Facades\Process;
use Tests\Concerns\UsesTemporaryDirectory;
use Tests\TestCase;

/**
 * PHP's development settings, in the `php_ini` block of the Caddyfile, reach the PHP that FrankenPHP
 * runs (LUMN-153).
 *
 * PHP ignores, without a word, a directive it does not know: a key mistyped in the block — a
 * `memory_limt` — would leave the server on its default while the Caddyfile says otherwise. So the
 * block, as written, is given to a FrankenPHP started for the test, on a free port, and every key is
 * asked back from the PHP it runs.
 *
 * Skipped where there is no `./frankenphp`: CI has none, since the binary serves development only.
 * Measured by hand on 2026-12-07, before this test, on a throwaway server: every setting applied.
 */
class DevServerPhpSettingsTest extends TestCase
{
    use UsesTemporaryDirectory;

    /** @return array{block: string, settings: array<string, string>} the `frankenphp` option, and its php_ini pairs */
    private function frankenphpOption(): array
    {
        $caddyfile = (string) file_get_contents(base_path('Caddyfile'));
        $this->assertSame(1, preg_match('/^\tfrankenphp \{\n.*?^\t\}\n/ms', $caddyfile, $option), 'No `frankenphp { … }` option in the Caddyfile.');
        $this->assertSame(1, preg_match('/^\t\tphp_ini \{\n(.*?)^\t\t\}\n/ms', $option[0], $block), 'No `php_ini { … }` block in it.');

        $settings = [];
        foreach (preg_split('/\n/', trim($block[1])) ?: [] as $line) {
            if (trim($line) !== '') {
                [$key, $value] = preg_split('/\s+/', trim($line), 2) ?: ['', ''];
                $settings[$key] = $value;
            }
        }

        return ['block' => $option[0], 'settings' => $settings];
    }

    /** @return array{0: array<string, string|false>, 1: list<string>} what PHP reads for each key, and the response headers */
    private function askTheServer(string $block, array $keys): array
    {
        $directory = $this->temporaryDirectory();
        $socket = stream_socket_server('tcp://127.0.0.1:0');
        $this->assertNotFalse($socket);
        $port = (int) substr((string) strrchr((string) stream_socket_get_name($socket, false), ':'), 1);
        fclose($socket);

        mkdir("{$directory}/root");
        file_put_contents("{$directory}/root/keys.json", json_encode($keys));
        file_put_contents("{$directory}/root/index.php", '<?php echo json_encode(array_combine($k = json_decode(file_get_contents(__DIR__."/keys.json"), true), array_map("ini_get", $k)));');
        file_put_contents("{$directory}/Caddyfile", "{\n\tadmin off\n\tauto_https off\n{$block}}\n\nhttp://127.0.0.1:{$port} {\n\troot * {$directory}/root\n\tphp_server\n}\n");

        // An empty scan directory, for this server alone: what the Caddyfile sets is all it reads.
        $server = Process::path($directory)
            ->env(['PHP_INI_SCAN_DIR' => ''])
            ->start([base_path('frankenphp'), 'run', '--config', "{$directory}/Caddyfile"]);
        try {
            $deadline = microtime(true) + 10;
            do {
                $body = @file_get_contents("http://127.0.0.1:{$port}/");
                usleep($body === false ? 50_000 : 0);
            } while ($body === false && microtime(true) < $deadline && $server->running());
            $this->assertNotFalse($body, "FrankenPHP did not answer on port {$port}: ".$server->errorOutput());

            /** @var array<string, string|false> $read */
            $read = json_decode($body, true, flags: JSON_THROW_ON_ERROR);

            return [$read, http_get_last_response_headers() ?? []];
        } finally {
            $server->signal(SIGTERM);
            $server->wait();
        }
    }

    public function test_every_setting_of_the_caddyfile_reaches_the_php_frankenphp_runs(): void
    {
        if (! is_executable(base_path('frankenphp'))) {
            $this->markTestSkipped('No ./frankenphp here: it serves development only, and CI has none.');
        }

        ['block' => $block, 'settings' => $settings] = $this->frankenphpOption();
        $documented = [
            'display_errors' => '1',
            'zend.assertions' => '1',
            'opcache.validate_timestamps' => '1',
            'opcache.revalidate_freq' => '0',
            'memory_limit' => '512M',
            'date.timezone' => 'Europe/Paris',
        ];

        [$read, $headers] = $this->askTheServer($block, array_keys($settings + $documented));

        // What docs/architecture.md promises the server runs with — the specification, which the
        // block's own values are held to: a value mistyped there is applied as written.
        $this->assertSame($documented, array_intersect_key($read, $documented));

        // What PHP reads from the same line in an ini file: On is "1", E_ALL a number.
        $expected = array_map(
            fn (string $value): string => (string) (parse_ini_string("value = {$value}")['value'] ?? ''),
            $settings,
        );
        $this->assertSame([], array_keys(array_filter($read, fn (string|false $value): bool => $value === false)), 'Directives PHP does not know.');
        $this->assertSame($expected, $read);
        $this->assertSame([], preg_grep('/^X-Powered-By:/i', $headers), 'expose_php Off, yet PHP announces itself.');
    }
}
