// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { eslint, ROOT } from './support/project-eslint.js';

/**
 * eslint.config.js, held where it is decided (LUMN-62): the project's own configuration lints code
 * built to break one rule, or to sit exactly on one limit and then one past it. A rule loosened,
 * removed, or scoped away from the code it guards turns these red.
 *
 * The presets are not tested here — their rules are their maintainers' work. What is tested is that
 * each one is plugged in, through one rule it brings.
 */

/** The rules a piece of code breaks, linted as if it lived at `path`. */
async function broken(code, path) {
    const [result] = await eslint.lintText(code, { filePath: `${ROOT}${path}` });
    expect(result.messages.filter((message) => message.fatal)).toEqual([]);
    return result.messages.map((message) => message.ruleId);
}

/** A function whose cyclomatic complexity is exactly `n`: one path, plus one per `if`. */
function complexFunction(n) {
    const branches = Array.from({ length: n - 1 }, (_, i) => `    if (value === ${i}) return ${i};`);
    return `export function tangled(value) {\n${branches.join('\n')}\n    return -1;\n}\n`;
}

/** A file of `n` lines of code, none blank, none a comment. */
function longFile(n) {
    return Array.from({ length: n }, (_, i) => `export const line${i} = ${i};`).join('\n') + '\n';
}

/** A function of exactly `n` lines of code, its signature and closing brace included. */
function longFunction(n) {
    const body = Array.from({ length: n - 2 }, (_, i) => `    const step${i} = ${i};`);
    return `export function long() {\n${body.join('\n')}\n}\n`;
}

const CODE = 'resources/js/utils/thresholds-probe.js';
const SCRIPT = 'scripts/thresholds-probe.js';
const TEST = 'resources/js/utils/__tests__/thresholds-probe.test.js';
const SCRIPT_TEST = 'scripts/__tests__/thresholds-probe.test.js';
// Held to what Playwright advises (LUMN-180, LUMN-109), not to the thresholds of the code: a spec grows with its cases.
const OUTSIDE = 'tests/e2e/thresholds-probe.spec.js';

describe('the complexity of a function', () => {
    it.each([CODE, SCRIPT, TEST, SCRIPT_TEST])('is allowed up to 20 in %s', async (path) => {
        expect(await broken(complexFunction(20), path)).not.toContain('complexity');
    });

    it.each([CODE, SCRIPT, TEST, SCRIPT_TEST])(
        'is refused at 21 in %s — logic in a test is a smell too',
        async (path) => {
            expect(await broken(complexFunction(21), path)).toContain('complexity');
        },
    );
});

describe('the length of a file', () => {
    it.each([CODE, SCRIPT])('is allowed up to 250 lines of code in %s', async (path) => {
        expect(await broken(longFile(250), path)).not.toContain('max-lines');
    });

    it.each([CODE, SCRIPT])('is refused at 251 lines of code in %s', async (path) => {
        expect(await broken(longFile(251), path)).toContain('max-lines');
    });

    it('does not count comments and blank lines: this code documents itself at length', async () => {
        const documented = longFile(250).replace(/\n/g, '\n\n// a line of explanation\n');

        expect(await broken(documented, CODE)).not.toContain('max-lines');
    });

    it.each([TEST, SCRIPT_TEST])('is not limited in a test file: %s', async (path) => {
        expect(await broken(longFile(1000), path)).not.toContain('max-lines');
    });

    it('is not limited for the table of origins, data whose size its own test pins', async () => {
        expect(await broken(longFile(1000), 'resources/js/utils/boot-origin.js')).not.toContain('max-lines');
    });
});

describe('the length of a function', () => {
    it.each([CODE, SCRIPT])('is allowed up to 105 lines of code in %s', async (path) => {
        expect(await broken(longFunction(105), path)).not.toContain('max-lines-per-function');
    });

    it.each([CODE, SCRIPT])('is refused at 106 lines of code in %s', async (path) => {
        expect(await broken(longFunction(106), path)).toContain('max-lines-per-function');
    });

    it.each([TEST, SCRIPT_TEST])(
        'is not limited in a test file, where a describe() is long by nature: %s',
        async (path) => {
            expect(await broken(longFunction(300), path)).not.toContain('max-lines-per-function');
        },
    );
});

