<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\SiteIdentity;
use Carbon\CarbonImmutable;

/**
 * The facts the legal page states (LUMN-123). The sentences are in lang/fr/legal.php; what could make them
 * false — a name, a duration, a cookie — is read where the site itself reads it. See docs/privacy.md.
 */
class LegalNoticeService
{
    /**
     * What the scripts store in the browser, beside the cookies: the key, where it lives, and the sentence
     * that says what for. PersonalDataRegistryTest compares it with what the scripts really store.
     *
     * @var array<string, array{kind: string, purpose: string}>
     */
    public const array STORED = [
        'theme' => ['kind' => 'local', 'purpose' => 'theme'],
        'motion' => ['kind' => 'local', 'purpose' => 'motion'],
        'locale' => ['kind' => 'local', 'purpose' => 'locale'],
        'boot_sequence_played' => ['kind' => 'tab', 'purpose' => 'boot'],
    ];

    /**
     * The order of the page, and of its contents: the two parts, and the sections of each.
     *
     * @var array<string, list<string>>
     */
    private const array CONTENTS = [
        'notice' => ['publisher', 'host'],
        'privacy' => ['records', 'backups', 'access', 'basis', 'browser', 'rights'],
    ];

    public function __construct(private readonly SiteIdentityService $identities) {}

    /**
     * The durations are the parameters of the sentences that announce them, under the names these use.
     *
     * @return array{
     *     updated: string,
     *     contents: array<string, list<string>>,
     *     publisher: array{name?: string, email?: string},
     *     host: array{name: string, address: string, registration: string, phone: string, phone_link: string, url: string, site: string},
     *     records: array{server_logs: array{days: int}, security_logs: array{days: int}, session: array{minutes: int}, messages: array{}},
     *     backups: array{days: int, total: int},
     *     browser: list<array{name: string, kind: string, purpose: string}>,
     *     complaint_url: string,
     * }
     */
    public function notice(?SiteIdentity $identity): array
    {
        $server = config()->integer('legal.server_log_days');
        $application = config()->integer('logging.channels.daily.days');
        $backups = config()->integer('legal.backup_days');

        return [
            'updated' => $this->updated(),
            'contents' => self::CONTENTS,
            'publisher' => array_filter([
                'name' => $this->identities->displayName($identity),
                'email' => $this->identities->contactEmail($identity),
            ], is_string(...)),
            'host' => $this->host(),
            'records' => [
                'server_logs' => ['days' => $server],
                'security_logs' => ['days' => $application],
                'session' => ['minutes' => config()->integer('session.lifetime')],
                'messages' => [],
            ],
            // A backup made on the last day of a log keeps it for as long as backups are kept: the last copy
            // goes after the two durations added, never after the longer one.
            'backups' => ['days' => $backups, 'total' => max($server, $application) + $backups],
            'browser' => $this->browser(),
            'complaint_url' => config()->string('legal.complaint_url'),
        ];
    }

    /** The site's English is British (docs/i18n/translation.md); to Carbon, `en` alone is American. */
    private function updated(): string
    {
        $locale = app()->getLocale();

        return CarbonImmutable::parse(config()->string('legal.updated_on'))
            ->settings(['locale' => $locale === 'en' ? 'en_GB' : $locale])
            ->isoFormat('LL');
    }

    /** @return array{name: string, address: string, registration: string, phone: string, phone_link: string, url: string, site: string} */
    private function host(): array
    {
        $phone = config()->string('legal.host.phone');
        $url = config()->string('legal.host.url');

        return [
            'name' => config()->string('legal.host.name'),
            'address' => config()->string('legal.host.address'),
            'registration' => config()->string('legal.host.registration'),
            'phone' => $phone,
            'phone_link' => 'tel:'.str_replace(' ', '', $phone),
            'url' => $url,
            'site' => (string) parse_url($url, PHP_URL_HOST),
        ];
    }

    /** @return list<array{name: string, kind: string, purpose: string}> */
    private function browser(): array
    {
        $items = [
            ['name' => config()->string('session.cookie'), 'kind' => 'cookie', 'purpose' => 'session'],
            // Laravel's own name, written in its middleware and nowhere in the configuration.
            ['name' => 'XSRF-TOKEN', 'kind' => 'cookie', 'purpose' => 'csrf'],
        ];

        foreach (self::STORED as $name => $item) {
            $items[] = ['name' => $name, ...$item];
        }

        return $items;
    }
}
