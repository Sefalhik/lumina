// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { downloadedWith, modulesIn, packageOf } from './support/javascript-build.js';

// The build of the day has no file shared between two others, so javascript-build.test.js never
// follows an import. The day Rolldown makes one, a file not followed would leave the budget passing
// over part of what a page downloads.
const file = (fileName, imports = [], dynamicImports = []) => ({ fileName, imports, dynamicImports });

const names = (files) => files.map(({ fileName }) => fileName);

describe('downloadedWith', () => {
    it('follows the imports as far as they go', () => {
        const files = [file('app.js', ['vue.js']), file('vue.js', ['shared.js']), file('shared.js'), file('other.js')];

        expect(names(downloadedWith(files, 'app.js'))).toEqual(['app.js', 'vue.js', 'shared.js']);
    });

    it('leaves out what is only imported on demand', () => {
        const files = [file('app.js', [], ['editor.js']), file('editor.js', ['app.js'])];

        expect(names(downloadedWith(files, 'app.js'))).toEqual(['app.js']);
    });

    it('counts a file once, imported twice or in a circle', () => {
        const files = [file('app.js', ['a.js', 'b.js']), file('a.js', ['b.js']), file('b.js', ['a.js', 'app.js'])];

        expect(names(downloadedWith(files, 'app.js'))).toEqual(['app.js', 'a.js', 'b.js']);
    });
});

describe('modulesIn', () => {
    it('leaves out a module nothing was kept of: it is named, and weighs nothing', () => {
        const modules = { '/kept.js': { renderedLength: 1 }, '/shaken.js': { renderedLength: 0 } };

        expect(modulesIn({ modules })).toEqual(['/kept.js']);
    });
});

describe('packageOf', () => {
    it.each([
        ['/site/node_modules/vue-i18n/dist/vue-i18n.mjs', 'vue-i18n'],
        ['node_modules/@vue/shared/index.js', '@vue/shared'],
        ['/site/node_modules/vuedraggable/node_modules/sortablejs/Sortable.js', 'sortablejs'],
        ['resources/js/app.js', null],
        ['\0vite/preload-helper.js', null],
    ])('%s → %s', (id, expected) => {
        expect(packageOf(id)).toBe(expected);
    });
});
