<?php

declare(strict_types=1);

namespace Tests\Unit\Lang;

use App\Services\Translation\LangFiles;
use Tests\TestCase;

/**
 * Laravel answers the French, in silence, for a key a language lacks: the page looks translated and is not.
 * On the legal page, that is a visitor who reads their rights in a language they may not know (LUMN-123).
 */
class TranslationCompletenessTest extends TestCase
{
    public function test_every_language_has_every_key_of_the_french_source(): void
    {
        $files = new LangFiles;
        $sources = glob(lang_path('fr/*.php')) ?: [];
        $owed = [];

        foreach ((array) config('i18n.supported_locales') as $locale) {
            foreach ($sources as $source) {
                $french = $files->read($source, LangFiles::PHP);
                $target = lang_path($locale.'/'.basename($source));
                $translated = is_file($target) ? $files->read($target, LangFiles::PHP) : [];

                foreach (array_keys($french) as $key) {
                    if (trim($translated[$key] ?? '') === '') {
                        $owed[] = $locale.'/'.basename($source).' '.$key;
                    }
                }
            }
        }

        $this->assertNotEmpty($sources);
        $this->assertSame([], $owed, 'These are missing: run php artisan i18n:translate.');
    }
}
