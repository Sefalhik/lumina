import { LOCALES } from '../../resources/js/utils/language-switcher.js';
import { contrast } from '../../scripts/palette-contrast.js';
import { test, expect } from './helpers/test.js';
import { label } from './helpers/labels.js';
import { cvMap, entryBeingRead, placeOf, root, station } from './helpers/unnamed.js';
import { chooseByKeyboard, readThrough } from './helpers/section-spy.js';
import { offScreen, spreadTheText } from './helpers/text-spacing.js';
import { arrive, openPage } from './helpers/open-page.js';

/**
 * The CV page (LUMN-175), for what only a browser can tell: that nothing overlaps at any width, that a
 * station leads to its position, that the one being read is marked. What the page holds is proven in
 * tests/Feature/Http/CvPageTest.php, its accessibility in accessibility.spec.js. The career is
 * E2eExperienceSeeder's: eight positions, one beside the others, with names worse than any real one.
 * The one that ships (database/data/experiences.php) is looked at too, on a page of routes/e2e.php.
 */

const THEMES = ['sprawl', 'steampunk', 'neon-noir'];
const POSITIONS = 8;

const positions = (page) => page.getByRole('main').getByRole('article');

const visit = async (page, path, options = {}) => {
    await openPage(page, path, { motion: 'off', ...options });
    await expect(positions(page)).not.toHaveCount(0);
};

/** The fictional career, whole. */
const open = async (page, path = '/fr/cv', options = {}) => {
    await visit(page, path, options);
    await expect(positions(page)).toHaveCount(POSITIONS);
};

const stops = (page) => page.getByRole('navigation', { name: label('cv.stops_label') });
/** A position, and its stop on the line: the title of the one, the employer of the other. */
const position = (page, title) => page.getByRole('article', { name: title, exact: true });
const stop = (page, employer) => stops(page).getByRole('link', { name: employer });
const reading = (page) =>
    page.evaluate(() => ({
        entries: [...document.querySelectorAll('[data-section-spy] [aria-current="location"]')].map(({ hash }) =>
            hash.slice(1),
        ),
        positions: [...document.querySelectorAll('[data-reading]')].map(({ id }) => id),
    }));

/** What is wrong with the layout as it stands, in words; nothing when it holds. */
const defects = async (page) => {
    const { found, stations } = await page.evaluate(() => {
        const found = [];
        const box = (element) => element.getBoundingClientRect();
        const shown = (element) => element.checkVisibility() && box(element).width > 0;
        const meet = (a, b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        const name = (element) => element.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) || element.tagName;

        // Out of its own frame, whether it is cut there or drawn over a neighbour.
        for (const frame of document.querySelectorAll('.cv-panel, .cv-position, .cv-stop, .cv-story, .cv-facts')) {
            if (shown(frame) && frame.scrollWidth > frame.clientWidth + 1)
                found.push(`out of its frame: ${name(frame)}`);
        }

        // The two halves of a position's head, side by side or one under the other.
        for (const head of document.querySelectorAll('.cv-position-head')) {
            if (meet(box(head.children[0]), box(head.children[1]))) found.push(`head: ${name(head)}`);
        }

        const stations = [...document.querySelectorAll('.cv-map-station')].filter(shown).map((station) => ({
            circle: box(station.querySelector('circle')),
            texts: [...station.querySelectorAll('text')],
        }));
        const map = document.querySelector('.cv-map svg');
        stations.forEach((station, index) => {
            for (const text of station.texts) {
                if (!meet(box(text), box(map)) || box(text).left < box(map).left || box(text).right > box(map).right)
                    found.push(`outside the map: ${name(text)}`);
                for (const [other, { circle, texts }] of stations.entries()) {
                    if (meet(box(text), circle)) found.push(`on a station: ${name(text)}`);
                    if (other > index && texts.some((neighbour) => meet(box(text), box(neighbour))))
                        found.push(`touches its neighbour: ${name(text)}`);
                }
            }
        });

        return { found, stations: stations.length };
    });
    return { found: [...(await offScreen(page, 'main')), ...found], stations };
};

/** On how many lines a text is drawn. */
const linesOf = (locator) =>
    locator.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
    });

test.describe('nothing overlaps nor leaves the screen', () => {
    // French is the reference, German has the long words, Greek falls back to another font.
    for (const locale of ['fr', 'de', 'el']) {
        for (const theme of THEMES) {
            test(`from 320 to 1440 pixels, in ${locale}, theme: ${theme}`, async ({ page }) => {
                await open(page, `/${locale}/cv`, { theme });

                for (const width of [320, 390, 768, 1024, 1280, 1440]) {
                    await page.setViewportSize({ width, height: 800 });
                    const { found, stations } = await defects(page);

                    expect(found, `at ${width} pixels`).toEqual([]);
                    // The premise: the map was measured where it shows, and it shows where it can be read.
                    expect(stations, `at ${width} pixels`).toBe(width >= 1280 ? POSITIONS : 0);
                }
            });
        }
    }
});

