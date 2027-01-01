import { createApp } from 'vue';
import DeadChannel from './components/DeadChannel.vue';
import LanguageSwitcher from './components/LanguageSwitcher.vue';
import MotionToggle from './components/MotionToggle.vue';
import ThemeSwitcher from './components/ThemeSwitcher.vue';
import { bootSequencePlays } from './utils/boot-gate.js';
import { openOnDemand } from './utils/disclosure.js';
import { createI18n, loadTranslations } from './utils/i18n.js';
import { mountIslands } from './utils/islands.js';
import { pageMotion } from './utils/motion.js';
import { followSections } from './utils/section-spy.js';

// What every page downloads is what this file imports at the top: an island that few pages or few
// visits need is imported from its `load`. scripts/__tests__/javascript-build.test.js holds both.
const islands = [
    {
        id: 'boot-sequence',
        when: () => bootSequencePlays({ storage: () => window.sessionStorage, motion: () => pageMotion(window) }),
        load: async () => (await import('./components/BootSequence.vue')).default,
    },
    { id: 'dead-channel', load: () => DeadChannel },
    { id: 'language-switcher', load: () => LanguageSwitcher },
    { id: 'motion-toggle', load: () => MotionToggle },
    { id: 'theme-switcher', load: () => ThemeSwitcher },
    {
        id: 'skills-editor',
        load: async () => (await import('./components/admin/SkillsEditor.vue')).default,
        props: ({ initialSkills, icons }) => ({ initialSkills, icons: JSON.parse(icons) }),
    },
];

const translations = loadTranslations(document.documentElement.lang);

mountIslands({
    doc: document,
    islands,
    mount: async (component, props, el) => {
        createApp(component, props)
            .use(createI18n(await translations))
            .mount(el);
    },
});

// The menus Blade renders; those of the islands see to it themselves, and are not there yet.
document.querySelectorAll('[data-disclosure]').forEach((root) => openOnDemand({ root, doc: document }));

// Contents rendered by Blade: the section being read is marked as the page scrolls
document.querySelectorAll('[data-section-spy]').forEach((nav) => {
    followSections({ view: window, doc: document, nav });
});
