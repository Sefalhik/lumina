<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import HeaderDropdown from './HeaderDropdown.vue';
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
    <HeaderDropdown panel-id="languages" panel-class="lg:w-52">
        <template #button>
            <!-- What it shows, then what it does: a voice says « FR », and the button answers (WCAG 2.5.3). -->
            <span class="text-base leading-none" aria-hidden="true" data-a11y-role="decorative">{{
                currentLocale?.flag
            }}</span>
            <SaidText
                class="text-primary"
                :text="current.toUpperCase()"
                :as="`${current.toUpperCase()}, ${t('language_switcher.aria_label')}`"
            />
        </template>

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

        <ul :aria-label="t('language_switcher.aria_label')" class="max-h-52 max-lg:max-h-64 overflow-y-auto p-1">
            <li v-for="lang in filtered" :key="lang.code">
                <a
                    :href="hrefFor(lang.code)"
                    :hreflang="lang.code"
                    :lang="lang.code"
                    :aria-current="lang.code === current ? 'true' : undefined"
                    class="flex items-center gap-2 px-2 py-1.5 rounded-sm text-xs font-mono tracking-wide transition-colors"
                    :class="
                        lang.code === current
                            ? 'text-primary bg-primary/10'
                            : 'text-base-content/70 hover:text-primary hover:bg-primary/5'
                    "
                    @click="onLocaleClick(lang.code)"
                >
                    <!-- A voice says « emoji » before each flag, and the name is enough. -->
                    <span
                        class="text-sm leading-none w-5 text-center shrink-0"
                        aria-hidden="true"
                        data-a11y-role="decorative"
                        >{{ lang.flag }}</span
                    >
                    <span class="flex-1 truncate">{{ lang.name }}</span>
                    <span
                        v-if="lang.code === current"
                        class="text-primary shrink-0"
                        aria-hidden="true"
                        data-a11y-role="decorative"
                        >✓</span
                    >
                </a>
            </li>
        </ul>

        <!-- Always there, and empty: a screen reader hears what comes into it, not what comes with it. -->
        <div role="status">
            <p v-if="filtered.length === 0" class="px-3 pb-3 text-xs text-base-content/70 font-mono text-center italic">
                {{ t('language_switcher.no_results') }}
            </p>
        </div>
    </HeaderDropdown>
</template>