describe('the thresholds, in the end-to-end specs', () => {
    it('no threshold applies: an end-to-end spec is not held to them yet', async () => {
        const rules = [
            ...(await broken(complexFunction(30), OUTSIDE)),
            ...(await broken(longFile(400), OUTSIDE)),
            ...(await broken(longFunction(200), OUTSIDE)),
        ];

        expect(rules).not.toContain('complexity');
        expect(rules).not.toContain('max-lines');
        expect(rules).not.toContain('max-lines-per-function');
    });
});

/** A Vue single-file component around a script and a template. */
const sfc = ({ script = '', template = '<div />' } = {}) =>
    `<script setup>\n${script}\n</script>\n\n<template>\n    ${template}\n</template>\n`;

const VUE = 'resources/js/components/ConfigProbe.vue';

describe('the presets, each plugged in', () => {
    it('eslint:recommended', async () => {
        expect(await broken('const unused = 1;\n', CODE)).toContain('no-unused-vars');
    });

    it("Vue's recommended rules", async () => {
        const template = '<ul><li v-for="item in [1, 2]">{{ item }}</li></ul>';

        expect(await broken(sfc({ template }), VUE)).toContain('vue/require-v-for-key');
    });

    it('the accessibility rules on templates', async () => {
        expect(await broken(sfc({ template: '<img src="/x.png" />' }), VUE)).toContain('vuejs-accessibility/alt-text');
    });

    it("Prettier's, which turns off the rules that would fight the formatter", async () => {
        const template = '<div id="a" class="b" title="c" role="note">text</div>';
        const rules = await broken(sfc({ template }), VUE);

        expect(rules).not.toContain('vue/max-attributes-per-line');
        expect(rules).not.toContain('vue/html-indent');
    });
});

describe('the rules of the project', () => {
    it('refuses the Options API in a component: <script setup> only', async () => {
        const options =
            '<script>\nexport default { data() { return { a: 1 }; } };\n</script>\n\n<template>\n    <div />\n</template>\n';

        expect(await broken(options, VUE)).toContain('vue/component-api-style');
    });

    it.each([CODE, SCRIPT])('refuses var, and a let never reassigned, in %s', async (path) => {
        const rules = await broken('var old = 1;\nlet once = 2;\nexport { old, once };\n', path);

        expect(rules).toContain('no-var');
        expect(rules).toContain('prefer-const');
    });
});

describe('the globals of each side', () => {
    it("knows the browser's globals in the front end, and not Node's", async () => {
        const rules = await broken(
            'export const here = window.location.href;\nexport const env = process.env;\n',
            CODE,
        );

        expect(rules.filter((rule) => rule === 'no-undef')).toHaveLength(1);
    });

    it("knows Node's globals in the tooling, and not the browser's", async () => {
        const rules = await broken(
            'export const env = process.env;\nexport const here = window.location.href;\n',
            SCRIPT,
        );

        expect(rules.filter((rule) => rule === 'no-undef')).toHaveLength(1);
    });

    it("knows Ziggy's route(), and refuses to overwrite it", async () => {
        expect(await broken("export const home = route('home');\n", CODE)).not.toContain('no-undef');
        expect(await broken('route = null;\n', CODE)).toContain('no-global-assign');
    });
});

