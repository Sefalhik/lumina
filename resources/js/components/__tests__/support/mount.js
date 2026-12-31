// Mounts an island as app.js does: with the texts of one language (LUMN-244). Each suite had its own copy.
import { mount } from '@vue/test-utils';
import { createI18n, loadTranslations } from '../../../utils/i18n.js';

/**
 * @param {import('vue').Component} component
 * @param {string} [locale]
 * @returns {Promise<(options?: object) => import('@vue/test-utils').VueWrapper>}
 */
export async function mounterOf(component, locale = 'fr') {
    const translations = await loadTranslations(locale);
    return (options = {}) => mount(component, { global: { plugins: [createI18n(translations)] }, ...options });
}

/**
 * What a button shows, its ornaments aside, and the name it is announced by. Computed as a browser does for a button that
 * takes its name from its content: an `aria-label` would replace it whole.
 *
 * @param {Element} button
 * @returns {{ shown: string, name: string }}
 */
export function textsOf(button) {
    const without = (selector) => {
        const copy = button.cloneNode(true);
        copy.querySelectorAll(selector).forEach((element) => element.remove());
        return copy.textContent.trim();
    };
    return {
        shown: without('.sr-only, [data-a11y-role="decorative"]'),
        name: button.getAttribute('aria-label') ?? without('[aria-hidden="true"]'),
    };
}
