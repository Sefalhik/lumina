import { test, expect } from './helpers/test.js';
import { mainNavigation, motionSwitch } from './helpers/header.js';
import { label } from './helpers/labels.js';
import { ADMIN_FOCUS_SESSION } from './helpers/auth.js';
import { walkTheRings } from './helpers/focus-ring.js';
import { openPage } from './helpers/open-page.js';

/**
 * LUMN-27: whoever moves with the keyboard sees where they are — WCAG 2.4.7, which axe gives no verdict on, and
 * 1.4.11 for the contrast of the ring.
 */

async function open(page, url, theme) {
    // Animations stopped: the ring is measured on pixels that stay still.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPage(page, url, { theme });
}

for (const [theme, otherTheme] of [
    ['sprawl', 'neon-noir'],
    ['steampunk', 'neon-noir'],
    ['neon-noir', 'sprawl'],
]) {
    test(`${theme} — every kind of link, button and field of the homepage shows its ring`, async ({ page }) => {
        await open(page, '/fr/', theme);

        const { seen, faults } = await walkTheRings(page);

        expect(faults).toEqual([]);
        // The three families of the ticket — a button with its halo, one without, a link — and the entries of
        // the menus, whose ring DaisyUI removes. The other entries are of the same kinds: of the themes, the one in
        // use and the first of the others.
        for (const name of [
            RegExp.escape(label('home.cta_cv')),
            'LinkedIn',
            RegExp.escape(label('nav.home')),
            /GitHub/,
            /Български/,
            RegExp.escape(label(`js.theme_switcher.themes.${otherTheme}.label`)),
        ]) {
            expect(seen).toContainEqual(expect.stringMatching(name));
        }
    });
}

test('on a phone, the panel of the menu does not cut the rings it holds', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/fr/', 'steampunk');

    const { seen, faults } = await walkTheRings(page);

    expect(faults).toEqual([]);
    expect(seen).toContainEqual(expect.stringMatching(/Български/));
});

test.describe('the login form, on a screen of double density', () => {
    test.use({ deviceScaleFactor: 2 });

    test('shows its rings, halo included', async ({ page }) => {
        await open(page, '/fr/login', 'sprawl');

        const { seen, faults } = await walkTheRings(page);

        expect(faults).toEqual([]);
        expect(seen).toEqual(expect.arrayContaining(['email', 'remember', `› ${label('auth.login_submit')}`]));
    });
});

test('a ring that is not drawn is reported, on each of the four sides', async ({ page }) => {
    // The other tests expect no fault: a walk that looked nowhere would please them all.
    await open(page, '/fr/login', 'steampunk');
    await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(':focus-visible { outline-style: none !important; }');
        document.adoptedStyleSheets = [sheet];
    });

    const { faults } = await walkTheRings(page);

    expect(faults).toEqual(
        expect.arrayContaining(['top', 'bottom', 'left', 'right'].map((side) => `email, ${side}: no ring`)),
    );
});

test.describe('the administration', () => {
    test.use({ adminSession: ADMIN_FOCUS_SESSION });

    test('the homepage editor shows the ring of its fields and of its small buttons', async ({ page }) => {
        await open(page, '/fr/admin/homepage', 'neon-noir');
        await expect(page.getByRole('button', { name: label('js.skills_editor.add_category') })).toBeVisible();

        // The header is the public pages', measured on the homepage.
        const { seen, faults } = await walkTheRings(page, 'main');

        expect(faults).toEqual([]);
        expect(seen).toEqual(expect.arrayContaining(['tagline[fr]', '⠿', label('admin.homepage_save')]));
    });

    test('a card lights up under the keyboard as it does under the pointer', async ({ page }) => {
        await open(page, '/fr/admin', 'sprawl');
        const card = page.getByRole('main').getByRole('link', { name: label('admin.identity_nav') });
        const border = () => card.evaluate((element) => getComputedStyle(element).borderTopColor);
        const resting = await border();

        await card.hover();
        await expect.poll(border).not.toBe(resting);
        await page.waitForFunction(() => document.getAnimations().length === 0);
        const hovered = await border();

        await page.mouse.move(0, 0);
        await expect.poll(border).toBe(resting);

        await card.focus();
        await expect.poll(border).toBe(hovered);
    });
});

test('the Tab key draws a ring that was not there, and moves it along', async ({ page }) => {
    await open(page, '/fr/', 'sprawl');
    const logo = page.getByRole('banner').getByRole('link', { name: 'Cardascia IT' });
    const next = mainNavigation(page).getByRole('link', { name: label('nav.home') });
    const ring = (element) => element.evaluate((node) => getComputedStyle(node).outlineStyle);
    // First, the way to the content.
    await page.keyboard.press('Tab');
    expect(await ring(logo)).toBe('none');

    await page.keyboard.press('Tab');
    expect(await ring(logo)).toBe('solid');

    await page.keyboard.press('Tab');
    expect(await ring(logo)).toBe('none');
    expect(await ring(next)).toBe('solid');
});

test('a click leaves no ring on a button: only the keyboard asks for one', async ({ page }) => {
    await open(page, '/fr/', 'sprawl');
    const toggle = motionSwitch(page);

    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(await toggle.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('none');
});
