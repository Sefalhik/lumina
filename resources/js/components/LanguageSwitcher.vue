<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import SaidText from './SaidText.vue';
import { LOCALES, urlFor, filterLocales, writeLocaleToStorage } from '../utils/language-switcher.js';

const { t, locale } = useI18n();

const filter = ref('');

const filtered = computed(() => filterLocales(LOCALES, filter.value));

const current = computed(() => locale.value);
const currentLocale = computed(() => LOCALES.find((l) => l.code === current.value));

function hrefFor(lang) {
    return urlFor(window.location.pathname, lang, window.location.search);
}

function onLocaleClick(code) {
    writeLocaleToStorage(code);
}

function onStorageChange(event) {
    if (event.key === 'locale' && event.newValue && LOCALES.some((l) => l.code === event.newValue)) {
        window.location.href = hrefFor(event.newValue);
    }
}

onMounted(() => {
    window.addEventListener('storage', onStorageChange);
});

onUnmounted(() => {
    window.removeEventListener('storage', onStorageChange);
});
</script>

<template>
    <div class="dropdown dropdown-end max-lg:w-full">
        <button
            tabindex="0"
            class="btn btn-ghost btn-sm gap-1.5 max-lg:w-full max-lg:justify-start"
            aria-haspopup="listbox"
        >
            <!-- What it shows, then what it does: a voice says « FR », and the button answers (WCAG 2.5.3). -->
            <span class="text-base leading-none" aria-hidden="true" data-a11y-role="decorative">{{
                currentLocale?.flag
            }}</span>
            <SaidText
                class="font-mono text-xs tracking-widest text-primary"
                :text="current.toUpperCase()"
                :as="`${current.toUpperCase()}, ${t('language_switcher.aria_label')}`"
            />
            <svg class="w-3 h-3 opacity-50 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path
                    fill-rule="evenodd"
                    d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                    clip-rule="evenodd"
                />
            </svg>
        </button>

        <div
            tabindex="0"
            class="dropdown-content z-50 bg-base-200 border border-primary/30 w-52 max-lg:static max-lg:w-full mt-2 shadow-lg"
        >
            <div class="p-2 border-b border-primary/10">
                <input
                    v-model="filter"
                    type="search"
                    :placeholder="t('language_switcher.filter_placeholder')"
                    :aria-label="t('language_switcher.filter_aria_label')"
                    class="input input-xs w-full bg-base-300 border-primary/20 focus:border-primary/50 font-mono text-xs"
                    autocomplete="off"
                    spellcheck="false"
                />
            </div>

            <ul role="listbox" :aria-label="t('language_switcher.aria_label')" class="max-h-52 overflow-y-auto p-1">
                <li v-for="lang in filtered" :key="lang.code" role="option" :aria-selected="lang.code === current">
                    <a
                        :href="hrefFor(lang.code)"
                        :hreflang="lang.code"
                        :lang="lang.code"
                        class="flex items-center gap-2 px-2 py-1.5 rounded-sm text-xs font-mono tracking-wide transition-colors"
                        :class="
                            lang.code === current
                                ? 'text-primary bg-primary/10'
                                : 'text-base-content/70 hover:text-primary hover:bg-primary/5'
                        "
                        @click="onLocaleClick(lang.code)"
                    >
                        <span class="text-sm leading-none w-5 text-center shrink-0">{{ lang.flag }}</span>
                        <span class="flex-1 truncate">{{ lang.name }}</span>
                        <span v-if="lang.code === current" class="text-primary shrink-0">✓</span>
                    </a>
                </li>

                <li
                    v-if="filtered.length === 0"
                    class="px-3 py-2 text-xs text-base-content/40 font-mono text-center italic"
                >
                    {{ t('language_switcher.no_results') }}
                </li>
            </ul>
        </div>
    </div>
</template>
