<?php

declare(strict_types=1);

namespace Tests\Feature\Documentation;

use Tests\TestCase;

/**
 * The legal page shows the day its text last changed, and nothing but memory ties the two (LUMN-123).
 * Changed the French text? Set `updated_on` in config/legal.php, and both constants here.
 */
class LegalTextDateTest extends TestCase
{
    private const string UPDATED_ON = '2026-12-19';

    private const string FINGERPRINT = '9d9da5d74011c85750922735e1653131';

    public function test_the_text_and_its_date_change_together(): void
    {
        // The values, not the file: a comment or a moved line changes nothing for the reader.
        $fingerprint = hash('xxh128', json_encode(require lang_path('fr/legal.php'), JSON_THROW_ON_ERROR));

        $this->assertSame(
            [self::UPDATED_ON, self::FINGERPRINT],
            [config('legal.updated_on'), $fingerprint],
            'The French legal text changed: set its new date in config/legal.php, then both constants of this test.',
        );
    }
}
