<script setup>
/**
 * The switch that stops the site's animations, offered to every visitor (LUMN-11, WCAG 2.2.2).
 * Glue only: the rule — a choice wins, both ways; without one, the system's preference — and what
 * can change the state under the page are utils/motion.js; the stylesheet applies the rule by
 * itself. This island shows the state and records a choice.
 *
 * A toggle button: its name says what it controls and never changes; `aria-pressed` says whether
 * animations run. The visible state is a repetition for sighted visitors, hidden from screen readers.
 */
import { onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import SaidText from './SaidText.vue';
import { chooseMotion, pageMotion, toggledMotion, watchMotion } from '../utils/motion.js';

const { t } = useI18n();

const motion = ref(pageMotion(window));
let stopWatching = null;

function toggle() {
    motion.value = chooseMotion(toggledMotion(motion.value), {
        root: document.documentElement,
        storage: () => window.localStorage,
    });
}

onMounted(() => {
    stopWatching = watchMotion({
        view: window,
        root: document.documentElement,
        onChange: (next) => {
            motion.value = next;
        },
    });
});

onUnmounted(() => stopWatching?.());
</script>

<template>
    <button
        type="button"
        class="btn btn-ghost btn-sm gap-0 font-mono text-xs tracking-widest uppercase"
        :aria-pressed="motion === 'on' ? 'true' : 'false'"
        data-motion-toggle
        @click="toggle"
    >
        <span class="text-primary" aria-hidden="true" data-a11y-role="decorative">{{
            motion === 'on' ? '▶' : '■'
        }}</span>
        <!-- In words where there is room: not on a phone, nor where the bar has just unfolded (LUMN-174).
             The space goes with the words: a gap would stay beside the name, which is always there. -->
        <SaidText
            class="hidden sm:inline lg:hidden xl:inline ml-1 text-base-content/70"
            :text="t('motion_toggle.label')"
        />
        <span class="hidden sm:inline lg:hidden xl:inline ml-1 text-base-content/70" aria-hidden="true">{{
            motion === 'on' ? t('motion_toggle.on') : t('motion_toggle.off')
        }}</span>
    </button>
</template>
