<script setup>
/**
 * A text the eye and the ear do not get alike (LUMN-254): the twin of `<x-said>`, for the islands. Drawn, and hidden
 * from a screen reader; said, and neither seen nor copied by anybody. Its class and attributes go to the one that is drawn.
 */
defineOptions({ inheritAttrs: false });

const { text, as = undefined } = defineProps({
    /** What is drawn. */
    text: { type: String, required: true },
    /** What is said instead, when it is not the same words. Nothing in it is a text forgotten, not silence. */
    as: { type: String, default: undefined },
});
</script>

<template>
    <span class="two-texts"
        ><span v-bind="$attrs" aria-hidden="true">{{ text }}</span
        ><span class="sr-only said">{{ as?.trim() ? as : text }}</span></span
    >
</template>
