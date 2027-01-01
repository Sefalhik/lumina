import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { enableAutoUnmount, flushPromises } from '@vue/test-utils';
import ThemeSwitcher from '../ThemeSwitcher.vue';
import { LOCALES } from '../../utils/language-switcher.js';
import { mounterOf, textsOf } from './support/mount.js';

const mountWithI18n = await mounterOf(ThemeSwitcher);

// Every switcher mounted by a test listens to the window: left mounted, it would answer the next
// test's events.
enableAutoUnmount(afterEach);

describe('ThemeSwitcher', () => {
    let favicon;

    beforeEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');

        favicon = document.createElement('link');
        favicon.id = 'favicon';
        favicon.setAttribute('href', '/favicons/favicon-sprawl.svg');
        document.head.appendChild(favicon);
    });

    afterEach(() => {
        favicon.remove();
    });

    it('defaults to Neon Noir', () => {
        const wrapper = mountWithI18n();
        expect(wrapper.vm.current).toBe('neon-noir');
    });

    it('applies theme, updates data-theme attribute, localStorage and favicon on click', async () => {
        const wrapper = mountWithI18n();

        await wrapper.findAll('li button')[2].trigger('click'); // steampunk

        expect(wrapper.vm.current).toBe('steampunk');
        expect(document.documentElement.getAttribute('data-theme')).toBe('steampunk');
        expect(localStorage.getItem('theme')).toBe('steampunk');
        expect(favicon.getAttribute('href')).toContain('favicon-steampunk.svg');
    });

    it('marks the theme in use, and no other', async () => {
        const wrapper = mountWithI18n();
        const marks = () => wrapper.findAll('li button').map((button) => button.attributes('aria-current'));
        expect(marks()).toEqual(['true', undefined, undefined]);

        await wrapper.findAll('li button')[1].trigger('click');

        expect(marks()).toEqual([undefined, 'true', undefined]);
    });

    it('switches to each theme without error', async () => {
        const wrapper = mountWithI18n();
        const buttons = wrapper.findAll('li button');

        for (const [index, id] of ['neon-noir', 'sprawl', 'steampunk'].entries()) {
            await buttons[index].trigger('click');
            expect(wrapper.vm.current).toBe(id);
            expect(document.documentElement.getAttribute('data-theme')).toBe(id);
        }
    });

    it('shows the theme <html> carries — the anti-FOUC script restored it — not what storage says', async () => {
        document.documentElement.setAttribute('data-theme', 'neon-noir');
        localStorage.setItem('theme', 'steampunk');
        const wrapper = mountWithI18n();
        await flushPromises();
        expect(wrapper.vm.current).toBe('neon-noir');
    });

    it('shows the default when <html> carries a theme the site does not know', async () => {
        document.documentElement.setAttribute('data-theme', 'invalid-theme');
        const wrapper = mountWithI18n();
        await flushPromises();
        expect(wrapper.vm.current).toBe('neon-noir');
    });

    it('follows a theme chosen in another tab, until it goes away', async () => {
        const wrapper = mountWithI18n();
        const fromAnotherTab = (newValue) =>
            window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue, storageArea: localStorage }));

        fromAnotherTab('steampunk');
        await flushPromises();
        expect(wrapper.vm.current).toBe('steampunk');

        wrapper.unmount();
        fromAnotherTab('neon-noir');
        expect(document.documentElement.getAttribute('data-theme')).toBe('steampunk');
    });

    // Whoever commands by voice says what they read (WCAG 2.5.3, LUMN-244). It read "Theme", in every language.
    it.each(LOCALES.map(({ code }) => code))('is named after what it shows, in its language: %s', async (code) => {
        const { default: texts } = await import(`../../i18n/${code}.json`);
        const button = (await mounterOf(ThemeSwitcher, code))().find('button').element;
        const { shown, name } = textsOf(button);

        expect(texts.theme_switcher.label).toBeTruthy();
        expect(shown).toBe(texts.theme_switcher.label);
        expect(name).toBe(`${shown}, ${texts.theme_switcher.aria_label}`);
    });
});