test.describe('the career that ships holds as well, in every language it ships in', () => {
    // Its prose was translated and never seen by whoever wrote it: a word too long shows here, before a visitor
    // finds it. That the page shows this career, and the whole of it, is proven in ShippedExperiencesTest.
    for (const { code: locale } of LOCALES) {
        for (const theme of THEMES) {
            test(`on the narrowest screen, in ${locale}, theme: ${theme}`, async ({ page }) => {
                await page.setViewportSize({ width: 320, height: 800 });
                await visit(page, `/e2e/shipped-cv/${locale}`, { theme });

                expect.soft((await defects(page)).found).toEqual([]);
                // Its title may be cut when the text is spread, and only then: no more lines than words.
                const title = page.getByRole('heading', { level: 1 });
                const words = (await title.textContent()).trim().split(/\s+/).length;
                expect.soft(await linesOf(title)).toBeLessThanOrEqual(words);

                await spreadTheText(page);
                expect.soft((await defects(page)).found, 'with the text spread').toEqual([]);
            });
        }

        test(`from 390 to 1440 pixels, in ${locale}`, async ({ page }) => {
            // In the theme of a first visit. The fictional career, worse, goes through the three.
            await visit(page, `/e2e/shipped-cv/${locale}`, { theme: 'neon-noir' });
            const shipped = await positions(page).count();

            for (const width of [390, 768, 1024, 1280, 1440]) {
                await page.setViewportSize({ width, height: 800 });
                const { found, stations } = await defects(page);

                expect.soft(found, `at ${width} pixels`).toEqual([]);
                expect.soft(stations, `at ${width} pixels`).toBe(width >= 1280 ? shipped : 0);
            }
        });
    }
});

// A visitor who asks their system for a few strong colours gets them from the browser, except in a drawing
// (LUMN-244): the names of the map stayed pale blue, on white.
test.describe('in forced colours, the map is drawn with those of the system', () => {
    for (const scheme of ['light', 'dark']) {
        test(`${scheme} ground`, async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
            await open(page);

            const colours = await cvMap(page).evaluate((drawing) => {
                const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
                const channels = (colour) => {
                    canvas.clearRect(0, 0, 1, 1);
                    canvas.fillStyle = colour;
                    canvas.fillRect(0, 0, 1, 1);
                    return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map((channel) => channel / 255);
                };
                const of = (selector, property) =>
                    [...drawing.querySelectorAll(selector)].map((element) =>
                        channels(getComputedStyle(element)[property]),
                    );
                return {
                    ground: channels(getComputedStyle(drawing.closest('.cv-panel')).backgroundColor),
                    texts: of('text', 'fill'),
                    dashes: channels(
                        getComputedStyle(drawing.querySelector('.cv-key-side')).backgroundImage.match(
                            /rgba?\([^)]*\)/,
                        )[0],
                    ),
                    lines: [
                        ...of('.cv-map-line', 'stroke'),
                        ...of('.cv-map-stop', 'stroke'),
                        ...of('.cv-key:not(.cv-key-side)', 'backgroundColor'),
                    ],
                };
            });

            // The names and the years of the eight positions; then what tells one thing from another (1.4.11).
            expect(colours.texts.length).toBeGreaterThanOrEqual(2 * POSITIONS);
            expect(Math.min(...colours.texts.map((colour) => contrast(colour, colours.ground)))).toBeGreaterThanOrEqual(
                4.5,
            );
            expect(colours.lines.length).toBeGreaterThan(POSITIONS);
            expect(
                Math.min(...[...colours.lines, colours.dashes].map((colour) => contrast(colour, colours.ground))),
            ).toBeGreaterThanOrEqual(3);
        });
    }
});

test('a station of the map leads to its position, which the header does not cover', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const header = await page.getByRole('banner').boundingBox();
    const slugs = await cvMap(page).evaluate((map) =>
        [...map.querySelectorAll('[data-station]')].map(({ dataset }) => dataset.station),
    );
    expect(slugs).toHaveLength(POSITIONS);

    for (const slug of [slugs[1], slugs[5], slugs[6]]) {
        await station(page, slug).click();
        await expect(page).toHaveURL(new RegExp(`#${slug}$`));
        await expect(placeOf(page, `#${slug}`).getByRole('heading', { level: 3 })).toBeInViewport();
        // Marked: the page has landed, and stands where it will stay.
        await expect.poll(() => reading(page)).toEqual({ entries: [slug], positions: [slug] });
        const { y } = await placeOf(page, `#${slug}`).boundingBox();
        expect(y).toBeGreaterThanOrEqual(header.y + header.height);

        await page.evaluate(() => window.scrollTo(0, 0));
    }
});

