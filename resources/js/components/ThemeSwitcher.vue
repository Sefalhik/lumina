<script setup>
/**
 * The theme switcher. Glue only (LUMN-124): choosing, persisting and following other tabs are
 * utils/theme.js. The theme shown is read on <html>, where the anti-FOUC script put it — never from
 * storage, which may refuse to be read.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import SaidText from './SaidText.vue';
import { chooseTheme, currentTheme, THEMES, watchTheme } from '../utils/theme.js';

const { t } = useI18n();

const themeIds = THEMES;

const current = ref(currentTheme(document.documentElement));
let stopWatching = null;

function apply(id) {
    current.value = chooseTheme(id, { storage: () => window.localStorage });
}

onMounted(() => {
    stopWatching = watchTheme({
        view: window,
        onChange: (id) => {
            current.value = id;
        },
    });
});

onUnmounted(() => stopWatching?.());
</script>

<template>
    <div class="dropdown dropdown-end max-lg:w-full">
        <button
            tabindex="0"
            class="btn btn-ghost btn-sm gap-1 font-mono text-xs tracking-widest uppercase max-lg:w-full max-lg:justify-start"
            aria-haspopup="listbox"
        >
            <!-- A drawing, not a letter: axe has no contrast for it, and the button says its name. -->
            <span class="text-primary" aria-hidden="true" data-a11y-role="decorative">{{
                themeIds.find((t) => t.id === current)?.icon
            }}</span>
            <!-- What it shows, then what it does (WCAG 2.5.3), as the language switcher. -->
            <SaidText
                class="text-base-content/70"
                :text="t('theme_switcher.label')"
                :as="`${t('theme_switcher.label')}, ${t('theme_switcher.aria_label')}`"
            />
            <svg class="w-3 h-3 opacity-50" fill="currentColor" viewBox="0 0 20 20">
                <path
                    fill-rule="evenodd"
                    d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                    clip-rule="evenodd"
                />
            </svg>
        </button>

        <ul
            tabindex="0"
            role="listbox"
            :aria-label="t('theme_switcher.current_aria', { theme: current })"
            class="dropdown-content menu bg-base-200 border border-primary/30 w-44 max-lg:static max-lg:w-full mt-2 p-1 gap-0.5"
        >
            <li v-for="theme in themeIds" :key="theme.id" role="option" :aria-selected="current === theme.id">
                <button
                    class="flex items-center gap-3 w-full text-left font-mono text-xs tracking-wider px-3 py-2 transition-colors"
                    :class="
                        current === theme.id
                            ? 'text-primary bg-primary/10'
                            : 'text-base-content/70 hover:text-primary hover:bg-primary/5'
                    "
                    @click="apply(theme.id)"
                >
                    <span class="text-base leading-none">{{ theme.icon }}</span>
                    <span class="flex flex-col">
                        <SaidText class="uppercase" :text="t(`theme_switcher.themes.${theme.id}.label`)" />
                        <span class="opacity-50 normal-case text-[10px]">{{
                            t(`theme_switcher.themes.${theme.id}.hint`)
                        }}</span>
                    </span>
                    <span v-if="current === theme.id" class="ml-auto text-primary text-xs">✓</span>
                </button>
            </li>
        </ul>
    </div>
</template>
