<?php

declare(strict_types=1);

namespace App\Services;

/**
 * What a voice is given to say, when the text as written would be said wrong (LUMN-254). Each rule was heard on a phone,
 * on 2026-12-31, and writes the text another right way: never a word misspelt for the ear, which braille would show as
 * a mistake. See docs/screen-readers.md.
 */
class SpokenTextService
{
    private const array RULES = [
        // French reads « CV » as a unit of power: « chevaux ». The full stop of a sentence is not doubled.
        '/\bCV\b\.?/u' => 'C.V.',
        // PHP is the code of the Philippine peso too: before a figure, « 8.6 pesos ».
        '/\bPHP\s(?=\d)/u' => 'PHP, ',
    ];

    /** The rules that hold for any text. */
    public function of(string $text): string
    {
        return preg_replace(array_keys(self::RULES), array_values(self::RULES), $text) ?? $text;
    }

    /**
     * A name written in capitals, which a voice spells: « CYLANDE » becomes « Cylande ». Short of five letters, or
     * without a vowel, it is an acronym and stays: SNCF, HTTPS. For a name only: OWASP in a list of skills is one too.
     */
    public function name(string $name): string
    {
        return $this->of(preg_replace_callback(
            '/\b(?![BCDFGHJKLMNPQRSTVWXZ]+\b)\p{Lu}{5,}\b/u',
            static fn (array $word): string => mb_convert_case($word[0], MB_CASE_TITLE),
            $name,
        ) ?? $name);
    }
}