test('the position being read lights up on the line and on itself, each in turn and alone', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    expect(await reading(page)).toEqual({ entries: [], positions: [] });

    const order = await positions(page).evaluateAll((positions) => positions.map(({ id }) => id));
    await readThrough(
        page,
        order,
        () => reading(page),
        (id) => ({ entries: [id], positions: [id] }),
    );
});

test('it is told by more than a colour, on the line and on the position', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    const looks = () =>
        page.evaluate(() => ({
            stop: getComputedStyle(document.querySelector('.cv-stop[href="#e2e-meridian-2015"] .cv-stop-mark'))
                .boxShadow,
            frame: getComputedStyle(document.querySelector('#e2e-meridian-2015')).boxShadow,
        }));
    expect(await looks()).toEqual({ stop: 'none', frame: 'none' });

    await stop(page, 'Meridian Systems Engineering').click();

    await expect.poll(async () => (await looks()).stop).toContain('14px');
    // Solid around the frame: a second border, not only a glow.
    await expect.poll(async () => (await looks()).frame).toContain('0px 0px 0px 1px');
});

test('what was held beside the others is told by its dashes, and what is held still by a filled station', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);

    const styles = (selector, property) =>
        // eslint-disable-next-line no-restricted-syntax -- what is measured is the drawing of each line
        page.locator(selector).evaluateAll((all, name) => all.map((one) => getComputedStyle(one)[name]), property);

    expect(await styles('.cv-map-line:not(.cv-map-line-side)', 'strokeDasharray')).toEqual(['none']);
    expect(await styles('.cv-map-line-side', 'strokeDasharray')).toEqual(['22px, 13px']);
    expect(new Set(await styles('.cv-map-line', 'stroke')).size).toBe(2);
    expect(await styles('.cv-stop-side .cv-stop-mark', 'borderTopStyle')).toEqual(['dashed']);
    expect(new Set(await styles('.cv-stop:not(.cv-stop-side) .cv-stop-mark', 'borderTopStyle'))).toEqual(
        new Set(['solid']),
    );

    const [held] = new Set(await styles('.cv-map-stop-current', 'fill'));
    const [over] = new Set(await styles('.cv-map-stop:not(.cv-map-stop-current)', 'fill'));
    expect(held).not.toBe(over);
});

test('the line stands beside the positions on a desk, and above them on a phone', async ({ page }) => {
    await open(page);
    for (const [width, beside] of [
        [390, false],
        [768, false],
        [1024, true],
        [1440, true],
    ]) {
        await page.setViewportSize({ width, height: 900 });
        // Read together: the page may still be moving, and two calls would compare two moments of it.
        const [nav, first] = await page.evaluate(() =>
            ['nav[data-section-spy]', 'main article'].map((selector) => {
                const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect();
                return { left, top, right, bottom };
            }),
        );

        expect(nav.right <= first.left, `beside at ${width}`).toBe(beside);
        expect(nav.bottom <= first.top, `above at ${width}`).toBe(!beside);
    }
});

