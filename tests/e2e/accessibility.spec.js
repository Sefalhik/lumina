import { createRequire } from 'node:module';
import { test, expect } from './helpers/test.js';
import { label } from './helpers/labels.js';
import AxeBuilder from '@axe-core/playwright';
import { ADMIN_A11Y_SESSION } from './helpers/auth.js';
import { pageReady } from './helpers/ready.js';

const THEMES = ['sprawl', 'steampunk', 'neon-noir'];

/**
 * Every rule of axe for WCAG 2.2, levels A and AA (LUMN-244): a version includes the ones before it.
 *
 * Named one by one, because asking for their tags leaves out the ones axe calls experimental or keeps off — the size
 * of a target, the name of a button that must hold its text — without a word: the scan was green over a real fault.
 */
const axe = createRequire(createRequire(import.meta.url).resolve('@axe-core/playwright'))('axe-core');
const RULES = axe
    .getRules(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .map(({ ruleId }) => ruleId);

// Each scan arrives already in its theme, stored before the page loads — as a returning visitor
// does. Switching the theme after load made axe measure colours in the middle of a transition: the
// admin cards animate everything for 300 ms (`transition-all`), and the steampunk scan read a card
// still half Sprawl, at 4.33:1 — under load only (found on LUMN-103).
function axeCheck(page) {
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

function formatViolations(results) {
    return results.violations.flatMap((v) =>
        v.nodes.map((n) => ({
            rule: v.id,
            impact: v.impact,
            element: n.html.substring(0, 150),
            fix: n.failureSummary,
        })),
    );
}

test('the scan applies every rule of WCAG 2.2 AA that axe knows', async ({ page }) => {
    await page.goto('/fr/');
    const { passes, violations, incomplete, inapplicable } = await axeCheck(page);
    const applied = [passes, violations, incomplete, inapplicable].flat().map(({ id }) => id);

    expect([...new Set(applied)].sort()).toEqual([...RULES].sort());
    // One that axe keeps off, and one it calls experimental.
    expect(applied).toEqual(expect.arrayContaining(['target-size', 'label-content-name-mismatch']));
});

test.describe('Accessibility — home page', () => {
    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

// Sprawl for the snow behind its text, Neon Noir because it is what a first visit shows (LUMN-243).
for (const theme of ['sprawl', 'neon-noir']) {
    test(`${theme} — axe gives a contrast verdict on every text of the page`, async ({ page }) => {
        // LUMN-103, criterion 3. A background drawn behind text can turn axe's contrast check from a
        // verdict into "incomplete", which silently removes the check instead of failing it. Measured
        // on 2026-11-12: the snow's canvas leaves the verdicts as they were. This keeps it so.
        await page.addInitScript((chosen) => {
            sessionStorage.setItem('boot_sequence_played', '1');
            localStorage.setItem('theme', chosen);
        }, theme);
        await page.goto('/fr/');
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await pageReady(page);
        if (theme === 'sprawl') {
            await expect
                .poll(async () => Number(await page.locator('canvas.dead-channel').getAttribute('data-frames')))
                .toBeGreaterThan(0);
        }

        const results = await new AxeBuilder({ page })
            .withRules(['color-contrast'])
            .exclude('[data-a11y-role="decorative"]')
            .analyze();
        const targets = (list) => list.flatMap((rule) => rule.nodes.map((node) => node.target.join(' ')));

        expect(targets(results.violations)).toEqual([]);
        // No contrast left undecided anywhere on the page. Before LUMN-103 the hero's primary button was
        // "incomplete": DaisyUI's invisible grain image hid its background from axe.
        expect(targets(results.incomplete)).toEqual([]);

        // The hero's texts are among those judged. axe names elements its own way, so each target is
        // resolved in the page and compared with the elements themselves, never as a string.
        const unjudged = await page.evaluate(
            ({ passed, wanted }) => {
                const judged = new Set(passed.flatMap((selector) => [...document.querySelectorAll(selector)]));
                return wanted.flatMap((selector) =>
                    [...document.querySelectorAll(selector)]
                        .filter((element) => !judged.has(element))
                        .map(() => selector),
                );
            },
            {
                passed: targets(results.passes), // Of a button, the text that is drawn: the other one is for a screen reader alone.
                wanted: ['h1 > span', '[data-smoke="bio"]', '#hero-actions a > [aria-hidden="true"]'],
            },
        );
        expect(unjudged).toEqual([]);
    });
}

test.describe('Sprawl — a hovered or focused control keeps its contrast', () => {
    // Every other scan sees the page at rest. Under a reduced-motion preference, the intrusion's
    // two colours stay around the text for as long as the hover or the focus lasts (LUMN-103): that
    // state is scanned here, with a verdict required — a text-shadow can make axe give up.
    test.use({ reducedMotion: 'reduce' });

    const navigation = (page) => page.getByRole('navigation', { name: label('nav.main_label') });
    const contacts = (page) => page.getByRole('navigation', { name: label('footer.contact_label') });

    for (const [state, find] of [
        ['hovered nav link', (page) => navigation(page).getByRole('link', { name: label('nav.home') })],
        [
            'hovered hero button, the primary one',
            (page) =>
                page
                    .getByRole('main')
                    .getByRole('link')
                    .filter({ hasText: label('home.cta_cv') }),
        ],
        ['hovered hero button, a profile', (page) => page.getByRole('main').getByRole('link', { name: 'LinkedIn' })],
        ['focused footer link', (page) => contacts(page).getByRole('link', { name: 'GitHub' })],
    ]) {
        test(`${state}`, async ({ page }) => {
            await page.addInitScript(() => {
                sessionStorage.setItem('boot_sequence_played', '1');
                localStorage.setItem('theme', 'sprawl');
            });
            await page.goto('/fr/');
            await expect(page.locator('html')).toHaveAttribute('data-theme', 'sprawl');

            const control = find(page);
            await control.evaluate((element) => element.setAttribute('data-scanned', ''));
            const resting = await control.evaluate((element) => getComputedStyle(element).textShadow);
            if (state.startsWith('focused')) {
                await page.keyboard.press('Tab');
                await control.focus();
            } else {
                await control.hover();
            }
            await expect
                .poll(() => control.evaluate((element) => getComputedStyle(element).textShadow))
                .not.toBe(resting);
            // An outlined button fills up as it is hovered, text and ground together: judged on the way, its contrast
            // is nobody's.
            await expect.poll(() => control.evaluate((element) => element.getAnimations().length)).toBe(0);

            const results = await new AxeBuilder({ page })
                .include('[data-scanned]')
                .withRules(['color-contrast'])
                .exclude('[data-a11y-role="decorative"]')
                .analyze();
            const targets = (list) => list.flatMap((rule) => rule.nodes.map((node) => node.target.join(' ')));

            expect(targets(results.violations)).toEqual([]);
            expect(targets(results.incomplete)).toEqual([]);
            expect(targets(results.passes).length).toBeGreaterThan(0);
        });
    }
});

test.describe('Accessibility — home page, mobile menu open', () => {
    // The desktop scan never sees the mobile menu: it is display:none above the
    // md breakpoint. Here it is open, so axe checks its links in every theme.
    //
    // With motion reduced, for two reasons (LUMN-157). DaisyUI fades the menu in for 200 ms, and
    // only under prefers-reduced-motion: no-preference; toBeVisible() waits for none of it, since
    // Playwright calls an element at opacity 0 visible. axe measured the links half drawn, and
    // failed at random on a fast machine. Reduced, the menu opens in its final state: nothing to
    // wait for. And every glow is frozen at its brightest, the state its contrast is lowest in —
    // the scan is stricter, not only steadier.
    test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            const menu = page.getByRole('navigation', { name: 'Navigation principale' });
            await page.getByRole('button', { name: 'Menu' }).click();
            await expect(menu.getByRole('link', { name: 'Accueil' })).toBeVisible();
            // The premise of the scan, checked rather than assumed: nothing in the menu is moving.
            // Without it, losing the reduced motion would fail at random, and only on a fast machine.
            expect(await menu.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — legal page and CV page', () => {
    // A long text, read on a phone as much as on a desk: both layouts are scanned, and no contrast may be
    // left undecided in the page's own content — "incomplete" is a check that did not happen (LUMN-123).
    // "On a section": its entry is marked in the contents, a tint that only exists then. The verdict is
    // asked of the contents alone: scrolled, some paragraph is always half under the translucent header,
    // where axe cannot decide — and the other scans have judged it.
    //
    // The CV page (LUMN-175) has the same contents beside the same kind of text, and its map on top of them,
    // which shows from 1280 pixels. Its positions are E2eExperienceSeeder's: without them the scan would see
    // the empty state, and pass while checking nothing.
    for (const [screen, viewport, path, decided, atLeast] of [
        ['desktop', { width: 1280, height: 720 }, '/fr/legal', '#main-content', 50],
        ['desktop, on a section', { width: 1280, height: 720 }, '/fr/legal#browser', '[data-section-spy]', 10],
        ['phone', { width: 390, height: 844 }, '/fr/legal', '#main-content', 50],
        ['CV, desktop', { width: 1440, height: 900 }, '/fr/cv', '#main-content', 60],
        [
            'CV, desktop, on a position',
            { width: 1440, height: 900 },
            '/fr/cv#e2e-meridian-2015',
            '[data-section-spy]',
            16,
        ],
        ['CV, phone', { width: 390, height: 844 }, '/fr/cv', '#main-content', 60],
        // The career that ships, and not only the fictional one (LUMN-146, criterion 5).
        ['CV as it ships, desktop', { width: 1440, height: 900 }, '/e2e/shipped-cv/fr', '#main-content', 60],
        ['CV as it ships, phone', { width: 390, height: 844 }, '/e2e/shipped-cv/fr', '#main-content', 60],
    ]) {
        for (const theme of THEMES) {
            test(`WCAG 2.2 AA — ${screen}, theme: ${theme}`, async ({ page }) => {
                await page.setViewportSize(viewport);
                await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
                await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
                await page.goto(path);
                await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
                await expect(page.locator('main [aria-current="location"]')).toHaveCount(path.includes('#') ? 1 : 0);
                // The tint fades in: judged half drawn, its contrast would be nobody's.
                await expect
                    .poll(() =>
                        page
                            .locator('main')
                            .evaluate(
                                (main) =>
                                    main
                                        .getAnimations({ subtree: true })
                                        .filter((animation) => animation.effect.getTiming().iterations !== Infinity)
                                        .length,
                            ),
                    )
                    .toBe(0);

                const results = await axeCheck(page);
                expect(formatViolations(results)).toEqual([]);

                const contrast = await new AxeBuilder({ page })
                    .include(decided)
                    .withRules(['color-contrast'])
                    .analyze();
                expect(
                    contrast.incomplete
                        .flatMap((rule) => rule.nodes.map((node) => node.html.substring(0, 120)))
                        // Drawn in an SVG, where axe never decides: cv.spec.js measures it.
                        .filter((html) => !html.startsWith('<text class="cv-map-')),
                ).toEqual([]);
                // The premise: the text was judged, not skipped.
                expect(contrast.passes.flatMap((rule) => rule.nodes).length).toBeGreaterThan(atLeast);
            });
        }
    }
});

// Animations stopped (LUMN-11): the switch in its other state, and every glow frozen at the pulse's
// brightest moment — the state in which a glowing text's contrast is lowest. The scans above meet the
// pulse wherever it happens to be.
test.describe('Accessibility — animations stopped', () => {
    const PAGES = [
        ['home page', '/fr/'],
        ['legal page', '/fr/legal'],
        ['CV page', '/fr/cv'],
        ['login page', '/fr/login'],
    ];

    for (const [name, path] of PAGES) {
        for (const theme of THEMES) {
            test(`WCAG 2.2 AA — ${name}, theme: ${theme}`, async ({ page }) => {
                await page.addInitScript((chosen) => {
                    sessionStorage.setItem('boot_sequence_played', '1');
                    localStorage.setItem('theme', chosen);
                    localStorage.setItem('motion', 'off');
                }, theme);
                await page.goto(path);
                await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
                await expect(page.locator('[data-motion-toggle]')).toHaveAttribute('aria-pressed', 'false');

                expect(formatViolations(await axeCheck(page))).toEqual([]);
            });
        }
    }
});

test.describe('Accessibility — admin dashboard, animations stopped', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => {
                localStorage.setItem('theme', chosen);
                localStorage.setItem('motion', 'off');
            }, theme);
            await page.goto('/fr/admin');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            await expect(page.locator('[data-motion-toggle]')).toHaveAttribute('aria-pressed', 'false');

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — login page', () => {
    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/login');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — 2FA challenge page', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/two-factor/challenge');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — admin dashboard', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/admin');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — admin homepage edit', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/admin/homepage');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — admin experiences list', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/admin/experiences');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — admin experience form', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/admin/experiences/create');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});

test.describe('Accessibility — admin site identity edit', () => {
    test.use({ adminSession: ADMIN_A11Y_SESSION });

    for (const theme of THEMES) {
        test(`WCAG 2.2 AA — theme: ${theme}`, async ({ page }) => {
            await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
            await page.goto('/fr/admin/identity');
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

            expect(formatViolations(await axeCheck(page))).toEqual([]);
        });
    }
});