describe('how the end-to-end specs wait', () => {
    // Playwright's own advice, held by its plugin (LUMN-180): a duration or a silent network says yes on a fast
    // machine and no on a slow one.
    const spec = (line) =>
        `import { test, expect } from '@playwright/test';\nexport const run = async (page) => {\n    ${line}\n};\n`;
    const PLACES = [OUTSIDE, 'tests/e2e/helpers/waiting-probe.js', 'tests/e2e/admin/waiting-probe.spec.js'];

    it.each([
        ['a fixed duration', 'no-wait-for-timeout', 'await page.waitForTimeout(500);'],
        ['a silent network, after the page', 'no-networkidle', "await page.waitForLoadState('networkidle');"],
        ['a silent network, with the page', 'no-networkidle', "await page.goto('/', { waitUntil: 'networkidle' });"],
        ['a selector rather than what it shows', 'no-wait-for-selector', "await page.waitForSelector('.x');"],
        ['a navigation that may be over', 'no-wait-for-navigation', 'await page.waitForNavigation();'],
        ['an assertion nobody awaits', 'missing-playwright-await', "expect(page.locator('.x')).toBeVisible();"],
        [
            'a look taken once, where an assertion would wait',
            'prefer-web-first-assertions',
            "expect(await page.locator('.x').isVisible()).toBe(true);",
        ],
        ['a test left alone in its file', 'no-focused-test', "test.only('x', async () => {});"],
    ])('refuses %s', async (_, rule, line) => {
        for (const place of PLACES) {
            expect(await broken(spec(line), place)).toContain(`playwright/${rule}`);
        }
    });

    it('accepts an assertion that waits, and the clock of the page', async () => {
        const code = spec("await page.clock.runFor(1000);\n    await expect(page.getByRole('main')).toBeVisible();");

        expect((await broken(code, OUTSIDE)).filter((rule) => rule?.startsWith('playwright/'))).toEqual([]);
    });

    it("knows the globals of both sides: a spec runs in Node, and speaks to the page's window", async () => {
        const code = 'export const both = [process.env.CI, window.location.href];\n';

        expect(await broken(code, OUTSIDE)).not.toContain('no-undef');
        expect(await broken('export const none = nowhere;\n', OUTSIDE)).toContain('no-undef');
    });

    it('is held on the files about to be committed', () => {
        const staged = JSON.parse(readFileSync(`${ROOT}.lintstagedrc.json`, 'utf8'));

        expect(staged['tests/e2e/**/*.js']).toEqual(['prettier --write', 'eslint']);
    });

    it('is held by the command the hook and the CI run', () => {
        const { scripts } = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8'));

        expect(scripts['lint:js']).toContain("'tests/e2e/**/*.js'");
        expect(scripts['lint:js:fix']).toContain("'tests/e2e/**/*.js'");
    });
});

describe('how the end-to-end specs find an element (LUMN-109)', () => {
    const inTest = (line) =>
        `import { test, expect } from './helpers/test.js';\n\ntest('a', async ({ page }) => {\n    ${line}\n    await expect(page.getByRole('main')).toBeVisible();\n});\n`;

    /** The rules of Playwright a line breaks, in a test that is right otherwise. */
    const brokenBy = async (line) =>
        (await broken(inTest(line), OUTSIDE)).filter((rule) => rule?.startsWith('playwright/'));

    it.each([
        ['a class', "await page.locator('.btn').click();"],
        ['an id', "await page.locator('#menu').click();"],
        ['a tag', "await page.locator('footer').click();"],
        ['an attribute of ours', "await page.locator('[data-menu]').click();"],
        ['a technical selector inside an element well named', "await page.getByRole('main').locator('a').click();"],
    ])('refuses %s', async (_, line) => {
        expect(await brokenBy(line)).toEqual(['playwright/no-raw-locators']);
    });

    it.each(['first()', 'last()', 'nth(1)'])('refuses a place in a list: %s', async (place) => {
        expect(await brokenBy(`await page.getByRole('link').${place}.click();`)).toEqual(['playwright/no-nth-methods']);
    });

    it.each([
        ['a role and a name', "await page.getByRole('button', { name: label('nav.menu') }).click();"],
        ['a label', "await page.getByLabel(label('nav.menu')).fill('a');"],
        ['a text', "await page.getByText('Bernard-Cardascia').click();"],
        ['a skip that depends on the run', "test.skip(process.env.CI === undefined, 'in CI only');"],
    ])('accepts %s', async (_, line) => {
        expect(await brokenBy(line)).toEqual([]);
    });

    it.each([
        ['a condition', 'no-conditional-in-test', "if (process.env.CI) await page.goto('/');"],
        ['a test skipped for good', 'no-skipped-test', 'test.skip();'],
        ['a count read once', 'prefer-to-have-count', "expect(await page.getByRole('link').count()).toBe(2);"],
        ['a negation of what has a word', 'no-useless-not', "await expect(page.getByRole('link')).not.toBeVisible();"],
        ['a gesture forced through', 'no-force-option', "await page.getByRole('link').click({ force: true });"],
    ])('refuses what Playwright only warns of: %s', async (_, rule, line) => {
        expect(await brokenBy(line)).toContain(`playwright/${rule}`);
    });

    it.each([
        ['an element pressed from inside the page', "await page.evaluate(() => document.querySelector('a').click());"],
        ['the same, on an element found', "await page.getByRole('link').evaluate((link) => link.click());"],
        ['an event sent by hand', "await page.getByRole('link').dispatchEvent('click');"],
        ['a pause written by hand', 'await new Promise((resolve) => setTimeout(resolve, 500));'],
        ['a mark made for the tests', "await page.getByTestId('menu').click();"],
        ['a selector completed by a variable', "const x = 'a'; await page.locator(`.btn-${x}`).click();"],
        ['a selector held by a variable', "const x = '.btn'; await page.locator(x).click();"],
        ['a frame found by a selector', "await page.frameLocator('.x').getByRole('link').click();"],
    ])('refuses what the plugin has no rule for: %s', async (_, line) => {
        expect(await broken(inTest(line), OUTSIDE)).toContain('no-restricted-syntax');
    });

    it.each([
        ['a measure taken inside the page', "await page.getByRole('link').evaluate((link) => link.offsetHeight);"],
        [
            'an event of the browser itself',
            "await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));",
        ],
    ])('accepts %s', async (_, line) => {
        expect(await broken(inTest(line), OUTSIDE)).not.toContain('no-restricted-syntax');
    });

    it('warns of nothing: all that Playwright recommends is refused, or off for a reason of ours', async () => {
        const { rules } = await eslint.calculateConfigForFile(`${ROOT}${OUTSIDE}`);
        const levels = Object.entries(rules).filter(([rule]) => rule.startsWith('playwright/'));

        expect(levels.length).toBeGreaterThan(30);
        expect(levels.filter(([, [level]]) => level !== 2)).toEqual([]);
    });

    it('refuses a test that asserts nothing, and knows the assertions made in our helpers', async () => {
        const test = (line) =>
            `import { test } from './helpers/test.js';\n\ntest('a', async ({ page }) => {\n    ${line}\n});\n`;

        expect(await broken(test("await page.goto('/');"), OUTSIDE)).toContain('playwright/expect-expect');
        expect(await broken(test('await expectNoBootSequence(page);'), OUTSIDE)).not.toContain(
            'playwright/expect-expect',
        );
    });

    it.each(['tests/e2e/probe.spec.js', 'tests/e2e/admin/probe.spec.js', 'tests/e2e/probe.setup.js'])(
        'refuses a test taken from Playwright itself in %s: it would talk to the server of another worker',
        async (path) => {
            const taken = (from) => `import { test } from '${from}';\nexport { test };\n`;

            expect(await broken(taken('@playwright/test'), path)).toContain('no-restricted-imports');
            expect(await broken(taken('./helpers/test.js'), path)).not.toContain('no-restricted-imports');
        },
    );

    it('lets a helper take expect from Playwright: it is given the page of its test', async () => {
        const code = "import { expect } from '@playwright/test';\nexport { expect };\n";

        expect(await broken(code, 'tests/e2e/helpers/probe.js')).toEqual([]);
    });
});

