import { test, expect } from './helpers/test.js';
import { label } from './helpers/labels.js';
import { ADMIN_IDENTITY_SESSION } from './helpers/auth.js';

/**
 * Site identity, end to end: the admin form that writes it and the footer that
 * renders it.
 *
 * Both live in ONE file, in serial mode, on purpose. The form specs mutate the
 * single identity row, and that row feeds the footer of every page — split
 * across two files, Playwright would run them in parallel and they would read
 * each other's half-written state.
 *
 * The identity itself is seeded in global-setup.js, which also makes the
 * axe-core scan cover these links on all three themes.
 */

test.describe.configure({ mode: 'serial' });

const NETWORKS = ['GitHub', 'LinkedIn', 'Mastodon'];

// ─── Public footer ───────────────────────────────────────────────────────────

test.describe('Footer — site identity', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        await page.goto('/fr/');
    });

    const contactNav = (page) => page.getByRole('navigation', { name: label('footer.contact_label') });

    test('every seeded network is linked', async ({ page }) => {
        for (const network of NETWORKS) {
            await expect(
                contactNav(page).getByRole('link', { name: new RegExp(network, 'i') }),
            ).toHaveCount(1);
        }
    });

    test('social links carry rel="me" so Mastodon can verify the site', async ({ page }) => {
        const mastodon = contactNav(page).getByRole('link', { name: /Mastodon/i });

        await expect(mastodon).toHaveAttribute('href', 'https://mastodon.social/@example');
        await expect(mastodon).toHaveAttribute('rel', /\bme\b/);
        await expect(mastodon).toHaveAttribute('target', '_blank');
    });

    test('external links do not leak the opener', async ({ page }) => {
        for (const network of NETWORKS) {
            await expect(
                contactNav(page).getByRole('link', { name: new RegExp(network, 'i') }),
            ).toHaveAttribute('rel', /noopener/);
        }
    });

    test('the contact address is a plain mailto link', async ({ page }) => {
        // Deliberate: obfuscation is defeated by headless scrapers anyway, and
        // a dedicated address on the domain is replaceable if it gets flooded.
        await expect(contactNav(page).getByRole('link', { name: /example\.test/i })).toHaveAttribute(
            'href',
            'mailto:contact@example.test',
        );
    });

    test('each link exposes an accessible name', async ({ page }) => {
        // The menu indices must never end up in the accessible name, and the text shown must (LUMN-244).
        const links = contactNav(page).getByRole('link');
        const names = [
            ...NETWORKS.map((network) => label('footer.social_aria', 'fr', { network })),
            // Browsers do not agree on the space between two pieces of a name.
            new RegExp(
                [label('footer.contact_label'), label('footer.email_aria', 'fr', { email: 'contact@example.test' })]
                    .map((piece) => RegExp.escape(piece))
                    .join(' ?, '),
            ),
        ];
        const count = await links.count();

        expect(count).toBe(names.length);

        for (let i = 0; i < count; i++) {
            await expect(links.nth(i)).toHaveAccessibleName(names[i]);
        }
    });

    test('the identity line shows name and job title', async ({ page }) => {
        const footer = page.locator('footer');

        await expect(footer).toContainText('E2E Test Identity');
        await expect(footer).toContainText('Lead Developer');
    });
});

// ─── Homepage hero ───────────────────────────────────────────────────────────

// The hero offers the LinkedIn and Mastodon profiles beside the CV. It reads the
// identity row too, which is why these tests live in this serial file and not in
// homepage.spec.js: there, they would run while the admin specs below rewrite the row.
test.describe('Homepage hero — profile links', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        await page.goto('/fr/');
    });

    const hero = (page) => page.locator('#hero-profiles');

    test('both profiles are visible without scrolling', async ({ page }) => {
        const viewport = page.viewportSize();
        expect(viewport).not.toBeNull();

        for (const name of [/LinkedIn/, /Mastodon/]) {
            // Scoped to the hero: the footer carries the same two links, far
            // below the fold, and a page-wide locator could match either.
            const link = hero(page).getByRole('link', { name });

            await expect(link).toBeVisible();

            const box = await link.boundingBox();
            expect(box).not.toBeNull();

            // toBeVisible() is true for an element 3000px down the page. What
            // matters is where its bottom edge sits relative to the fold.
            expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        }

        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('the hero links what the admin saved, and nothing else', async ({ page }) => {
        await expect(hero(page).getByRole('link')).toHaveCount(2);
        await expect(hero(page).getByRole('link', { name: /Mastodon/ })).toHaveAttribute(
            'href',
            'https://mastodon.social/@example',
        );
        await expect(hero(page).getByRole('link', { name: /LinkedIn/ })).toHaveAttribute(
            'href',
            'https://www.linkedin.com/in/example/',
        );
    });
});

