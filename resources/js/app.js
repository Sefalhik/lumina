import './bootstrap';
import { createApp } from 'vue';
import { createI18n } from './utils/i18n.js';
import BootSequence from './components/BootSequence.vue';
import DeadChannel from './components/DeadChannel.vue';
import LanguageSwitcher from './components/LanguageSwitcher.vue';
import MotionToggle from './components/MotionToggle.vue';
import ThemeSwitcher from './components/ThemeSwitcher.vue';
import { followSections } from './utils/section-spy.js';
import SkillsEditor from './components/admin/SkillsEditor.vue';

const islands = {
    'boot-sequence': BootSequence,
    'dead-channel': DeadChannel,
    'language-switcher': LanguageSwitcher,
    'motion-toggle': MotionToggle,
    'theme-switcher': ThemeSwitcher,
};

Object.entries(islands).forEach(([id, component]) => {
    const el = document.getElementById(id);
    if (el) createApp(component).use(createI18n()).mount(el);
});

// Contents rendered by Blade: the section being read is marked as the page scrolls
document.querySelectorAll('[data-section-spy]').forEach((nav) => {
    followSections({ view: window, doc: document, nav });
});

// Admin islands — mounted with props from data attributes
const skillsEditorEl = document.getElementById('skills-editor');
if (skillsEditorEl) {
    createApp(SkillsEditor, {
        initialSkills: skillsEditorEl.dataset.initialSkills ?? '[]',
        icons: JSON.parse(skillsEditorEl.dataset.icons ?? '[]'),
    })
        .use(createI18n())
        .mount(skillsEditorEl);
}
