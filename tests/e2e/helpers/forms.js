import { everyText, label } from './labels.js';

/**
 * The forms of the administration, filled as a visitor fills them: each field by the label beside it (LUMN-109).
 */

/** What the key of a label begins with, form by form. */
export const HOMEPAGE = 'admin.homepage_field_';
export const IDENTITY = 'admin.identity_field_';
export const EXPERIENCE = 'admin.experience_field_';

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} form one of the three above
 * @param {string} name what the key of its label ends with
 * @returns {import('@playwright/test').Locator}
 */
export const field = (page, form, name) => page.getByLabel(label(`${form}${name}`));

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} form
 * @param {Record<string, string>} values by field, in the order they are typed
 */
export async function fill(page, form, values) {
    for (const [name, value] of Object.entries(values)) await field(page, form, name).fill(value);
}

/**
 * What the form of the homepage answers to a field left empty. It names it in words, when the site has them: the skills
 * have none, and show as « skills.fr » (seen on 2027-01-01).
 *
 * @param {string} name of the field
 * @returns {string}
 */
export function isRequired(name) {
    const attribute = everyText('fr').get(`validation.attributes.${name}.fr`) ?? `${name}.fr`;
    return label('validation.required', 'fr', { attribute });
}