// ─── Admin form ──────────────────────────────────────────────────────────────

test.describe('Admin — site identity form', () => {
    test.use({ adminSession: ADMIN_IDENTITY_SESSION });

    /** The page it comes back to has the address of the form. */
    async function save(page) {
        await page.getByRole('button', { name: label('admin.identity_save') }).click();
        await page.waitForURL('**/fr/admin/identity');
    }

    let original;

    test.beforeAll(async ({ request }) => {
        original = await (await request.get('/e2e/site-identity')).json();
    });

    test.afterEach(async ({ request }) => {
        // Restore after EVERY test, not just at the end: this row drives the
        // footer of the whole site, so it must not stay modified any longer
        // than the test that changed it.
        expect((await request.post('/e2e/site-identity', { data: original })).ok()).toBe(true);
    });

    test.beforeEach(async ({ page }) => {
        await page.goto('/fr/admin/identity');
    });

    test('the dashboard links to the identity editor', async ({ page }) => {
        await page.goto('/fr/admin');
        await page.getByRole('link', { name: label('admin.identity_nav') }).click();

        await expect(page).toHaveURL(/\/fr\/admin\/identity$/);
    });

    test('shows every field of the form', async ({ page }) => {
        for (const id of [
            '#full_name',
            '#job_title',
            '#contact_email',
            '#github_url',
            '#linkedin_url',
            '#mastodon_url',
        ]) {
            await expect(page.locator(id)).toBeVisible();
        }
    });

    test('a valid save shows the success flash', async ({ page }) => {
        await page.locator('#full_name').fill('Laurent Bernard-Cardascia');
        await page.locator('#job_title').fill('Tech Lead');
        await page.locator('#github_url').fill('https://github.com/Sefalhik');

        await save(page);

        await expect(page.getByText(label('admin.identity_saved'))).toBeVisible();
    });

    test('a server-side rejection is actually shown to the user', async ({ page }) => {
        // This URL is valid to the browser, so type="url" lets it through and
        // the request reaches the server. It is the only way to prove the
        // server's own messages are reachable at all — a Feature test asserting
        // on the session could never catch a template that forgot to render them.
        await page.locator('#github_url').fill('https://www.linkedin.com/in/someone/');

        await save(page);

        await expect(page.getByText(label('admin.identity_url_wrong_host', 'fr', { host: 'github.com' }))).toBeVisible();
    });

    test('a rejected submission keeps what the user typed', async ({ page }) => {
        // Losing a form's contents on a validation error is the classic way to
        // make people give up.
        await page.locator('#full_name').fill('Laurent Bernard-Cardascia');
        await page.locator('#github_url').fill('https://github.com/');

        await save(page);

        await expect(page.locator('#full_name')).toHaveValue('Laurent Bernard-Cardascia');
        await expect(page.locator('#github_url')).toHaveValue('https://github.com/');
    });

    test('saving from the admin updates the public footer', async ({ page }) => {
        // The whole chain in one test: form → database → every public page.
        // Nothing else covers it end to end.
        await page.locator('#full_name').fill('Identité Modifiée');
        await page.locator('#mastodon_url').fill('https://piaille.fr/@quelquun');

        await save(page);

        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        await page.goto('/fr/');

        const footer = page.locator('footer');
        await expect(footer).toContainText('Identité Modifiée');
        await expect(
            footer.getByRole('link', { name: /Mastodon/i }),
        ).toHaveAttribute('href', 'https://piaille.fr/@quelquun');
    });

    test('clearing a field removes it from the footer and the hero', async ({ page }) => {
        await page.locator('#mastodon_url').fill('');

        await save(page);

        await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
        await page.goto('/fr/');

        await expect(
            page.locator('footer').getByRole('link', { name: /Mastodon/i }),
        ).toHaveCount(0);
        await expect(page.locator('#hero-profiles').getByRole('link', { name: /Mastodon/i })).toHaveCount(0);
        await expect(page.locator('#hero-profiles').getByRole('link', { name: /LinkedIn/i })).toHaveCount(1);
    });
});
