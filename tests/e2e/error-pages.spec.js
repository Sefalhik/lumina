import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './helpers/test.js';
import { favicon, root } from './helpers/unnamed.js';
import { label } from './helpers/labels.js';

/**
 * LUMN-105: an error page belongs to the site — the visitor's theme, readable, with a way out — and moves for three
 * seconds, no more. What it says and in which language is proven by tests/Feature/Http/ErrorPagesTest.php.
 */

const THEMES = {
    sprawl: { signal: 'No carrier', effects: ['error-cyan', 'error-jump', 'error-red', 'error-supply'] },
    steampunk: { signal: 'Pressure lost', effects: ['error-lamp'] },
    'neon-noir': { signal: 'Signal lost in the rain', effects: ['error-cyan', 'error-jump', 'error-red', 'rain-fall'] },
};

/** What the visitor chose, stored before the page loads. */
async function open(page, theme, motion) {
    await page.addInitScript(
        (stored) => {
            for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
        },
        { theme, ...(motion && { motion }) },
    );
    // Held at its first instant: three seconds are soon over, and a page slow to load would be looked at once still —
    // or found without effects for having finished them (LUMN-180).
    await page.addInitScript(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('*, *::before, *::after { animation-play-state: paused !important; }');
        document.adoptedStyleSheets = [sheet];
    });
    await page.goto('/fr/lumina-no-such-page');
    await expect(root(page)).toHaveAttribute('data-theme', theme);
}

/** Every animation the page runs, in the order of the alphabet, and when each one ends. */
const effects = (page) =>
    page.evaluate(() =>
        document
            .getAnimations()
            .filter((animation) => animation instanceof CSSAnimation)
            .map((animation) => ({ name: animation.animationName, end: animation.effect.getComputedTiming().endTime }))
            .sort((first, second) => first.name.localeCompare(second.name)),
    );

/** Takes the page past its three seconds, without waiting for them. */
const settle = (page) =>
    page.evaluate(() => {
        for (const animation of document.getAnimations()) animation.finish();
    });