describe('an exception of the browser tests', () => {
    /** The exceptions that give no reason, whatever the rule, as « file:line ». */
    const unexplained = (results) =>
        results.flatMap(({ filePath, suppressedMessages }) =>
            suppressedMessages
                .filter(({ suppressions }) => suppressions.some(({ justification }) => justification.trim() === ''))
                .map(({ line }) => `${filePath.replace(ROOT, '')}:${line}`),
        );

    it.each([
        ['none', '', 1],
        ['nothing but spaces', ' --  ', 1],
        ['a reason', ' -- a drawing has no role', 0],
    ])('is found out without its reason: %s', async (_, reason, found) => {
        for (const [rule, line] of [
            ['playwright/no-raw-locators', "page.locator('canvas');"],
            ['lumina/copied-label', "page.getByText('Accueil');"],
        ]) {
            const code = `export const a = (page) =>\n    // eslint-disable-next-line ${rule}${reason}\n    ${line}\n`;
            const results = await eslint.lintText(code, { filePath: `${ROOT}${OUTSIDE}` });

            expect(unexplained(results), rule).toHaveLength(found);
        }
    });

    it('always gives it', async () => {
        const results = await eslint.lintFiles(['tests/e2e/**/*.js']);

        expect(results.length).toBeGreaterThan(20);
        expect(results.flatMap(({ suppressedMessages }) => suppressedMessages).length).toBeGreaterThan(0);
        expect(unexplained(results)).toEqual([]);
        // One that no longer excuses anything goes: it would excuse the next fault unseen.
        expect(results.flatMap(({ messages }) => messages)).toEqual([]);
    });
});

describe('what is never linted', () => {
    it.each(['vendor', 'node_modules', 'public', 'storage', 'bootstrap/cache'])('%s/', async (directory) => {
        const [result] = await eslint.lintText('var x = 1\n', { filePath: `${ROOT}${directory}/probe.js` });

        expect(result.messages.map((message) => message.message)).toEqual([expect.stringMatching(/ignored/i)]);
    });
});
