<?php

declare(strict_types=1);

namespace Tests\Unit\Services;

use App\Services\HomepageContentService;
use App\Services\TwoTexts;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class HomepageContentServiceTest extends TestCase
{
    private HomepageContentService $service;

    protected function setUp(): void
    {
        parent::setUp();

        $this->service = new HomepageContentService;
    }

    public function test_the_first_paragraph_becomes_the_lead(): void
    {
        $result = $this->service->prose("Premier.\n\nDeuxième.\n\nTroisième.");

        $this->assertSame('Premier.', $result['lead']);
        $this->assertSame(['Deuxième.', 'Troisième.'], $result['body']);
    }

    public function test_a_single_paragraph_leaves_no_body(): void
    {
        // The neutral fallback copy is one sentence: the About section must not
        // render an empty heading over nothing.
        $result = $this->service->prose('Une seule phrase.');

        $this->assertSame('Une seule phrase.', $result['lead']);
        $this->assertSame([], $result['body']);
    }

    public function test_null_and_blank_input_produce_nothing(): void
    {
        foreach ([null, '', '   ', "\n\n\n"] as $input) {
            $result = $this->service->prose($input);

            $this->assertSame('', $result['lead']);
            $this->assertSame([], $result['body']);
        }
    }

    public function test_windows_line_endings_split_the_same_way(): void
    {
        $result = $this->service->prose("Premier.\r\n\r\nDeuxième.");

        $this->assertSame('Premier.', $result['lead']);
        $this->assertSame(['Deuxième.'], $result['body']);
    }

    public function test_a_carriage_return_inside_a_paragraph_is_normalised_away(): void
    {
        // A browser textarea submits CRLF. Without normalisation the \r stays
        // inside the paragraph — invisible in HTML, but carried into every
        // translation and every diff of the seed file.
        $result = $this->service->prose("Ligne un.\r\nLigne deux.\r\n\r\nParagraphe deux.");

        $this->assertSame("Ligne un.\nLigne deux.", $result['lead']);
        $this->assertStringNotContainsString("\r", $result['lead']);
        $this->assertSame(['Paragraphe deux.'], $result['body']);
    }

    public function test_lone_carriage_returns_still_separate_paragraphs(): void
    {
        // Classic-Mac line endings. Rare to the point of extinction, but this
        // is the only input for which the normalisation changes the split
        // rather than merely tidying it — without it, this is one paragraph.
        $result = $this->service->prose("Premier.\r\rDeuxième.");

        $this->assertSame('Premier.', $result['lead']);
        $this->assertSame(['Deuxième.'], $result['body']);
    }

    public function test_extra_blank_lines_do_not_create_empty_paragraphs(): void
    {
        // A stray third newline is a typo, not a new paragraph. Without this,
        // the About section would render an empty <p>.
        $result = $this->service->prose("Premier.\n\n\n\nDeuxième.\n \nTroisième.");

        $this->assertSame('Premier.', $result['lead']);
        $this->assertSame(['Deuxième.', 'Troisième.'], $result['body']);
    }

    /** @return array<string, array{string, string}> as it is written, as it is said */
    public static function subtitles(): array
    {
        return [
            'two strokes on their own' => ['Tech Lead // Interfaces', 'Tech Lead, Interfaces'],
            'several times' => ['A // B // C', 'A, B, C'],
            'none' => ['Tech Lead', 'Tech Lead'],
            'a non-breaking space around them' => ["Tech Lead\u{00A0}//\u{00A0}Interfaces", 'Tech Lead, Interfaces'],
            'an address keeps its own' => ['Voir https://example.test // Paris', 'Voir https://example.test, Paris'],
            'glued to a word' => ['Tech//Lead', 'Tech//Lead'],
            'one stroke' => ['PHPUnit / Vitest', 'PHPUnit / Vitest'],
            'three strokes' => ['A /// B', 'A /// B'],
            'at the start and at the end' => ['// Tech Lead //', 'Tech Lead'],
            'twice in a row' => ['A // // B', 'A, B'],
            'nothing but them' => ['//', ''],
            'empty' => ['', ''],
            'a part that PHP takes for false' => ['0 // 1', '0, 1'],
            'a text that is not UTF-8 is left whole' => ["\xC3 // B", "\xC3 // B"],
            'over two lines, and too many spaces' => ["  A \n //   B ", 'A, B'],
        ];
    }

    #[DataProvider('subtitles')]
    public function test_the_subtitle_is_drawn_as_written_and_said_with_its_pauses(string $subtitle, string $said): void
    {
        $this->assertEquals(new TwoTexts(drawn: $subtitle, said: $said), $this->service->subtitle($subtitle));
    }

    /**
     * The invariant the method's simplification rests on.
     *
     * Because the separator swallows a whole run of blank lines, no segment can
     * ever come back empty — so prose() filters nothing and guards nothing.
     * Narrow the pattern and this fails, which is the point: the comment in the
     * service promises this test fails on exactly that change.
     *
     * Stated as an invariant over many shapes rather than one example, so it
     * keeps holding for blank-line arrangements nobody thought to enumerate.
     */
    public function test_no_output_paragraph_is_ever_empty(): void
    {
        $shapes = [
            "A\n\nB",
            "A\n\n\nB",
            "A\n\n\n\n\n\nB",
            "A\n\n   \n\nB",
            "A\n\n \t \n\nB",
            "A\r\n\r\nB",
            "A\r\rB",
            "  \n\n  A  \n\n\n  B  \n\n  ",
            "A\n\nB\n\n\n\nC\n\nD",
        ];

        foreach ($shapes as $shape) {
            $result = $this->service->prose($shape);

            $readable = str_replace(["\n", "\r", "\t"], ['\n', '\r', '\t'], $shape);

            $this->assertNotSame('', $result['lead'], "Empty lead for: {$readable}");

            foreach ($result['body'] as $index => $paragraph) {
                $this->assertNotSame('', $paragraph, "Empty body paragraph {$index} for: {$readable}");
            }
        }
    }

    public function test_single_newlines_stay_inside_a_paragraph(): void
    {
        $result = $this->service->prose("Une ligne.\nLa suite.\n\nAutre paragraphe.");

        $this->assertSame("Une ligne.\nLa suite.", $result['lead']);
        $this->assertSame(['Autre paragraphe.'], $result['body']);
    }

    public function test_surrounding_whitespace_is_trimmed(): void
    {
        $result = $this->service->prose("  \n  Premier.  \n\n  Deuxième.  \n  ");

        $this->assertSame('Premier.', $result['lead']);
        $this->assertSame(['Deuxième.'], $result['body']);
    }

    public function test_the_skills_are_read_category_by_category(): void
    {
        $this->assertSame(
            [
                ['icon' => '◈', 'name' => 'Backend', 'techs' => ['PHP', 'Laravel']],
                ['icon' => '⬡', 'name' => 'Frontend', 'techs' => []],
            ],
            $this->service->skills('[{"icon":"◈","name":"Backend","techs":["PHP","Laravel"]},{"name":"Frontend"}]'),
        );
    }

    /** @return array<string, array{string|null}> */
    public static function columnsWithoutSkills(): array
    {
        return [
            'nothing stored' => [null],
            'empty' => [''],
            'no category' => ['[]'],
            'not JSON' => ['[{"name":'],
            'a JSON null' => ['null'],
            'a text' => ['"PHP"'],
            'a number' => ['3'],
        ];
    }

    #[DataProvider('columnsWithoutSkills')]
    public function test_a_column_that_holds_no_list_gives_no_skill(?string $stored): void
    {
        $this->assertSame([], $this->service->skills($stored));
    }

    public function test_what_the_form_would_refuse_never_breaks_the_homepage(): void
    {
        // The column accepts any text: an import or a hand-made correction passes by no validation.
        $this->assertSame(
            [['icon' => '⬡', 'name' => '', 'techs' => []], ['icon' => '⬡', 'name' => 'Tools', 'techs' => ['Git']]],
            $this->service->skills('["PHP",null,{"icon":3,"name":["x"],"techs":"PHP"},{"name":"Tools","techs":["Git",7,null,["x"]]}]'),
        );
    }
}
