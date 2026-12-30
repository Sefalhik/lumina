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

    /** @return list<string> what each element found says, its spaces collapsed */
    private function texts(HTMLDocument|Element $in, string $selector): array
    {
        return array_map(
            static fn (Element $element): string => trim((string) preg_replace('/\s+/u', ' ', (string) $element->textContent)),
            array_values(iterator_to_array($in->querySelectorAll($selector))),
        );
    }

    /** Takes away what a screen reader does not say: what is left is what it does. */
    private function withoutDecoration(HTMLDocument $page): HTMLDocument
    {
        foreach ($page->querySelectorAll('[aria-hidden="true"]') as $decoration) {
            $decoration->remove();
        }

        return $page;
    }
}
