import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'vue/compiler-sfc';

/* global DOMParser -- Vitest runs these tests in a page */

/**
 * A menu of the site is written one way, docs/menus.md (LUMN-112). The browser tests find the menus that say they are
 * closed: one written otherwise would be found by none of them, and is refused here.
 */

const written = (directory, extension) =>
    readdirSync(directory, { recursive: true })
        .filter((file) => file.endsWith(extension))
        .map((file) => `${directory}/${file}`);

const FILES = [...written('resources/views', '.blade.php'), ...written('resources/js/components', '.vue')];

/**
 * What a file draws, as a tree: read by a parser, which knows a comment from a tag. Those of Blade are not its own.
 *
 * @param {string} source of a view, or the template of a component
 */
const drawn = (source) => new DOMParser().parseFromString(source.replace(/\{\{--.*?--\}\}/gs, ''), 'text/html');

/** A component of Vue has its script beside what it draws. */
const read = (file) => {
    const source = readFileSync(file, 'utf8');
    return file.endsWith('.vue') ? parse(source).descriptor.template.content : source;
};

const isDropdown = ({ classList }) => [...classList].some((name) => name.split(':').at(-1) === 'dropdown');

/** @returns {string[]} what is wrong with the menus of a file, in words */
function faultsOf(source) {
    const page = drawn(source);
    const all = (selector) => [...page.querySelectorAll(selector)];

    return [
        ...all('[class]:not([data-disclosure])')
            .filter(isDropdown)
            .map(() => 'a dropdown that opens on focus'),
        ...all('[role]')
            .map((element) => element.getAttribute('role'))
            .filter((role) => ['listbox', 'option', 'menu', 'menuitem', 'combobox'].includes(role))
            .map((role) => `role="${role}": a menu is a plain list of links or buttons`),
        ...all('[aria-haspopup]').map(() => 'aria-haspopup: aria-expanded says it all'),
        ...all('details').map(() => '<details>: Escape does not close it'),
        ...all('[data-disclosure]').flatMap(({ firstElementChild: button }) => {
            if (button?.tagName !== 'BUTTON') return ['its button does not come first'];
            const panel = button.nextElementSibling;
            return panel?.id || panel?.hasAttribute(':id') ? [] : ['its panel has no id'];
        }),
    ];
}

describe('the menus of the site', () => {
    it('are all written the one way', () => {
        const faults = FILES.flatMap((file) => faultsOf(read(file)).map((fault) => `${file}: ${fault}`));

        expect(faults).toEqual([]);
    });

    it('are found where they are: the header, the account, and the islands', () => {
        const holders = FILES.filter((file) => drawn(read(file)).querySelector('[data-disclosure]') !== null);

        expect(holders.sort()).toEqual([
            'resources/js/components/HeaderDropdown.vue',
            'resources/views/components/header-menu.blade.php',
            'resources/views/layouts/app.blade.php',
        ]);
    });
});

describe('a menu written otherwise', () => {
    const MENU = '<div data-disclosure class="dropdown">\n<button type="button">A</button>\n<ul id="a"></ul></div>';

    it.each([
        ['as it should be', MENU],
        ['with the id of a component', MENU.replace('id="a"', ':id="panelId"')],
        [
            'its panel styled, which is no dropdown of its own',
            MENU.replace('<ul id', '<ul class="dropdown-content" id'),
        ],
        ['in a comment of Blade', '{{-- <div class="dropdown" role="listbox"> --}}'],
        ['in a comment of Vue', '<!-- <details> -->'],
    ])('is accepted %s', (_, source) => {
        expect(faultsOf(source)).toEqual([]);
    });

    it.each([
        ['a dropdown alone', '<div class="dropdown dropdown-end">', 'a dropdown that opens on focus'],
        ['a dropdown under a width', '<div class="max-lg:dropdown">', 'a dropdown that opens on focus'],
        ['a listbox', '<ul role="listbox">', 'role="listbox": a menu is a plain list of links or buttons'],
        ['an option', '<li role="option">', 'role="option": a menu is a plain list of links or buttons'],
        ['a menu of an application', '<ul role="menu">', 'role="menu": a menu is a plain list of links or buttons'],
        ['a popup announced', '<button aria-haspopup="true">', 'aria-haspopup: aria-expanded says it all'],
        ['a native disclosure', '<details>', '<details>: Escape does not close it'],
        [
            'the panel first',
            '<div data-disclosure><ul id="a"></ul><button >A</button></div>',
            'its button does not come first',
        ],
        ['a panel without a name', MENU.replace(' id="a"', ''), 'its panel has no id'],
        ['no panel', '<div data-disclosure><button type="button">A', 'its panel has no id'],
    ])('is refused: %s', (_, source, fault) => {
        expect(faultsOf(source)).toEqual([fault]);
    });
});