for (const [theme, { signal, effects: expected }] of Object.entries(THEMES)) {
    test(`${theme} — the page wears the visitor's theme, and passes axe once still`, async ({ page }) => {
        await open(page, theme);
        await settle(page);

        // eslint-disable-next-line playwright/no-raw-locators -- a line drawn by the stylesheet, hidden from a screen reader
        const signalLine = page.locator('.error-signal');
        expect(await signalLine.evaluate((element) => getComputedStyle(element, '::before').content)).toBe(
            `"${signal}"`,
        );
        // English and decoration: a screen reader skips it.
        await expect(signalLine).toHaveAttribute('aria-hidden', 'true');
        await expect(favicon(page)).toHaveAttribute('href', `/favicons/favicon-${theme}.svg`);
        await expect(
            page.getByRole('main').getByRole('heading', { level: 1, name: 'Not found', exact: true }),
        ).toBeVisible();

        // The way out is the button of the theme, not a bare link; the screen has its lines where the theme has some.
        const drawn = await page.evaluate(() => {
            const colour = document.createElement('i');
            colour.style.color = 'var(--color-primary)';
            document.body.append(colour);
            const primary = getComputedStyle(colour).color;
            colour.remove();
            const size = (selector) => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
            return {
                standards: document.compatMode === 'CSS1Compat',
                figures: size('.error-code') > 2 * size('h1'),
                button: getComputedStyle(document.querySelector('main a')).backgroundColor === primary,
                lines: getComputedStyle(document.querySelector('.scanlines')).backgroundImage !== 'none',
            };
        });
        expect(drawn).toEqual({ standards: true, figures: true, button: true, lines: theme !== 'steampunk' });

        const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa'])
            .exclude('[data-a11y-role="decorative"]')
            .analyze();
        expect(results.violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html}`))).toEqual([]);
    });

    test(`${theme} — the page moves for three seconds, then never again`, async ({ page }) => {
        await open(page, theme, 'on');

        expect(await effects(page)).toEqual(expected.map((name) => ({ name, end: 3000 })));
    });

    for (const [how, stop] of [
        ['the visitor stopped the animations', (page) => open(page, theme, 'off')],
        [
            'the system asks for less motion',
            async (page) => {
                await page.emulateMedia({ reducedMotion: 'reduce' });
                await open(page, theme);
            },
        ],
    ]) {
        test(`${theme} — nothing moves when ${how}`, async ({ page }) => {
            await stop(page);

            expect(await effects(page)).toEqual([]);
        });
    }
}

test('the rain freezes where it fell, rather than going back up', async ({ page }) => {
    await open(page, 'neon-noir', 'on');
    // eslint-disable-next-line playwright/no-raw-locators -- the rain: an empty box the stylesheet draws on
    const place = () => page.locator('.rain-overlay').evaluate((element) => getComputedStyle(element).transform);

    await settle(page);

    expect(await place()).not.toBe('none');
});

/**
 * What the eye gets of each effect: when the element leaves its rest and comes back to it, in how many states, and how
 * short the shortest is — null for an effect that moves all the time. The first version ran for three seconds and nobody saw it:
 * its states lasted 10 to 30 ms, a frame or two.
 */
const visible = (page) =>
    page.evaluate(() => {
        const [STEP, END] = [5, 3000];
        return document
            .getAnimations()
            .filter((animation) => animation instanceof CSSAnimation)
            .map((animation) => {
                const { target, pseudoElement } = animation.effect;
                const look = (time) => {
                    animation.currentTime = time;
                    const { opacity, transform } = getComputedStyle(target, pseudoElement);
                    // Where a hidden element stands is nothing to see, and a matrix that moves nothing is no transform.
                    if (opacity === '0') return 'hidden';
                    return `${opacity} ${new DOMMatrix(transform).isIdentity ? 'in place' : transform}`;
                };
                animation.pause();
                const rest = look(END - 1);
                const states = [];
                for (let time = 0; time < END; time += STEP) {
                    // In the middle of the step: on its edge, a rounding decides.
                    const now = look(time + STEP / 2);
                    if (now !== states.at(-1)?.look) states.push({ look: now, from: time, away: now !== rest });
                    states.at(-1).to = time + STEP;
                }
                const bursts = [];
                for (const { from, to, away } of states) {
                    if (!away) continue;
                    if (bursts.at(-1)?.[1] === from) bursts.at(-1)[1] = to;
                    else bursts.push([from, to]);
                }
                const lengths = states.filter(({ away }) => away).map(({ from, to }) => to - from);
                const moves = states.length > END / STEP / 2;
                return {
                    name: animation.animationName,
                    bursts,
                    states: moves ? null : lengths.length,
                    shortest: moves ? null : Math.min(...lengths),
                };
            })
            .sort((first, second) => first.name.localeCompare(second.name));
    });

/** The three bursts of the arrival: the figures and their colours together, the screen on the first beat. */
const BURSTS = [
    [0, 240],
    [1020, 1260],
    [2040, 2130],
];
const FIGURES = ['error-cyan', 'error-jump', 'error-red'].map((name) => ({
    name,
    bursts: BURSTS,
    states: 5,
    shortest: 90,
}));

test("Sprawl's figures come apart and its screen dims, three times, long enough to be seen", async ({ page }) => {
    await open(page, 'sprawl', 'on');

    expect(await visible(page)).toEqual([
        ...FIGURES,
        {
            name: 'error-supply',
            bursts: [
                [0, 120],
                [1020, 1140],
                [2040, 2130],
            ],
            states: 3,
            shortest: 90,
        },
    ]);
});

test("Néon's figures come apart three times, under a rain that falls all along", async ({ page }) => {
    await open(page, 'neon-noir', 'on');

    const seen = await visible(page);

    expect(seen.slice(0, 3)).toEqual(FIGURES);
    expect(seen[3]).toMatchObject({ name: 'rain-fall', shortest: null });
});

test("Steampunk's figures light up, from a glimmer to full", async ({ page }) => {
    await open(page, 'steampunk', 'on');

    expect(await visible(page)).toEqual([expect.objectContaining({ name: 'error-lamp', shortest: null })]);
    const lit = await page
        .getByRole('main')
        .getByText('404', { exact: true })
        .evaluate((element) => {
            const [lamp] = element.getAnimations();
            return [0, 3000].map((time) => {
                lamp.currentTime = time;
                return Number(getComputedStyle(element).opacity);
            });
        });
    expect(lit).toEqual([0.25, 1]);
});

test('the screen never flashes more than three times in a second', async ({ page }) => {
    // WCAG 2.3.1: a flash more often than that can trigger a seizure.
    await open(page, 'sprawl', 'on');

    const dims = await page.evaluate(() => {
        const supply = document.getAnimations().find((animation) => animation.animationName === 'error-supply');
        supply.pause();
        const starts = [];
        for (let time = 0, before = 1; time < 3000; time += 5) {
            supply.currentTime = time;
            const now = Number(getComputedStyle(document.body).opacity);
            if (now < before) starts.push(time);
            before = now;
        }
        return starts;
    });

    expect(dims.length).toBeGreaterThan(0);
    for (const start of dims) {
        expect(dims.filter((time) => time >= start && time < start + 1000).length).toBeLessThanOrEqual(3);
    }
});

test('the way out leads home, in the language of the page', async ({ page }) => {
    await open(page, 'sprawl');

    await page.getByRole('link', { name: label('errors.home') }).click();

    await expect(page).toHaveURL(/\/fr$/);
});

for (const [status, title] of [
    [429, 'Too many requests'],
    [503, 'System offline'],
]) {
    test(`on a phone, the ${status} page holds in the width of the screen`, async ({ page }) => {
        // The longest titles in the widest font, and a language of long words.
        await page.setViewportSize({ width: 320, height: 568 });
        await page.addInitScript(() => localStorage.setItem('theme', 'neon-noir'));
        await page.goto(`/e2e/error/${status}/de`);
        await settle(page);

        await expect(root(page)).toHaveAttribute('lang', 'de');
        await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();

        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    });
}
