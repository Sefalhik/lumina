<script setup>
/**
 * A menu of the header drawn by an island: the button, and the panel it opens. Glue only: when it opens and closes is
 * utils/disclosure.js, as for the menus Blade draws.
 */
import { onMounted, onUnmounted, useTemplateRef } from 'vue';
import { openOnDemand } from '../utils/disclosure.js';

const { panelId, panelClass } = defineProps({
    panelId: { type: String, required: true },
    /** Its width where it hangs under its button: on a phone it is as wide as the menu around it. */
    panelClass: { type: String, required: true },
});

const root = useTemplateRef('root');
let stop = null;

onMounted(() => {
    stop = openOnDemand({ root: root.value, doc: document });
});

onUnmounted(() => stop?.());
</script>

<template>
    <div ref="root" data-disclosure class="dropdown dropdown-end max-lg:w-full">
        <button
            type="button"
            class="btn btn-ghost btn-sm gap-1.5 font-mono text-xs tracking-widest uppercase max-lg:w-full max-lg:justify-start"
        >
            <slot name="button" />
            <svg class="w-3 h-3 opacity-50 shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                <path
                    fill-rule="evenodd"
                    d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                    clip-rule="evenodd"
                />
            </svg>
        </button>

        <div
            :id="panelId"
            :class="panelClass"
            class="dropdown-content z-50 bg-base-200 border border-primary/30 max-lg:static max-lg:w-full mt-2 shadow-lg"
        >
            <slot />
        </div>
    </div>
</template>
