import { createI18n as vueCreateI18n } from 'vue-i18n';

/** The language every text is written in first, and the one a page falls back on. */
const SOURCE_LOCALE = 'fr';

/** One loader per language: a page downloads its own, not the 24 of them (LUMN-126). */
const loaders = Object.fromEntries(
    Object.entries(import.meta.glob('../i18n/*.json', { import: 'default' })).map(([path, load]) => [
        path.match(/\/(\w+)\.json$/)[1],
        load,
    ]),
);

/**
 * The texts of the islands in the language of the page — French when the page's language has no
 * file, or when its file cannot be had: islands in French serve the visitor better than no theme,
 * language or motion switch at all.
 *
 * French is not downloaded beside another language. i18n/__tests__/locales.test.js holds every file
 * to exactly the keys of French, so it would never be read.
 *
 * @param {string} lang  the `lang` of <html>, with or without a region
 * @param {Record<string, () => Promise<object>>} [files]
 * @returns {Promise<{ locale: string, messages: Record<string, object> }>}
 */
export async function loadTranslations(lang, files = loaders) {
    const [language] = lang.split('-');
    const locale = Object.hasOwn(files, language) ? language : SOURCE_LOCALE;
    try {
        return { locale, messages: { [locale]: await files[locale]() } };
    } catch (failure) {
        if (locale === SOURCE_LOCALE) throw failure;
        return loadTranslations(SOURCE_LOCALE, files);
    }
}

/**
 * The i18n plugin of one island.
 *
 * @param {{ locale: string, messages: Record<string, object> }} translations  from loadTranslations()
 */
export function createI18n({ locale, messages }) {
    return vueCreateI18n({ legacy: false, locale, messages });
}
