import { createRequire } from 'node:module';
import AxeBuilder from '@axe-core/playwright';

/**
 * Every rule of axe for WCAG 2.2, levels A and AA (LUMN-244): a version includes the ones before it.
 *
 * Named one by one, because asking for their tags leaves out the ones axe calls experimental or keeps off — the size
 * of a target, the name of a button that must hold its text — without a word: the scan was green over a real fault.
 */
const axe = createRequire(createRequire(import.meta.url).resolve('@axe-core/playwright'))('axe-core');
export const RULES = axe
    .getRules(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .map(({ ruleId }) => ruleId);

// Each scan arrives already in its theme, stored before the page loads — as a returning visitor
// does. Switching the theme after load made axe measure colours in the middle of a transition: the
// admin cards animate everything for 300 ms (`transition-all`), and the steampunk scan read a card
// still half Sprawl, at 4.33:1 — under load only (found on LUMN-103).
export function axeCheck(page) {
    return (
        new AxeBuilder({ page })
            .withRules(RULES)
            // Purely decorative elements (aria-hidden, data-a11y-role="decorative") are WCAG-exempt
            // from contrast requirements. axe-core still scans visually-rendered elements regardless
            // of aria-hidden, so we exclude them explicitly.
            .exclude('[data-a11y-role="decorative"]')
            .analyze()
    );
}

export function formatViolations(results) {
    return results.violations.flatMap((v) =>
        v.nodes.map((n) => ({
            rule: v.id,
            impact: v.impact,
            element: n.html.substring(0, 150),
            fix: n.failureSummary,
        })),
    );
}
