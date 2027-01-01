<script setup>
/**
 * The theme switcher. Glue only (LUMN-124): choosing, persisting and following other tabs are
 * utils/theme.js. The theme shown is read on <html>, where the anti-FOUC script put it — never from
 * storage, which may refuse to be read.
 */
import { ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import HeaderDropdown from './HeaderDropdown.vue';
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
    <HeaderDropdown panel-id="themes" panel-class="lg:w-44">
        <template #button>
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
        </template>

        <ul :aria-label="t('theme_switcher.aria_label')" class="menu w-full p-1 gap-0.5">
            <li v-for="theme in themeIds" :key="theme.id">
                <button
                    type="button"
                    :aria-current="current === theme.id ? 'true' : undefined"
                    class="flex items-center gap-3 w-full text-left font-mono text-xs tracking-wider px-3 py-2 transition-colors"
                    :class="
                        current === theme.id
                            ? 'text-primary bg-primary/10'
                            : 'text-base-content/70 hover:text-primary hover:bg-primary/5'
                    "
                    @click="apply(theme.id)"
                >
                    <span class="text-base leading-none" aria-hidden="true" data-a11y-role="decorative">{{
                        theme.icon
                    }}</span>
                    <span class="flex flex-col">
                        <SaidText class="uppercase" :text="t(`theme_switcher.themes.${theme.id}.label`)" />
                        <span class="text-base-content/70 normal-case text-[10px]">{{
                            t(`theme_switcher.themes.${theme.id}.hint`)
                        }}</span>
                    </span>
                    <span
                        v-if="current === theme.id"
                        class="ml-auto text-primary text-xs"
                        aria-hidden="true"
                        data-a11y-role="decorative"
                        >✓</span
                    >
                </button>
            </li>
        </ul>
    </HeaderDropdown>
</template>
