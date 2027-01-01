<?php

declare(strict_types=1);

namespace App\View\Components;

use App\Services\SpokenTextService;
use App\Services\TwoTexts;
use Illuminate\Contracts\View\View;
use Illuminate\View\Component;

/**
 * `<x-said>`: a text the eye and the ear do not get alike (LUMN-254). A browser hands a screen reader what the stylesheet
 * draws, capitals included, and a voice spells a word in capitals that it does not know. So the text is there twice:
 * drawn, and hidden from a screen reader; said, and neither seen nor copied by anybody. One lies over the other: a
 * screen reader frames what it reads. Its twin for the islands is SaidText.vue.
 */
class Said extends Component
{
    public readonly string $said;

    /** Whether there are two texts at all: without capitals, nor anything to say otherwise, one is enough. */
    public readonly bool $apart;

    /** What is drawn. */
    public readonly string $text;

    /**
     * @param  string|TwoTexts  $text  what is drawn, with what is said when a service has written both. A slot draws it in
     *                                 several pieces: the logo and its two colours
     * @param  string|null  $as  what is said instead, when it is not the same words. Nothing in it is a text forgotten, not
     *                           silence: the one that is drawn is said. `<x-decor>` is what says nothing
     * @param  bool  $name  a name: written in capitals, it is said as a word
     * @param  bool  $capitals  whether a class draws it in capitals, here or above
     */
    public function __construct(
        SpokenTextService $spoken,
        string|TwoTexts $text,
        ?string $as = null,
        bool $name = false,
        bool $capitals = true,
    ) {
        $texts = $text instanceof TwoTexts ? $text : new TwoTexts(drawn: $text, said: $text);
        $this->text = $texts->drawn;
        $words = array_find([$as, $texts->said, $texts->drawn], static fn (?string $words): bool => trim((string) $words) !== '') ?? '';
        $this->said = $name ? $spoken->name($words) : $spoken->of($words);
        $this->apart = $capitals || $this->said !== $this->text;
    }

    public function render(): View
    {
        return view('components.said');
    }
}
