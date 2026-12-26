<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Http\Request;

/**
 * What an error page says, and in which language (LUMN-105).
 *
 * An error can come before any middleware has run, SetLocale included: nothing here reads the application's
 * locale, the session or the database.
 */
final readonly class ErrorPageService
{
    /**
     * The titles, in English in every language: the terms of the trade, as a terminal shows them (Laurent, 2026-12-26).
     * The text under each says the same in the visitor's language. An error without its own shares its family's.
     */
    private const array TITLES = [
        403 => 'Access denied',
        404 => 'Not found',
        419 => 'Session expired',
        429 => 'Too many requests',
        500 => 'System failure',
        503 => 'System offline',
        '4xx' => 'Request rejected',
        '5xx' => 'Server unreachable',
    ];

    /** @param list<string> $supportedLocales */
    public function __construct(
        private LocaleResolver $resolver,
        private array $supportedLocales,
    ) {}

    /** The language the address names; the browser's when it names none. */
    public function locale(Request $request): string
    {
        $prefix = $request->segment(1);

        return in_array($prefix, $this->supportedLocales, true) ? $prefix : $this->resolver->resolve($request);
    }

    public function title(int $status): string
    {
        return self::TITLES[$this->key($status)];
    }

    /** The key of the error's text, under `errors.`: its own, or its family's. */
    public function key(int $status): string
    {
        return match (true) {
            array_key_exists($status, self::TITLES) => (string) $status,
            $status < 500 => '4xx',
            default => '5xx',
        };
    }
}
