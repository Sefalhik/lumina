<?php

declare(strict_types=1);

namespace Tests\Unit\Services;

use App\Services\ErrorPageService;
use App\Services\LocaleResolver;
use Illuminate\Http\Request;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ErrorPageServiceTest extends TestCase
{
    private const array LOCALES = ['fr', 'en', 'de'];

    #[DataProvider('addresses')]
    public function test_the_address_names_the_language_and_the_browser_speaks_when_it_does_not(string $path, string $expected): void
    {
        $request = Request::create($path, server: ['HTTP_ACCEPT_LANGUAGE' => 'en']);

        $this->assertSame($expected, $this->service()->locale($request));
    }

    /** @return array<string, array{string, string}> */
    public static function addresses(): array
    {
        return [
            'a page under a language' => ['/de/no-such-page', 'de'],
            'a language alone' => ['/de', 'de'],
            'no language' => ['/no-such-page', 'en'],
            'the root' => ['/', 'en'],
            'a language the site does not speak' => ['/ja/cv', 'en'],
            'a word that starts like a language' => ['/demo/page', 'en'],
            'a language that is not first' => ['/files/de', 'en'],
        ];
    }

    #[DataProvider('statuses')]
    public function test_each_status_has_its_title_and_its_text_or_its_family_s(int $status, string $key, string $title): void
    {
        $this->assertSame($key, $this->service()->key($status));
        $this->assertSame($title, $this->service()->title($status));
    }

    /** @return array<string, array{int, string, string}> */
    public static function statuses(): array
    {
        return [
            'forbidden' => [403, '403', 'Access denied'],
            'not found' => [404, '404', 'Not found'],
            'expired session' => [419, '419', 'Session expired'],
            'too many attempts' => [429, '429', 'Too many requests'],
            'server error' => [500, '500', 'System failure'],
            'maintenance' => [503, '503', 'System offline'],
            'the first of the visitor\'s side' => [400, '4xx', 'Request rejected'],
            'the last of the visitor\'s side' => [499, '4xx', 'Request rejected'],
            'the first of the server\'s without its own' => [501, '5xx', 'Server unreachable'],
        ];
    }

    private function service(): ErrorPageService
    {
        return new ErrorPageService(new LocaleResolver(self::LOCALES, 'fr'), self::LOCALES);
    }
}
