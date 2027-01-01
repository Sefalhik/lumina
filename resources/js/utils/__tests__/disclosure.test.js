import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import HeaderDropdown from '../../components/HeaderDropdown.vue';
import { openOnDemand } from '../disclosure.js';

/**
 * The menu of a phone and the languages it holds, as the site writes them: the view and the component themselves, never
 * a copy of their structure, which would stay green the day theirs changes.
 */
const languages = await renderToString(
    h(
        HeaderDropdown,
        { panelId: 'languages', panelClass: '' },
        { button: () => 'Languages', default: () => h('a', { id: 'held', href: '#b' }, 'Held') },
    ),
);
const view = readFileSync('resources/views/components/header-menu.blade.php', 'utf8');
const SLOT = '{{ $slot }}';
const header = view.replace(/\{\{--.*?--\}\}/gs, '').replace(SLOT, `<a id="beside" href="#a">Beside</a>${languages}`);
const PAGE = `<header>${header}</header><main><a id="elsewhere" href="#c">Elsewhere</a></main>`;

/** Gives a menu and its button the names this file calls them by, from the panel the site names. */
function call(name, panelId) {
    const root = document.getElementById(panelId).closest('[data-disclosure]');
    root.id = name;
    root.querySelector('button').id = `${name}-button`;
}

const at = (id) => document.getElementById(id);
const isOpen = (id) => at(`${id}-button`).getAttribute('aria-expanded') === 'true';
/** Which of the two classes of DaisyUI a menu has. */
const states = (id) => ['dropdown-open', 'dropdown-close'].filter((state) => at(id).classList.contains(state));
const fire = (type, id, init = {}) => {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), init);
    at(id).dispatchEvent(event);
    return event;
};
const press = (id) => {
    fire('pointerdown', id);
    at(id).focus();
    fire('click', id);
};
const key = (name, id) => fire('keydown', id, { key: name });
/** What Tab does: the key, then the focus goes. */
const tab = (from, to) => {
    key('Tab', from);
    at(to).focus();
};

