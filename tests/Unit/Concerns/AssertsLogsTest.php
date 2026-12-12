<?php

declare(strict_types=1);

namespace Tests\Unit\Concerns;

use Illuminate\Support\Facades\Log;
use Mockery\Exception\InvalidCountException;
use Tests\Concerns\AssertsLogs;
use Tests\TestCase;

/**
 * AssertsLogs is what a dozen test files rely on to say a log call happened as the conventions want
 * it. A helper that accepts too much makes each of those tests pass for the wrong reason: on
 * 2026-12-12 (LUMN-160) the line comparing the expected context could be weakened from `&&` to `||`
 * — any value accepted once the key existed — and the whole suite stayed green.
 */
class AssertsLogsTest extends TestCase
{
    use AssertsLogs;

    private const array CONVENTION = ['service' => 'TestService', 'method' => 'run', 'step' => 'done'];

    protected function setUp(): void
    {
        parent::setUp();

        $this->spyOnLogs();
    }

    public function test_a_call_with_the_expected_context_is_found(): void
    {
        Log::info('Translation done', [...self::CONVENTION, 'locale' => 'de']);

        $this->assertLogged('info', 'Translation done', ['locale' => 'de']);
    }

    public function test_a_context_holding_another_value_is_not_the_one_expected(): void
    {
        Log::info('Translation done', [...self::CONVENTION, 'locale' => 'it']);

        $this->expectException(InvalidCountException::class);
        $this->assertLogged('info', 'Translation done', ['locale' => 'de']);
    }

    public function test_a_value_equal_but_of_another_type_is_not_the_one_expected(): void
    {
        Log::info('Translation done', [...self::CONVENTION, 'count' => '3']);

        $this->expectException(InvalidCountException::class);
        $this->assertLogged('info', 'Translation done', ['count' => 3]);
    }

    public function test_a_context_without_the_expected_key_is_not_the_one_expected(): void
    {
        Log::info('Translation done', self::CONVENTION);

        $this->expectException(InvalidCountException::class);
        $this->assertLogged('info', 'Translation done', ['locale' => 'de']);
    }

    public function test_a_context_without_the_conventional_keys_is_refused_whatever_else_it_holds(): void
    {
        Log::info('Translation done', ['service' => 'TestService', 'method' => 'run', 'locale' => 'de']);

        $this->expectException(InvalidCountException::class);
        $this->assertLogged('info', 'Translation done', ['locale' => 'de']);
    }
}
