<?php

declare(strict_types=1);

namespace Tests\Unit\Services;

use App\Services\SpokenTextService;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class SpokenTextServiceTest extends TestCase
{
    /** @return array<string, array{string, string}> as it is written, as it is said */
    public static function texts(): array
    {
        return [
            'nothing to change' => ['Mon parcours', 'Mon parcours'],
            'empty' => ['', ''],
            'CV alone' => ['CV', 'C.V.'],
            'CV in a sentence, twice' => ['Mon CV, un CV', 'Mon C.V., un C.V.'],
            'CV at the end of a sentence' => ['Voici mon CV.', 'Voici mon C.V.'],
            'CV already written with its points' => ['Mon C.V.', 'Mon C.V.'],
            'the letters inside another word' => ['CVS, MCV, CV2', 'CVS, MCV, CV2'],
            'in small letters' => ['cv', 'cv'],
            'PHP before a figure' => ['PHP 8.6', 'PHP, 8.6'],
            'PHP and a space that does not break' => ["PHP\u{00A0}8.6", 'PHP, 8.6'],
            'PHP before a figure, in a list' => ['Développement : PHP 5, jQuery', 'Développement : PHP, 5, jQuery'],
            'PHP before a word' => ['PHP / Laravel', 'PHP / Laravel'],
            'PHP at the end' => ['PHP ', 'PHP '],
            'a name that ends in PHP' => ['FrankenPHP 1', 'FrankenPHP 1'],
            'acronyms, as they are' => ['OWASP, SOLID, SNCF', 'OWASP, SOLID, SNCF'],
            'a text that is not UTF-8 is left whole' => ["\xC3 CV", "\xC3 CV"],
        ];
    }

    #[DataProvider('texts')]
    public function test_a_text_is_said_another_right_way(string $written, string $said): void
    {
        $this->assertSame($said, new SpokenTextService()->of($written));
    }

    /** @return array<string, array{string, string}> */
    public static function names(): array
    {
        return [
            'a word in capitals' => ['CYLANDE', 'Cylande'],
            'several' => ['ALTER SOLUTIONS ENGINEERING', 'Alter Solutions Engineering'],
            'with accents' => ['ÉNERGIE', 'Énergie'],
            'in Greek' => ['ΑΘΗΝΑ', 'Αθηνα'],
            'five letters' => ['ALTER', 'Alter'],
            'four letters are an acronym' => ['SNCF, ACME', 'SNCF, ACME'],
            'no vowel, an acronym' => ['HTTPS', 'HTTPS'],
            'a name written as a name' => ['Elosi', 'Elosi'],
            'capitals inside a name' => ['SocialWok', 'SocialWok'],
            'a legal form beside it' => ['ALWAYSDATA, SARL', 'Alwaysdata, SARL'],
            'the rules of any text as well' => ['CV PARIS', 'C.V. Paris'],
            'empty' => ['', ''],
            'a name that is not UTF-8 is left whole' => ["\xC3 PARIS", "\xC3 PARIS"],
        ];
    }

    #[DataProvider('names')]
    public function test_a_name_in_capitals_is_said_as_a_word(string $written, string $said): void
    {
        $this->assertSame($said, new SpokenTextService()->name($written));
    }

    /**
     * The rules are PHP's: SaidText.vue says what it is given. So no text of an island may need one, in any language.
     * The day one does, its rule is applied before the text reaches the island, and not written a second time.
     */
    public function test_no_text_of_the_islands_needs_a_rule(): void
    {
        $spoken = new SpokenTextService;
        $files = glob(dirname(__DIR__, 3).'/resources/js/i18n/*.json') ?: [];
        $needing = [];

        foreach ($files as $file) {
            $texts = json_decode((string) file_get_contents($file), true, flags: JSON_THROW_ON_ERROR);
            array_walk_recursive($texts, static function (string $text) use ($spoken, $file, &$needing): void {
                if ($spoken->of($text) !== $text) {
                    $needing[] = basename($file).": {$text}";
                }
            });
        }

        $this->assertCount(24, $files);
        $this->assertSame([], $needing);
    }
}
