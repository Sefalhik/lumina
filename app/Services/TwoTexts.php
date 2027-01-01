<?php

declare(strict_types=1);

namespace App\Services;

/**
 * A text the eye and the ear do not get alike: « 11/2016 » is drawn, « novembre 2016 » is said. The two travel together
 * from the service that writes them to `<x-said>`, so that no view can hand over the one and forget the other.
 */
final readonly class TwoTexts
{
    public function __construct(public string $drawn, public string $said) {}
}
