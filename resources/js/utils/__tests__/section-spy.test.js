import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { currentSection, followSections } from '../section-spy.js';

describe('currentSection', () => {
    // Four sections, 50px apart; the line is under the sticky header, the window 800px high.
    const sections = [
        { id: 'one', top: -500, bottom: 50 },
        { id: 'two', top: 100, bottom: 350 },
        { id: 'three', top: 400, bottom: 550 },
        { id: 'four', top: 600, bottom: 700 },
    ];
    const at = (shift, rest = {}) =>
        currentSection({
            sections: sections.map(({ id, top, bottom }) => ({ id, top: top + shift, bottom: bottom + shift })),
            line: 100,
            middle: 400,
            atEnd: false,
            targeted: null,
            ...rest,
        });

    it('is the first section still in sight', () => {
        expect(at(0)).toBe('two');
        expect(at(-300)).toBe('three');
        expect(at(-500)).toBe('four');
    });

    it('changes as soon as the last line of a section has left, not when the next one arrives', () => {
        expect(at(-249)).toBe('two');
        expect(at(-250)).toBe('three'); // which begins at 150, below the line
    });

    it('is none while the first one is still in the lower half: the reader is in the introduction', () => {
        expect(at(900)).toBe('one');
        expect(at(901)).toBeNull();
        expect(currentSection({ sections: [], line: 100, middle: 400, atEnd: false, targeted: null })).toBeNull();
        expect(currentSection({ sections: [], line: 100, middle: 400, atEnd: true, targeted: null })).toBeNull();
    });

    it('is none once every section has left: what follows them is none of theirs', () => {
        expect(at(-5000)).toBeNull();
    });

    it('is the last one at the end of the page, even when it cannot climb to the line', () => {
        expect(at(0, { atEnd: true })).toBe('four');
    });

    it('is, at the end of the page, the one asked for when it could not climb either', () => {
        expect(at(0, { atEnd: true, targeted: 'three' })).toBe('three');
    });

    it('does not go back to a section asked for and since left behind', () => {
        expect(at(0, { atEnd: true, targeted: 'one' })).toBe('four');
        expect(at(0, { atEnd: true, targeted: 'two' })).toBe('four');
        expect(at(0, { atEnd: true, targeted: 'elsewhere' })).toBe('four');
        expect(at(0, { targeted: 'three' })).toBe('two');
    });
});

