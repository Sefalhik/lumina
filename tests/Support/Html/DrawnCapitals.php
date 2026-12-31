<?php

declare(strict_types=1);

namespace Tests\Support\Html;

use Dom\Element;
use Dom\HTMLDocument;
use Dom\Node;
use Dom\Text;
use InvalidArgumentException;

/**
 * The texts of a page that a class draws in capitals and that a screen reader is given as they are drawn (LUMN-254): it
 * would spell them. Read in the HTML, so that it reaches what no browser test opens: the second factor, a refused form,
 * the menus of an account. What a stylesheet or an island does by itself is heard in tests/e2e/spoken-text.spec.js.
 *
 * Proven on fixed input by Tests\Unit\Html\DrawnCapitalsTest.
 */
final readonly class DrawnCapitals
{
    /** What the classes of Tailwind do to the letters below them, and the two that undo it. */
    private const array CHANGED_BY = ['uppercase' => true, 'capitalize' => true, 'lowercase' => true, 'normal-case' => false, 'said' => false];

    private const array NEVER_SAID = ['script', 'style', 'svg'];

    /**
     * @return list<string>
     *
     * @throws InvalidArgumentException on a page without a body: nothing read is not nothing wrong
     */
    public function in(HTMLDocument $page): array
    {
        $body = $page->querySelector('body') ?? throw new InvalidArgumentException('This page has no body to read.');

        return $this->below($body, $this->change($body, false));
    }

    /** @return list<string> */
    private function below(Node $parent, bool $changed): array
    {
        $texts = [];
        foreach ($parent->childNodes as $node) {
            if ($node instanceof Text && $changed && preg_match('/\pL/u', $node->data) === 1) {
                $texts[] = trim((string) preg_replace('/\s+/u', ' ', $node->data));
            }
            if ($node instanceof Element && $this->isSaid($node)) {
                $texts = [...$texts, ...$this->below($node, $this->change($node, $changed))];
            }
        }

        return $texts;
    }

    private function isSaid(Element $element): bool
    {
        return $element->getAttribute('aria-hidden') !== 'true' && ! in_array($element->localName, self::NEVER_SAID, true);
    }

    /** Whether the letters are changed in this element, given that they were above it. */
    private function change(Element $element, bool $changed): bool
    {
        foreach (self::CHANGED_BY as $class => $changes) {
            if ($element->classList->contains($class)) {
                $changed = $changes;
            }
        }

        return $changed;
    }
}