describe('openOnDemand', () => {
    let stops;

    beforeEach(() => {
        document.body.innerHTML = PAGE;
        call('outer', 'header-menu');
        call('inner', 'languages');
        stops = [];
    });
    afterEach(() => stops.forEach((stop) => stop()));

    // In either order: on a page, the island comes after the menu that holds it.
    const start = (ids = ['outer', 'inner']) =>
        ids.forEach((id) => stops.push(openOnDemand({ root: at(id), doc: document })));

    it('is tried on the menus of the site: the view still has a place for what it holds', () => {
        expect(view).toContain(SLOT);
        expect(at('inner').parentElement.closest('[data-disclosure]')).toBe(at('outer'));
    });

    describe('as the page starts', () => {
        it('is closed, and says which panel it opens', () => {
            start();

            expect([isOpen('outer'), isOpen('inner')]).toEqual([false, false]);
            expect(at('outer-button').getAttribute('aria-controls')).toBe('header-menu');
            expect(states('outer')).toEqual(['dropdown-close']);
        });

        it('stays open for the visitor whose focus had opened it before the script came', () => {
            at('beside').focus();
            start();

            expect([isOpen('outer'), isOpen('inner')]).toEqual([true, false]);
            expect(states('outer')).toEqual(['dropdown-open']);
        });

        it('takes away the tabindex that served without JavaScript', () => {
            start();

            expect(at('outer-button').hasAttribute('tabindex')).toBe(false);
            expect(at('header-menu').getAttribute('tabindex')).toBe('-1');
        });
    });

    it('does not open because the keyboard reaches it', () => {
        start();
        tab('elsewhere', 'outer-button');

        expect(isOpen('outer')).toBe(false);
    });

    it('opens with a press on its button, and closes with the next', () => {
        start();
        press('outer-button');
        expect(isOpen('outer')).toBe(true);
        expect(states('outer')).toEqual(['dropdown-open']);

        press('outer-button');
        expect(isOpen('outer')).toBe(false);
        expect(states('outer')).toEqual(['dropdown-close']);
    });

    describe('pressed elsewhere', () => {
        beforeEach(() => {
            start();
            press('outer-button');
            press('inner-button');
        });

        it('closes, the menu it holds with it, as soon as the finger is down', () => {
            fire('pointerdown', 'elsewhere');

            expect([isOpen('outer'), isOpen('inner')]).toEqual([false, false]);
        });

        it('stays open when the press is inside', () => {
            press('held');

            expect([isOpen('outer'), isOpen('inner')]).toEqual([true, true]);
        });

        it('waits for the press to be over when it is in the menu around: what is pressed must not move', () => {
            // A visitor who used the keyboard just before is no different.
            key('ArrowDown', 'held');
            fire('pointerdown', 'beside');
            at('beside').focus();
            expect(isOpen('inner')).toBe(true);

            fire('click', 'beside');
            expect([isOpen('outer'), isOpen('inner')]).toEqual([true, false]);
        });

        it('closes with a click that no pointer made, as a screen reader makes them', () => {
            fire('click', 'elsewhere');

            expect([isOpen('outer'), isOpen('inner')]).toEqual([false, false]);
        });
    });

    describe('left by the keyboard', () => {
        beforeEach(() => {
            start();
            press('outer-button');
            press('inner-button');
        });

        it('stays open from its button to what it holds', () => {
            tab('inner-button', 'held');

            expect([isOpen('outer'), isOpen('inner')]).toEqual([true, true]);
        });

        it('closes, and the menu around does not as long as the focus is in it', () => {
            tab('inner-button', 'beside');

            expect([isOpen('outer'), isOpen('inner')]).toEqual([true, false]);
        });

        it('closes with the menu around when both are left', () => {
            tab('held', 'elsewhere');

            expect([isOpen('outer'), isOpen('inner')]).toEqual([false, false]);
        });

        it('stays open when the window is left for another: the focus goes nowhere', () => {
            key('Alt', 'held');
            fire('focusout', 'held', { relatedTarget: null });

            expect([isOpen('outer'), isOpen('inner')]).toEqual([true, true]);
        });
    });

    describe('Escape', () => {
        for (const order of [
            ['outer', 'inner'],
            ['inner', 'outer'],
        ]) {
            it(`closes one menu at a time, the innermost first: ${order.join(', then ')}`, () => {
                start(order);
                press('outer-button');
                press('inner-button');
                at('held').focus();

                key('Escape', 'held');
                expect([isOpen('outer'), isOpen('inner')]).toEqual([true, false]);
                expect(document.activeElement).toBe(at('inner-button'));

                key('Escape', 'inner-button');
                expect([isOpen('outer'), isOpen('inner')]).toEqual([false, false]);
                expect(document.activeElement).toBe(at('outer-button'));
            });
        }

        it('does nothing when no menu is open, and is left to whoever wants it', () => {
            start();
            at('elsewhere').focus();

            expect(key('Escape', 'elsewhere').defaultPrevented).toBe(false);
            expect(document.activeElement).toBe(at('elsewhere'));
        });

        it('is not taken from whoever answered it first', () => {
            start();
            press('outer-button');
            at('beside').addEventListener('keydown', (event) => event.preventDefault());

            key('Escape', 'beside');

            expect(isOpen('outer')).toBe(true);
        });

        it('is the only key that closes', () => {
            start();
            press('outer-button');
            key('a', 'outer-button');

            expect(isOpen('outer')).toBe(true);
        });
    });

    it('hears nothing more once it is stopped', () => {
        start(['outer']);
        press('outer-button');
        key('ArrowDown', 'beside');
        at('beside').focus();
        stops.forEach((stop) => stop());

        press('elsewhere');
        tab('beside', 'elsewhere');
        key('Escape', 'beside');
        fire('click', 'outer-button');

        expect(isOpen('outer')).toBe(true);
    });
});
