/**
 * Marks, in a table of contents, the section being read (LUMN-123).
 *
 * Not an island: Blade renders the contents, and they work without JavaScript. This only sets
 * `aria-current="location"` on one of their links — what a screen reader announces, and what the
 * stylesheet shows.
 */

/** A zoomed browser lands a section a fraction of a pixel away from its place. */
const TOLERANCE = 2;

/** On the section being read, for a page that shows it there too (LUMN-175). */
const READING = 'data-reading';

/**
 * The first section still in sight under the line, once it has climbed to the upper half of the window —
 * none before that: the reader is in the introduction.
 *
 * Not "the last one to have passed the line": a section would then stay marked after its last word has
 * left the screen, with the next one under the reader's eyes.
 *
 * At the end of the page, the last sections may be too short to climb that far: the one the reader
 * asked for is then the one, if it is among those, and the very last otherwise.
 *
 * @param {{ sections: { id: string, top: number, bottom: number }[], line: number, middle: number, atEnd: boolean, targeted: string | null }} reading
 *   the sections in the order of the page, all measured from the top of the window
 * @returns {string | null}
 */
export function currentSection({ sections, line, middle, atEnd, targeted }) {
    if (atEnd) {
        const stuck = sections.find(({ id, top }) => id === targeted && top > line);
        return (stuck ?? sections.at(-1))?.id ?? null;
    }

    const inSight = sections.find(({ bottom }) => bottom > line);
    return inSight !== undefined && inSight.top <= middle ? inSight.id : null;
}

/**
 * @param {{ view: Window, doc: Document, nav: HTMLElement }} where the contents, whose links name the sections
 * @returns {() => void} how to stop following
 */
export function followSections({ view, doc, nav }) {
    const entries = [...nav.querySelectorAll('a[href^="#"]')]
        .map((link) => ({ link, id: link.getAttribute('href').slice(1) }))
        .map((entry) => ({ ...entry, section: doc.getElementById(entry.id) }))
        .filter(({ section }) => section !== null);
    let frame = null;

    function mark() {
        frame = null;
        const id = currentSection({
            sections: entries.map((entry) => {
                const { top, bottom } = entry.section.getBoundingClientRect();
                return { id: entry.id, top, bottom };
            }),
            // Where the browser lands a section, under the sticky header: read, so that the two agree.
            line:
                Math.max(...entries.map(({ section }) => parseFloat(view.getComputedStyle(section).scrollMarginTop))) +
                TOLERANCE,
            middle: view.innerHeight / 2,
            atEnd: view.scrollY + view.innerHeight >= doc.documentElement.scrollHeight - TOLERANCE,
            targeted: view.location.hash.slice(1),
        });

        entries.forEach((entry) => {
            if (entry.id !== id) {
                entry.link.removeAttribute('aria-current');
                entry.section.removeAttribute(READING);
            } else if (!entry.link.hasAttribute('aria-current')) {
                entry.link.setAttribute('aria-current', 'location');
                entry.section.setAttribute(READING, '');
                keepInSight(entry.link);
            }
        });
    }

    /** Contents taller than the window scroll on their own. Not scrollIntoView(): it would move the page. */
    function keepInSight(link) {
        if (nav.scrollHeight > nav.clientHeight) {
            nav.scrollTop = link.offsetTop + link.offsetHeight / 2 - nav.clientHeight / 2;
        }
    }

    function schedule() {
        frame ??= view.requestAnimationFrame(mark);
    }

    const events = ['scroll', 'resize', 'hashchange'];
    events.forEach((event) => view.addEventListener(event, schedule, { passive: true }));
    mark();

    return () => {
        events.forEach((event) => view.removeEventListener(event, schedule));
        if (frame !== null) view.cancelAnimationFrame(frame);
    };
}
