// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { downloadedWith, javaScriptFiles, modulesIn, packageOf } from './support/javascript-build.js';

/**
 * What the site makes its visitors download (LUMN-126), read in a build made for the occasion.
 *
 * Which of these files a page asks for is proven in the browser, by
 * tests/e2e/on-demand-javascript.spec.js.
 */

/**
 * The most JavaScript every page may download, in bytes once minified, before compression — the
 * figure Vite prints. Measured at 160,295 on 2026-12-19, down from 527,852; the rest is the margin.
 *
 * Going past it is a decision, not a number to raise: first ask whether every page needs what was
 * added, or whether an island can load it on demand (resources/js/app.js).
 */
const BUDGET = 170_000;

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ENTRY = `${ROOT}resources/js/app.js`;

let files;

/** The modules of these files, the site's own by their path in the repository. */
const modulesOf = (some) => some.flatMap(modulesIn).map((id) => id.replace(ROOT, ''));
const packagesOf = (some) => [...new Set(modulesOf(some).map(packageOf).filter(Boolean))].sort();

/** What every page downloads: the entry, and the files it cannot run without. */
const everyPage = () => downloadedWith(files, files.find(({ facadeModuleId }) => facadeModuleId === ENTRY).fileName);

beforeAll(async () => {
    // Vitest sets `test`, and Vue would then be built with its development code.
    vi.stubEnv('NODE_ENV', 'production');
    files = await javaScriptFiles(ROOT);
}, 30_000);

afterAll(() => vi.unstubAllEnvs());

describe('what every page downloads', () => {
    it('is one script: a second entry would escape what follows', () => {
        expect(files.filter(({ isEntry }) => isEntry).map(({ facadeModuleId }) => facadeModuleId)).toEqual([ENTRY]);
    });

    it('holds in the budget', () => {
        const weight = everyPage().reduce((total, { code }) => total + Buffer.byteLength(code), 0);

        expect(weight).toBeLessThanOrEqual(BUDGET);
    });

    it('holds these packages and no other: one more is sent to every visitor', () => {
        expect(packagesOf(everyPage())).toEqual([
            '@intlify/core-base',
            '@intlify/message-compiler',
            '@intlify/shared',
            '@vue/reactivity',
            '@vue/runtime-core',
            '@vue/runtime-dom',
            '@vue/shared',
            'vue-i18n',
        ]);
    });

    it('holds no language, nor anything only the boot sequence or the administration uses', () => {
        const modules = modulesOf(everyPage());

        expect(modules).toContain('resources/js/components/ThemeSwitcher.vue');
        expect(
            modules.filter((id) => /i18n\/\w+\.json|BootSequence|boot-sequence|boot-origin|admin\//.test(id)),
        ).toEqual([]);
    });
});

describe('what is downloaded on demand', () => {
    it('is one file per language, and nothing else in it', () => {
        const languages = files.filter((file) => modulesOf([file]).some((id) => id.startsWith('resources/js/i18n/')));
        const expected = readdirSync(`${ROOT}resources/js/i18n`).filter((name) => name.endsWith('.json'));

        expect(languages.map((file) => modulesOf([file])).sort()).toEqual(
            expected.map((name) => [`resources/js/i18n/${name}`]).sort(),
        );
        expect(languages.flatMap(({ imports }) => imports)).toEqual([]);
    });

    it.each(['BootSequence.vue', 'admin/SkillsEditor.vue'])('%s, in a file of its own', (component) => {
        const file = files.find(({ facadeModuleId }) =>
            facadeModuleId?.endsWith(`/resources/js/components/${component}`),
        );

        expect(file?.isDynamicEntry).toBe(true);
    });
});

describe('the whole build', () => {
    it('holds one Vue: two would be two reactivity systems on a page', () => {
        // vuedraggable's own bundle asks for Vue through require(), which brings the CommonJS copy
        // beside the one the site uses: the same package, through another of its files.
        const copies = Map.groupBy(
            files.flatMap(modulesIn).filter((id) => /^(@vue\/[^/]+|vue)$/.test(packageOf(id))),
            packageOf,
        );

        expect(Object.fromEntries([...copies].map(([name, ids]) => [name, ids.length]))).toEqual({
            '@vue/reactivity': 1,
            '@vue/runtime-core': 1,
            '@vue/runtime-dom': 1,
            '@vue/shared': 1,
        });
    });
});
