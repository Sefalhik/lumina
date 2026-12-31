<?php

declare(strict_types=1);

namespace App\View\Components;

use App\Services\SpokenTextService;
use Illuminate\Contracts\View\View;
use Illuminate\View\Component;

/**
 * `<x-said>`: a text the eye and the ear do not get alike (LUMN-254). A browser hands a screen reader what the stylesheet
 * draws, capitals included, and a voice spells a word in capitals that it does not know. So the text is there twice:
 * drawn, and hidden from a screen reader; said, and
 * neither seen nor copied by anybody. Its twin for the islands is SaidText.vue.
 */
class Said extends Component
{
    public readonly string $said;

    /** Whether there are two texts at all: without capitals, nor anything to say otherwise, one is enough. */
    public readonly bool $apart;

    /**
     * @param  string  $text  what is drawn
     * @param  string|null  $as  what is said instead, when it is not the same words
     * @param  bool  $name  a name: written in capitals, it is said as a word
     * @param  bool  $capitals  whether a class draws it in capitals, here or above
     */
    public function __construct(
        SpokenTextService $spoken,
        public readonly string $text,
        ?string $as = null,
        bool $name = false,
        bool $capitals = true,
    ) {
        $this->said = $name ? $spoken->name($as ?? $text) : $spoken->of($as ?? $text);
        $this->apart = $capitals || $this->said !== $text;
    }

    public function render(): View
    {
        return view('components.said');
    }
}
