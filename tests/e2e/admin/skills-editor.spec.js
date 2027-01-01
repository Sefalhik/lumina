import { test, expect } from '../helpers/test.js';
import { field, fill, HOMEPAGE, isRequired } from '../helpers/forms.js';
import { anyLabel, label } from '../helpers/labels.js';
import { ADMIN_EDITOR_SESSION } from '../helpers/auth.js';

test.describe('Admin — SkillsEditor', () => {
    // Serial mode: saves in later tests accumulate in the DB across the suite.
    test.describe.configure({ mode: 'serial' });
    test.use({ adminSession: ADMIN_EDITOR_SESSION });

    let originalContent;

    test.beforeAll(async ({ request }) => {
        const res = await request.get('/e2e/homepage-content');
        originalContent = await res.json();
    });

    test.beforeEach(async ({ page }) => {
        await page.goto('/fr/admin/homepage');
        // The editor is an island, mounted after the page: categories counted before it is there are none.
        await expect(addCategory(page)).toBeVisible();
    });

    test.afterAll(async ({ request }) => {
        expect((await request.post('/e2e/homepage-content', { data: originalContent })).ok()).toBe(true);
    });

    // ── Helpers ───────────────────────────────────────────────────────────────

    // eslint-disable-next-line playwright/no-raw-locators -- its name is given to a box without a role: no one can find it by it
    const editor = (page) => page.locator('#skills-editor');
    const nameInput = (page, n) =>
        page.getByRole('textbox', { name: label('js.skills_editor.name_aria', 'fr', { n }) });
    const techInput = (page, t, n) =>
        page.getByRole('textbox', { name: label('js.skills_editor.tech_aria', 'fr', { t, n }) });
    const iconSelect = (page, n) =>
        page.getByRole('combobox', { name: label('js.skills_editor.icon_aria', 'fr', { n }) });
    const addCategory = (page) => page.getByRole('button', { name: label('js.skills_editor.add_category') });
    // Each category has an « add a technology » of the same name: the one of the category just added is the last.
    const addTech = (page) =>
        page
            .getByRole('button', { name: label('js.skills_editor.add_tech') })
            // eslint-disable-next-line playwright/no-nth-methods -- the buttons of every category have the same name
            .last();
    const rmCategory = (page, n) =>
        page.getByRole('button', { name: label('js.skills_editor.remove_category', 'fr', { n }) });
    // The same of the remove button: unlike "Technologie {t} de la catégorie {n}" right above, its name carries only the
    // index of the technology. The underlying WCAG 4.1.2 defect is filed separately; this locator only works around it.
    const rmTech = (page, t) =>
        page
            .getByRole('button', { name: label('js.skills_editor.remove_tech', 'fr', { t }) })
            // eslint-disable-next-line playwright/no-nth-methods -- every category has a « remove the technology 1 »
            .last();
    const saveBtn = (page) => page.getByRole('button', { name: label('admin.homepage_save') });
    const successBox = (page) => page.getByText(label('admin.homepage_saved'));

    // Returns the current number of category rows rendered in the editor.
    const catCount = (page) => page.getByRole('button', { name: anyLabel('js.skills_editor.remove_category') }).count();

    /** Every other field of the form, filled: the skills alone are wrong. */
    const fillTheRest = (page) =>
        fill(page, HOMEPAGE, {
            tagline: 'Accroche de test',
            subtitle: 'Sous-titre de test',
            bio: 'Bio de test.',
            meta_description: 'Description SEO de test.',
        });

    // ── Rendering ─────────────────────────────────────────────────────────────

    test('renders the LIST_ header', async ({ page }) => {
        await expect(editor(page)).toContainText('LIST_');
    });

    // ── Categories ────────────────────────────────────────────────────────────

    test('add category button shows a new category row', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await expect(nameInput(page, before + 1)).toBeVisible();
    });

    test('new category name input starts with border-error', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await expect(nameInput(page, before + 1)).toHaveClass(/border-error/);
    });

    test('filling the category name removes border-error', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await expect(nameInput(page, before + 1)).not.toHaveClass(/border-error/);
    });

    test('remove category button removes the row', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await rmCategory(page, before + 1).click();
        await expect(nameInput(page, before + 1)).toBeHidden();
    });

    // ── Techs ─────────────────────────────────────────────────────────────────

    test('add tech button shows a new tech input', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await addTech(page).click();
        await expect(techInput(page, 1, before + 1)).toBeVisible();
    });

    test('new tech input starts with border-error', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await addTech(page).click();
        await expect(techInput(page, 1, before + 1)).toHaveClass(/border-error/);
    });

    test('filling the tech name removes border-error', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await addTech(page).click();
        await techInput(page, 1, before + 1).fill('PHP');
        await expect(techInput(page, 1, before + 1)).not.toHaveClass(/border-error/);
    });

    test('remove tech button removes the tech input', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await addTech(page).click();
        // .last(): the category just added is the final one, and the accessible
        // name alone does not distinguish it from the seeded categories.
        await rmTech(page, 1).click();
        await expect(techInput(page, 1, before + 1)).toBeHidden();
    });

    // ── Line numbers ──────────────────────────────────────────────────────────

    test('categories are numbered with BASIC 10-20 steps', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await addCategory(page).click();
        await expect(editor(page)).toContainText(`${(before + 1) * 10}:`);
        await expect(editor(page)).toContainText(`${(before + 2) * 10}:`);
    });

    // ── Icon selector ─────────────────────────────────────────────────────────

    // The order is what dragging changes, and what is saved: both are read in the field the form sends.
    // eslint-disable-next-line playwright/no-raw-locators -- hidden from everyone: what the form sends
    const submitted = (page) => page.locator('input[name="skills[fr]"]').evaluate((input) => JSON.parse(input.value));

    // The way a hand does it: the list makes room while the pointer travels, so a single jump from
    // one handle to the other — what dragTo() does — is dropped before a tall row has moved.
    async function dragTheSecondBeforeTheFirst(page, handleName) {
        const [first, second] = await page.getByRole('button', { name: handleName }).all();
        await second.hover();
        await page.mouse.down();
        const { x, y, width, height } = await first.boundingBox();
        await page.mouse.move(x + width / 2, y + height / 2, { steps: 20 });
        await page.mouse.up();
    }

    test('a category dragged by its handle changes place, in what is saved too', async ({ page }) => {
        // Both handles on the screen: the rows are tall, and a pointer sent above the window drops nothing.
        await page.setViewportSize({ width: 1280, height: 2000 });
        const before = (await submitted(page)).map(({ name }) => name);
        expect(before.length).toBeGreaterThan(1);

        await dragTheSecondBeforeTheFirst(page, label('js.skills_editor.drag_category'));

        const moved = [before[1], before[0], ...before.slice(2)];
        await expect.poll(async () => (await submitted(page)).map(({ name }) => name)).toEqual(moved);
        await expect(nameInput(page, 1)).toHaveValue(moved[0]);
    });

    test('a technology dragged by its handle changes place, in its category alone', async ({ page }) => {
        const [first, ...others] = await submitted(page);
        expect(first.techs.length).toBeGreaterThan(1);

        await dragTheSecondBeforeTheFirst(page, label('js.skills_editor.drag_tech'));

        const moved = [first.techs[1], first.techs[0], ...first.techs.slice(2)];
        await expect.poll(async () => (await submitted(page))[0].techs).toEqual(moved);
        await expect(techInput(page, 1, 1)).toHaveValue(moved[0]);
        expect((await submitted(page)).slice(1)).toEqual(others);
    });

    test('icon selector allows changing the category icon', async ({ page }) => {
        const before = await catCount(page);
        await addCategory(page).click();
        await iconSelect(page, before + 1).selectOption('◈');
        await expect(iconSelect(page, before + 1)).toHaveValue('◈');
    });

    // ── Server-side validation ────────────────────────────────────────────────

    test('server rejects a category without a name', async ({ page }) => {
        const before = await catCount(page);
        await fillTheRest(page);
        await addCategory(page).click();
        // name intentionally left empty — backend ValidSkillsJson must reject it
        await saveBtn(page).click();
        await expect(
            page.getByText(label('admin.skills_category_name_required', 'fr', { n: before + 1 })),
        ).toBeVisible();
    });

    test('server rejects a tech with an empty name', async ({ page }) => {
        const before = await catCount(page);
        await fillTheRest(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await addTech(page).click();
        // tech value intentionally left empty
        await saveBtn(page).click();
        await expect(
            page.getByText(label('admin.skills_tech_name_required', 'fr', { t: 1, n: before + 1 })),
        ).toBeVisible();
    });

    test('an editor that was not downloaded cannot erase the skills: the save is refused', async ({ page }) => {
        // The editor writes the field the form sends, and comes in a file of its own (LUMN-126): the page can now
        // be there without it. Its texts are kept as typed, and what is stored does not move.
        const stored = async () => (await page.request.get('/e2e/homepage-content')).json();
        const before = await stored();
        await page.route(/\/SkillsEditor[-.][^/]*$/, (route) => route.abort());
        const lost = page.waitForEvent('requestfailed', (request) =>
            /\/SkillsEditor[-.][^/]*\.js$/.test(request.url()),
        );
        await page.goto('/fr/admin/homepage');
        await lost;
        await fillTheRest(page);
        await expect(editor(page)).toBeEmpty();

        await saveBtn(page).click();

        await expect(page.getByText(isRequired('skills'))).toBeVisible();
        await expect(field(page, HOMEPAGE, 'tagline')).toHaveValue('Accroche de test');
        expect(await stored()).toEqual(before);
    });

    // ── Full round-trip ───────────────────────────────────────────────────────

    test('saving a valid category with a tech succeeds', async ({ page }) => {
        const before = await catCount(page);
        await fillTheRest(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Backend');
        await addTech(page).click();
        await techInput(page, 1, before + 1).fill('PHP');

        await saveBtn(page).click();
        await page.waitForURL('**/fr/admin/homepage');

        await expect(successBox(page)).toBeVisible();
    });

    test('saved skills are persisted and reloaded on next visit', async ({ page }) => {
        const before = await catCount(page);
        await fillTheRest(page);
        await addCategory(page).click();
        await nameInput(page, before + 1).fill('Frontend');

        await saveBtn(page).click();
        await page.waitForURL('**/fr/admin/homepage');

        await page.goto('/fr/admin/homepage');
        await expect(nameInput(page, before + 1)).toHaveValue('Frontend');
    });
});
