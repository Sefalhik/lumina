import { test, expect } from '../helpers/test.js';
import { label } from '../helpers/labels.js';
import { ADMIN_EXPERIENCES_SESSION } from '../helpers/auth.js';

/**
 * The CV timeline, driven through the real admin screens.
 *
 * Serial: every test here submits a form, and flash messages are consumed by the
 * next page load on the same server-side session regardless of browser context.
 */
test.describe.configure({ mode: 'serial' });

test.use({ adminSession: ADMIN_EXPERIENCES_SESSION });

/**
 * Values must not collide with anything else rendered on the page — the seeded
 * row, the footer, the home page fallbacks. A realistic value is comfortable to
 * read and dangerous to assert on.
 */
const EMPLOYER = 'Playwright Holdings';
const JOB_TITLE = 'Distinguished Operator';

/**
 * The seeded row (E2eExperienceSeeder) is what gives the axe-core scan of /cv
 * real timeline markup to inspect. Deleting it would leave the scan looking at
 * the empty state — green, and checking nothing.
 */
const SEEDED_EMPLOYER = 'E2E Test Employer';

async function fillForm(page, { employer, jobTitle, startedAt, endedAt = '' }) {
    await page.locator('#employer').fill(employer);
    await page.locator('#job_title').fill(jobTitle);
    await page.locator('#started_at').fill(startedAt);
    await page.locator('#ended_at').fill(endedAt);
}

const save = (page) => page.getByRole('button', { name: label('admin.experience_save') }).click();

test('the list is reachable from the dashboard', async ({ page }) => {
    await page.goto('/fr/admin');
    await page.getByRole('link', { name: label('admin.experience_nav') }).click();

    await expect(page).toHaveURL(/\/fr\/admin\/experiences$/);
});

test('creating an experience publishes it on the CV page', async ({ page }) => {
    await page.goto('/fr/admin/experiences/create');

    await fillForm(page, {
        employer: EMPLOYER,
        jobTitle: JOB_TITLE,
        startedAt: '2022-06-01',
    });
    await page.locator('#description').fill('Pilotage de la suite de bout en bout.');

    await save(page);
    await page.waitForURL('**/fr/admin/experiences');

    await expect(page.getByText(label('admin.experience_created'))).toBeVisible();
    await expect(page.getByText(EMPLOYER)).toBeVisible();

    // The point of the whole ticket: it reaches the public page.
    await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
    await page.goto('/fr/cv');

    await expect(page.getByText(JOB_TITLE)).toBeVisible();
    await expect(page.getByText('Pilotage de la suite de bout en bout.')).toBeVisible();
});

test('the position just created was given an identifier, which the form explains', async ({ page }) => {
    await page.goto('/fr/admin/experiences');
    await page
        .getByRole('listitem')
        .filter({ hasText: JOB_TITLE })
        .getByRole('link', { name: label('admin.experience_edit_heading') })
        .click();

    const slug = page.getByRole('textbox', { name: label('admin.experience_field_slug') });
    await expect(slug).toHaveValue('playwright-holdings-2022');
    await expect(slug).toHaveAccessibleDescription(label('admin.experience_hint_slug'));
});

test('an open-ended position is shown as current', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
    await page.goto('/fr/cv');

    // Scoped to the list item so the assertion cannot be satisfied by another
    // position's badge.
    const entry = page.getByRole('listitem').filter({ hasText: JOB_TITLE });

    await expect(entry).toContainText(label('cv.current_badge'));
    await expect(entry.getByText(`06/2022 — ${label('cv.period_present')}`, { exact: true })).toBeVisible();
});

test('setting an end date removes the current marker', async ({ page }) => {
    await page.goto('/fr/admin/experiences');
    await page
        .getByRole('listitem')
        .filter({ hasText: EMPLOYER })
        .getByRole('link', { name: label('admin.experience_edit_heading') })
        .click();

    await page.locator('#ended_at').fill('2024-03-31');
    await save(page);
    await page.waitForURL('**/fr/admin/experiences');

    await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
    await page.goto('/fr/cv');

    const entry = page.getByRole('listitem').filter({ hasText: JOB_TITLE });

    await expect(entry).toBeVisible();
    await expect(entry.getByText(label('cv.current_badge'))).toHaveCount(0);
});

test('a server-side rejection is shown to the user', async ({ page }) => {
    await page.goto('/fr/admin/experiences/create');

    // The browser accepts both dates; only the server knows the order is wrong.
    await fillForm(page, {
        employer: EMPLOYER,
        jobTitle: JOB_TITLE,
        startedAt: '2024-04-01',
        endedAt: '2023-01-01',
    });

    await save(page);

    await expect(page.getByText(label('admin.experience_end_before_start'))).toBeVisible();
});

test('deleting an experience removes it from the CV page', async ({ page }) => {
    await page.goto('/fr/admin/experiences');

    await page
        .getByRole('listitem')
        .filter({ hasText: EMPLOYER })
        .getByRole('button', { name: label('admin.experience_delete') })
        .click();

    await page.waitForURL('**/fr/admin/experiences');
    await expect(page.getByText(label('admin.experience_deleted'))).toBeVisible();

    // The seeded row stays: it is what the axe-core scan of /cv inspects.
    await expect(page.getByText(SEEDED_EMPLOYER)).toBeVisible();

    await page.addInitScript(() => sessionStorage.setItem('boot_sequence_played', '1'));
    await page.goto('/fr/cv');

    await expect(page.getByText(JOB_TITLE)).toHaveCount(0);
    await expect(page.getByText('E2E Test Position')).toBeVisible();
});
