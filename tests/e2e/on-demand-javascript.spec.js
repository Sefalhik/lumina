import { test, expect } from './helpers/test.js';
import { languageButton, themeButton } from './helpers/header.js';
import { expectBootSequenceGone, expectNoBootSequence } from './helpers/boot.js';
import { pageReady } from './helpers/ready.js';
import { e2eMode } from './helpers/workers.js';

/**
 * A page downloads the JavaScript it uses, and no more (LUMN-126).
 *
 * What each file of the build holds — which libraries, how heavy, a single Vue — is proven on the
 * build itself, by scripts/__tests__/javascript-build.test.js. This proves what only a browser shows:
 * which of those files a page really asks for, and that the page stands when one does not come.
 */

/** Every script a page asks for, by the name of its source: `app`, `BootSequence`, `de`… */
function scriptsOf(page) {
    const names = [];
    page.on('request', (request) => {
        const file = new URL(request.url()).pathname.match(/^\/build\/assets\/(.+)-[\w-]{8}\.js$/);
        if (file) names.push(file[1]);
    });
    return async () => {
        await pageReady(page);
        return [...names].sort();
    };
}

const seen = (page) => page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
const motionToggle = (page) => page.locator('[data-motion-toggle]');

test.describe('what a page downloads', () => {
    test.skip(e2eMode() !== 'build', 'the Vite dev server serves one file per module');

    for (const [language, path] of [
        ['de', '/de/'],
        ['fr', '/fr/'],
        ['el', '/el/legal'],
    ]) {
        test(`${path}, sequence already seen: the script of the site and ${language}, nothing else`, async ({
            page,
        }) => {
            await seen(page);
            const scripts = scriptsOf(page);
            await page.goto(path);

            expect(await scripts()).toEqual(['app', language]);
        });
    }

    test('a first visit downloads the boot sequence as well', async ({ page }) => {
        const scripts = scriptsOf(page);
        await page.goto('/fr/');
        await expect(page.locator('.boot-overlay')).toBeVisible();

        expect(await scripts()).toEqual(['BootSequence', 'app', 'fr']);
    });

    test('a first visit with animations stopped does not', async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('motion', 'off'));
        const scripts = scriptsOf(page);
        await page.goto('/fr/');

        expect(await scripts()).toEqual(['app', 'fr']);
    });
});

test.describe('a file that does not come', () => {
    test.skip(e2eMode() !== 'build', 'the files of the build are the ones lost here');

    test('the boot sequence: the page is shown without it, its switches working', async ({ page }) => {
        await page.route(/\/BootSequence-[^/]+\.js$/, (route) => route.abort());
        const lost = page.waitForEvent('requestfailed', (request) => /\/BootSequence-[^/]+\.js$/.test(request.url()));
        await page.goto('/fr/');
        await lost;

        await motionToggle(page).click();

        await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
        await expectBootSequenceGone(page);
    });

    test('a sequence that has not come yet is known to be on its way', async ({ page }) => {
        // expectNoBootSequence() itself, which four tests rely on: it must not mistake a file that takes its time
        // for a sequence that does not play. This one never comes, and Safari's engine may hold the end of the loading
        // for it: what is waited for is the request.
        const file = /\/BootSequence-[^/]+\.js$/;
        await page.route(file, () => {});
        const asked = page.waitForRequest(file);
        await page.goto('/fr/', { waitUntil: 'commit' });
        await asked;

        await expect(expectNoBootSequence(page)).rejects.toThrow('BootSequence');
        await expectBootSequenceGone(page);
    });

    test('the language of the page: its islands speak French', async ({ page }) => {
        await seen(page);
        await page.route(/\/de-[^/]+\.js$/, (route) => route.abort());
        await page.goto('/de/');

        await expect(themeButton(page)).toBeVisible();
        await expect(languageButton(page)).toBeVisible();
    });
});
