<?php

declare(strict_types=1);

namespace Tests\Unit\Services;

use App\Models\SiteIdentity;
use App\Services\LegalNoticeService;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class LegalNoticeServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'logging.channels.daily.days' => 30,
            'legal.server_log_days' => 30,
            'legal.backup_days' => 30,
            'session.cookie' => 'a-session',
            'session.lifetime' => 120,
        ]);
    }

    /** @return array<string, mixed> */
    private function notice(?SiteIdentity $identity = null): array
    {
        return app(LegalNoticeService::class)->notice($identity);
    }

    public function test_the_publisher_is_the_site_identity(): void
    {
        $identity = new SiteIdentity(['full_name' => '  Ada Lovelace ', 'contact_email' => 'ada@example.test']);

        $this->assertSame(['name' => 'Ada Lovelace', 'email' => 'ada@example.test'], $this->notice($identity)['publisher']);
    }

    public function test_what_nobody_filled_is_absent_and_the_rest_is_kept(): void
    {
        $this->assertSame([], $this->notice()['publisher']);
        $this->assertSame([], $this->notice(new SiteIdentity(['full_name' => ' ', 'contact_email' => '']))['publisher']);
        $this->assertSame(['name' => 'Ada'], $this->notice(new SiteIdentity(['full_name' => 'Ada']))['publisher']);
        $this->assertSame(['email' => 'ada@example.test'], $this->notice(new SiteIdentity(['contact_email' => 'ada@example.test']))['publisher']);
    }

    /** @return array<string, array{int, int, int, int}> server logs, application logs, backups, total */
    public static function durations(): array
    {
        return [
            'both logs kept as long' => [30, 30, 30, 60],
            'the application keeps its own longer' => [30, 45, 30, 75],
            'the server keeps its own longer' => [40, 10, 30, 70],
            'no backup' => [30, 30, 0, 30],
        ];
    }

    #[DataProvider('durations')]
    public function test_the_last_copy_of_a_log_goes_with_the_last_backup_of_the_longest(int $server, int $application, int $backups, int $total): void
    {
        config(['legal.server_log_days' => $server, 'logging.channels.daily.days' => $application, 'legal.backup_days' => $backups]);

        $notice = $this->notice();

        $this->assertSame(
            ['server_logs' => ['days' => $server], 'security_logs' => ['days' => $application], 'session' => ['minutes' => 120], 'messages' => []],
            $notice['records'],
        );
        $this->assertSame(['days' => $backups, 'total' => $total], $notice['backups']);
    }

    public function test_the_host_is_the_configured_one_with_links_a_browser_can_follow(): void
    {
        config(['legal.host' => ['name' => 'A host', 'address' => 'Here', 'registration' => 'RCS 1', 'phone' => '+33 1 02 03', 'url' => 'https://host.example/fr/']]);

        $this->assertSame([
            'name' => 'A host', 'address' => 'Here', 'registration' => 'RCS 1',
            'phone' => '+33 1 02 03', 'phone_link' => 'tel:+3310203',
            'url' => 'https://host.example/fr/', 'site' => 'host.example',
        ], $this->notice()['host']);
    }

    public function test_the_cookies_come_first_under_the_names_the_configuration_gives_them(): void
    {
        $items = $this->notice()['browser'];

        $this->assertSame(['a-session', 'XSRF-TOKEN', 'theme', 'motion', 'locale', 'boot_sequence_played'], array_column($items, 'name'));
        $this->assertSame(['cookie', 'cookie', 'local', 'local', 'local', 'tab'], array_column($items, 'kind'));
        $this->assertSame(['session', 'csrf', 'theme', 'motion', 'locale', 'boot'], array_column($items, 'purpose'));
    }

    /** @return array<string, array{string, string}> */
    public static function dates(): array
    {
        return [
            'French' => ['fr', '3 février 2027'],
            'English' => ['en', '3 February 2027'],
            'German' => ['de', '3. Februar 2027'],
            'Greek, another alphabet' => ['el', '3 Φεβρουαρίου 2027'],
        ];
    }

    #[DataProvider('dates')]
    public function test_the_date_of_the_text_is_written_in_the_language_of_the_page(string $locale, string $written): void
    {
        config(['legal.updated_on' => '2027-02-03']);
        app()->setLocale($locale);

        $this->assertSame($written, $this->notice()['updated']);
    }

    public function test_every_supported_language_writes_its_own_month(): void
    {
        config(['legal.updated_on' => '2027-02-03']);

        foreach ((array) config('i18n.supported_locales') as $locale) {
            app()->setLocale($locale);
            $written = $this->notice()['updated'];

            $this->assertStringContainsString('2027', $written, $locale);
            if ($locale !== 'en') {
                // Carbon falls back on English, in silence, for a language it does not know.
                $this->assertNotSame('February 3, 2027', $written, $locale);
            }
        }
    }
}
