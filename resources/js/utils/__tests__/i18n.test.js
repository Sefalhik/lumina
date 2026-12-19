import { describe, it, expect, vi } from 'vitest';
import { createI18n, loadTranslations } from '../i18n.js';

/** Stand-ins for the files of languages, so that one can fail to come. */
function files(contents) {
    return Object.fromEntries(Object.entries(contents).map(([locale, load]) => [locale, vi.fn(load)]));
}

const FRENCH = { hello: 'Bonjour' };
const GERMAN = { hello: 'Hallo' };

describe('loadTranslations — the language of the page', () => {
    it.each([
        ['de', 'de'],
        ['fr', 'fr'],
        ['fr-FR', 'fr'],
        ['pt-BR', 'pt'],
    ])('lang="%s" is served in %s', async (lang, locale) => {
        const translations = await loadTranslations(lang);

        expect(translations.locale).toBe(locale);
        expect(Object.keys(translations.messages)).toEqual([locale]);
    });

    it.each([
        ['a language the site does not speak', 'zh'],
        ['no language at all', ''],
        ['a name every object answers to', 'constructor'],
    ])('%s is served in French', async (_, lang) => {
        const translations = await loadTranslations(lang);

        expect(translations.locale).toBe('fr');
        expect(translations.messages.fr.boot.skip).toContain('IGNORER');
    });

    it('asks for its own file and no other, French included', async () => {
        const available = files({ fr: async () => FRENCH, de: async () => GERMAN, it: async () => ({}) });

        expect(await loadTranslations('de', available)).toEqual({ locale: 'de', messages: { de: GERMAN } });

        expect(available.de).toHaveBeenCalledTimes(1);
        expect(available.fr).not.toHaveBeenCalled();
        expect(available.it).not.toHaveBeenCalled();
    });
});

describe('loadTranslations — a file that does not come', () => {
    const lost = async () => {
        throw new TypeError('Failed to fetch dynamically imported module');
    };

    it('French takes over', async () => {
        const available = files({ fr: async () => FRENCH, de: lost });

        expect(await loadTranslations('de', available)).toEqual({ locale: 'fr', messages: { fr: FRENCH } });
    });

    it('without French either, the failure is told, and French asked for once', async () => {
        const available = files({ fr: lost, de: lost });

        await expect(loadTranslations('de', available)).rejects.toThrow('Failed to fetch');
        expect(available.fr).toHaveBeenCalledTimes(1);
    });

    it('a French page has nothing to fall back on: the failure is told', async () => {
        await expect(loadTranslations('fr', files({ fr: lost }))).rejects.toThrow('Failed to fetch');
    });
});

describe('createI18n', () => {
    it('speaks the language that was loaded, through the Composition API', async () => {
        const i18n = createI18n(await loadTranslations('en'));

        expect(i18n.mode).toBe('composition');
        expect(i18n.global.locale.value).toBe('en');
        expect(i18n.global.t('boot.skip')).toContain('SKIP');
    });
});