test('the keyboard goes through each position once, by the line and not by the map', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    const order = await positions(page).evaluateAll((positions) => positions.map(({ id }) => `#${id}`));

    await page.getByRole('main').evaluate((main) => {
        main.tabIndex = -1;
        main.focus();
    });
    const reached = [];
    for (let n = 0; n < POSITIONS; n++) {
        await page.keyboard.press('Tab');
        reached.push(await page.evaluate(() => document.activeElement.hash));
    }
    expect(reached).toEqual(order);

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${order.at(-1)}$`));
    await expect(placeOf(page, order.at(-1))).toBeInViewport();
});

test('the keyboard leads to a position whose stop is below the screen', async ({ page }) => {
    // Animations on: stopped, nothing glides and nothing could be lost.
    await page.setViewportSize({ width: 390, height: 500 });
    await open(page, '/fr/cv', { motion: 'on' });

    await expect(root(page)).toHaveCSS('scroll-behavior', 'smooth');
    await chooseByKeyboard(page, stop(page, 'archives départementales du Nord'));

    // That the header leaves it clear is proven by 'a station of the map leads to its position', which waits for the
    // page to have landed: a glide comes from below, and is clear of the header all the way.
    await expect(position(page, 'Assistant Archivist')).toBeInViewport();
});

test('on a low screen the line scrolls by itself, and keeps the position being read in sight', async ({ page }) => {
    // A laptop with a zoomed page: the line is beside the positions, and taller than the window.
    await page.setViewportSize({ width: 1100, height: 420 });
    await open(page);
    expect(await stops(page).evaluate((nav) => nav.scrollHeight > nav.clientHeight)).toBe(true);

    await position(page, 'Trainee').evaluate((last) => last.scrollIntoView({ behavior: 'instant' }));

    const current = entryBeingRead(stops(page));
    await expect(current).toHaveAttribute('href', '#e2e-first-2005');
    await expect
        .poll(async () => {
            const [entry, nav] = [await current.boundingBox(), await stops(page).boundingBox()];
            return entry.y >= nav.y && entry.y + entry.height <= nav.y + nav.height + 1;
        })
        .toBe(true);
});

test('a phone held sideways reads a position without anything stuck over it', async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await open(page);
    expect((await defects(page)).found).toEqual([]);

    await stop(page, 'Meridian Systems Engineering').click();

    await expect(position(page, 'Principal Web Engineer').getByRole('heading', { level: 3 })).toBeInViewport();
    // The line stays where it was, above: it would take the whole screen.
    await expect(stops(page)).not.toBeInViewport();
});

test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('every position is there, and the map and the line still lead to them', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/fr/cv');
        await expect(positions(page)).toHaveCount(POSITIONS);
        await expect(
            position(page, 'Principal Web Engineer').getByText('Une troisième', { exact: true }),
        ).toBeVisible();

        await station(page, 'e2e-capitals-2011').click();
        await expect(
            position(page, 'Full Stack Web Developer / Designer, Legacy Platforms').getByRole('heading', { level: 3 }),
        ).toBeInViewport();

        await stop(page, 'Ostrava').click();
        await expect(position(page, 'Trainee').getByRole('heading', { level: 3 })).toBeInViewport();
    });
});

test.describe('the arrow of a line that goes on moves, unless animations are stopped', () => {
    for (const [name, motion, reducedMotion, moves] of [
        ['on', 'on', 'no-preference', true],
        ['stopped with the switch', 'off', 'no-preference', false],
        ['stopped by the preference', null, 'reduce', false],
        ['turned back on against the preference', 'on', 'reduce', true],
    ]) {
        test(name, async ({ page }) => {
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.emulateMedia({ reducedMotion });
            await arrive(page, { motion });
            await page.goto('/fr/cv');

            // Drawn by the server: both are there from the first look.
            const running = await cvMap(page).evaluate((map) =>
                [...map.querySelectorAll('.cv-map-arrow')].map((arrow) => arrow.getAnimations().length),
            );
            expect(running).toEqual(moves ? [1, 1] : [0, 0]);
        });
    }
});

test('the map is readable in every theme: axe does not judge what is drawn in an SVG', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const theme of THEMES) {
        await open(page, '/fr/cv', { theme });
        const ratios = await page.evaluate(() => {
            const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
            const luminance = (colour) => {
                context.fillStyle = colour;
                context.fillRect(0, 0, 1, 1);
                const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((channel) =>
                    channel <= 10 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4,
                );
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const ground = luminance(getComputedStyle(document.querySelector('.cv-panel')).backgroundColor);
            const lowest = (selector, property) =>
                Math.min(
                    ...[...document.querySelectorAll(selector)].map((element) => {
                        const ink = luminance(getComputedStyle(element)[property]);
                        return (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05);
                    }),
                );
            return { text: lowest('.cv-map text', 'fill'), lines: lowest('.cv-map path, .cv-map circle', 'stroke') };
        });

        // WCAG 1.4.3 for what is read, 1.4.11 for what is looked at.
        expect(ratios.text, theme).toBeGreaterThanOrEqual(4.5);
        expect(ratios.text, theme).toBeLessThan(22);
        expect(ratios.lines, theme).toBeGreaterThanOrEqual(3);
    }
});

test('no text stands on the snow: each has an opaque ground of its own', async ({ page }) => {
    for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await open(page);

        const bare = await page.evaluate(() => {
            // What the colour becomes once painted over black, then over white: the same, if it is opaque.
            const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
            const over = (ground, colour) => {
                for (const fill of [ground, colour]) {
                    context.fillStyle = fill;
                    context.fillRect(0, 0, 1, 1);
                }
                return context.getImageData(0, 0, 1, 1).data.join();
            };
            const opaque = (element) => {
                const colour = getComputedStyle(element).backgroundColor;
                return over('#000', colour) === over('#fff', colour);
            };
            const grounded = (element) => {
                for (let at = element; at && at.tagName !== 'MAIN'; at = at.parentElement) if (opaque(at)) return true;
                return false;
            };
            const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
            const texts = [];
            while (walker.nextNode()) if (walker.currentNode.textContent.trim()) texts.push(walker.currentNode);
            const seen = texts.filter(
                ({ parentElement }) => parentElement.checkVisibility() && !parentElement.closest('.sr-only'),
            );
            return {
                judged: seen.length,
                bare: seen.filter((text) => !grounded(text.parentElement)).map((text) => text.textContent.trim()),
            };
        });

        expect(bare.bare).toEqual([]);
        expect(bare.judged).toBeGreaterThan(60);
    }
});
