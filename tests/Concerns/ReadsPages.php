<?php

declare(strict_types=1);

namespace Tests\Concerns;

use Dom\Element;
use Dom\HTMLDocument;

/**
 * Reads a page the way a visitor does: the words of an element, whatever the spaces of its template.
 */
trait ReadsPages
{
    private function read(string|false $html): HTMLDocument
    {
        return HTMLDocument::createFromString((string) $html, LIBXML_NOERROR);
    }

    /**
     * What each element found shows, its spaces collapsed. What is written for a screen reader alone is not shown,
     * unless it is what was asked for.
     *
     * @return list<string>
     */
    private function texts(HTMLDocument|Element $in, string $selector): array
    {
        return $this->textsWithout('.sr-only', $in, $selector);
    }

    /** @return list<string> what a screen reader says of each element found */
    private function said(HTMLDocument|Element $in, string $selector): array
    {
        return $this->textsWithout('[aria-hidden="true"]', $in, $selector);
    }

    /** @return list<string> */
    private function textsWithout(string $hidden, HTMLDocument|Element $in, string $selector): array
    {
        return array_map(static function (Element $element) use ($hidden): string {
            $copy = $element->cloneNode(true);
            foreach ($copy instanceof Element ? iterator_to_array($copy->querySelectorAll($hidden)) : [] as $part) {
                $part->remove();
            }

            return trim((string) preg_replace('/\s+/u', ' ', (string) $copy->textContent));
        }, array_values(iterator_to_array($in->querySelectorAll($selector))));
    }
}