describe('followSections', () => {
    let tops;
    let frames;
    let view;
    let stop;

    /** A window whose scroll, frames and hash the test decides; the document is happy-dom's. */
    function fakeView() {
        const listeners = {};
        return {
            innerHeight: 700,
            scrollY: 0,
            location: { hash: '' },
            getComputedStyle: (element) => (element === document.documentElement ? { scrollPaddingTop: '96px' } : {}),
            requestAnimationFrame: (callback) => frames.push(callback),
            cancelAnimationFrame: (id) => (frames[id - 1] = () => {}),
            addEventListener: (type, listener) => (listeners[type] ??= []).push(listener),
            removeEventListener: (type, listener) =>
                (listeners[type] = listeners[type].filter((each) => each !== listener)),
            emit: (type) => (listeners[type] ?? []).forEach((listener) => listener()),
            listening: () => Object.values(listeners).flat().length,
        };
    }

    const draw = () => frames.splice(0).forEach((callback) => callback());
    const marked = () =>
        [...document.querySelectorAll('[aria-current]')].map((link) => [link.hash, link.getAttribute('aria-current')]);

    beforeEach(() => {
        document.body.innerHTML = `
            <nav id="contents"><a href="#one">1</a><a href="#two">2</a><a href="#gone">?</a><a href="/elsewhere">x</a></nav>
            <a href="#two" id="outside">another link</a>
            <h2 id="one"></h2><div id="two"></div>`;
        tops = { one: 500, two: 900 };
        for (const id of ['one', 'two']) {
            document.getElementById(id).getBoundingClientRect = () => ({ top: tops[id], bottom: tops[id] + 350 });
        }
        Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 5000 });
        frames = [];
        view = fakeView();
        stop = followSections({ view, doc: document, nav: document.getElementById('contents') });
    });

    afterEach(() => stop());

    it('marks nothing in the introduction', () => {
        expect(marked()).toEqual([]);
    });

    it('marks the section being read as the page scrolls, and it alone', () => {
        tops = { one: 90, two: 490 };
        view.emit('scroll');
        draw();
        expect(marked()).toEqual([['#one', 'location']]);

        tops = { one: -310, two: 90 };
        view.emit('scroll');
        draw();
        expect(marked()).toEqual([['#two', 'location']]);

        tops = { one: 500, two: 900 };
        view.emit('scroll');
        draw();
        expect(marked()).toEqual([]);
    });

    it('marks the section itself as well as its entry, one at a time', () => {
        const reading = () => [...document.querySelectorAll('[data-reading]')].map(({ id }) => id);
        expect(reading()).toEqual([]);

        for (const [one, two, expected] of [
            [90, 490, ['one']],
            [-310, 90, ['two']],
            [500, 900, []],
        ]) {
            tops = { one, two };
            view.emit('scroll');
            draw();
            expect(reading()).toEqual(expected);
        }
    });

    it('marks at once a page opened on a section', () => {
        stop();
        tops = { one: -310, two: 96 };
        stop = followSections({ view, doc: document, nav: document.getElementById('contents') });

        expect(marked()).toEqual([['#two', 'location']]);
    });

    it('tolerates the fraction of a pixel a zoomed browser leaves', () => {
        tops = { one: -252.6, two: 96 }; // the first one ends at 97.4
        view.emit('scroll');
        draw();

        expect(marked()).toEqual([['#two', 'location']]);
    });

    it('measures once a frame, however many scroll events come', () => {
        view.emit('scroll');
        view.emit('scroll');
        view.emit('scroll');
        expect(frames).toHaveLength(1);

        draw();
        view.emit('scroll');
        expect(frames).toHaveLength(1);
    });

    it('follows a resize, and a section asked for where the page cannot scroll any more', () => {
        view.scrollY = 4300;
        tops = { one: 200, two: 400 };
        view.emit('resize');
        draw();
        expect(marked()).toEqual([['#two', 'location']]);

        view.location.hash = '#one';
        view.emit('hashchange');
        draw();
        expect(marked()).toEqual([['#one', 'location']]);
    });

    it('keeps the marked entry in sight when the contents are taller than the screen', () => {
        const nav = document.getElementById('contents');
        const link = nav.querySelector('a[href="#two"]');
        Object.defineProperties(nav, { clientHeight: { value: 200 }, scrollHeight: { value: 600 } });
        Object.defineProperties(link, { offsetTop: { value: 500 }, offsetHeight: { value: 20 } });
        tops = { one: -310, two: 90 };
        view.emit('scroll');
        draw();

        expect(nav.scrollTop).toBe(410);
    });

    it('leaves the contents where the reader scrolled them while the section stays the same', () => {
        const nav = document.getElementById('contents');
        Object.defineProperties(nav, { clientHeight: { value: 200 }, scrollHeight: { value: 600 } });
        tops = { one: 90, two: 490 };
        view.emit('scroll');
        draw();
        nav.scrollTop = 333;

        tops = { one: 60, two: 460 };
        view.emit('scroll');
        draw();

        expect(marked()).toEqual([['#one', 'location']]);
        expect(nav.scrollTop).toBe(333);
    });

    it('stops listening, and forgets the frame it was waiting for', () => {
        tops = { one: 90, two: 490 };
        view.emit('scroll');
        stop();
        draw();

        expect(view.listening()).toBe(0);
        expect(marked()).toEqual([]);
    });
});
