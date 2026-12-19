<?php

declare(strict_types=1);

namespace Tests\Feature\Privacy;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Thirty days, decided on 2026-11-15 (LUMN-123) — the legal page announces whatever this says. */
class LogRetentionTest extends TestCase
{
    private const string VARIABLE = 'LOG_DAILY_DAYS';

    protected function tearDown(): void
    {
        putenv(self::VARIABLE);
        unset($_ENV[self::VARIABLE], $_SERVER[self::VARIABLE]);
        parent::tearDown();
    }

    private function days(?string $value): mixed
    {
        putenv($value === null ? self::VARIABLE : self::VARIABLE.'='.$value);
        unset($_ENV[self::VARIABLE], $_SERVER[self::VARIABLE]);
        if ($value !== null) {
            $_ENV[self::VARIABLE] = $_SERVER[self::VARIABLE] = $value;
        }

        return (require base_path('config/logging.php'))['channels']['daily']['days'];
    }

    public function test_a_server_that_says_nothing_keeps_thirty_days(): void
    {
        $this->assertSame(30, $this->days(null));
    }

    public function test_a_server_may_say_otherwise(): void
    {
        $this->assertSame(1, $this->days('1'));
        $this->assertSame(90, $this->days('90'));
    }

    /** @return array<string, array{string}> */
    public static function valuesThatAreNoDuration(): array
    {
        return [
            'zero, which Monolog reads as forever' => ['0'],
            'negative' => ['-5'],
            'empty' => [''],
            'a word' => ['thirty'],
            'a fraction' => ['1.5'],
        ];
    }

    #[DataProvider('valuesThatAreNoDuration')]
    public function test_a_value_that_is_no_duration_is_not_obeyed(string $value): void
    {
        $this->assertSame(30, $this->days($value));
    }
}
