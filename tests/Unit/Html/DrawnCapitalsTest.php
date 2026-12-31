<?php

declare(strict_types=1);

namespace Tests\Unit\Html;

use Dom\HTMLDocument;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tests\Support\Html\DrawnCapitals;

class DrawnCapitalsTest extends TestCase
{
    /** @return array<string, array{string, list<string>}> */
    public static function pages(): array
    {
        return [
            'an empty page' => ['', []],
            'no capitals' => ['<p>Accueil</p>', []],
            'on the element' => ['<p class="a uppercase b">Accueil</p>', ['Accueil']],
            'on one above it' => ['<ul class="uppercase"><li><a>Accueil</a></li></ul>', ['Accueil']],
            'on the body itself' => ['<body class="uppercase"><p>Accueil</p>', ['Accueil']],
            'several, in order, their spaces collapsed' => ["<p class=\"uppercase\">Un\n  deux <b>trois</b></p>", ['Un deux', 'trois']],
            'the other classes that change the letters' => ['<p class="capitalize">a</p><p class="lowercase">B</p>', ['a', 'B']],
            'undone below' => ['<p class="uppercase"><i class="normal-case">Accueil</i></p>', []],
            'the text that is said' => ['<p class="uppercase"><i class="sr-only said">Accueil</i></p>', []],
            'undone, then done again' => ['<p class="uppercase"><i class="normal-case"><b class="uppercase">Oui</b> non</i></p>', ['Oui']],
            'undone for its own children alone' => ['<p class="uppercase"><i class="normal-case">non</i> oui</p>', ['oui']],
            'hidden from a screen reader' => ['<p class="uppercase"><i aria-hidden="true"><b>Accueil</b></i></p>', []],
            'said to be hidden, and not' => ['<p class="uppercase"><i aria-hidden="false">Accueil</i></p>', ['Accueil']],
            'nothing to spell' => ['<p class="uppercase"> 12 // — </p>', []],
            'another alphabet' => ['<p class="uppercase">Αρχική</p>', ['Αρχική']],
            'a class that only starts the same' => ['<p class="uppercase-ish md:uppercase">Accueil</p>', []],
            'what is never said' => ['<div class="uppercase"><script>a</script><style>b</style><svg><text>c</text></svg><template>d</template></div>', []],
        ];
    }

    /** @param list<string> $texts */
    #[DataProvider('pages')]
    public function test_the_texts_a_voice_would_spell_are_named(string $html, array $texts): void
    {
        $this->assertSame($texts, new DrawnCapitals()->in(HTMLDocument::createFromString($html, LIBXML_NOERROR)));
    }

    public function test_a_page_without_a_body_is_refused(): void
    {
        $this->expectExceptionObject(new InvalidArgumentException('This page has no body to read.'));

        new DrawnCapitals()->in(HTMLDocument::createFromString('<frameset></frameset>', LIBXML_NOERROR));
    }
}
