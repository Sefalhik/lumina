<script setup>
/**
 * A text the eye and the ear do not get alike (LUMN-254): the twin of `<x-said>`, for the islands. Drawn, and hidden
 * from a screen reader; said, and neither seen nor copied by anybody. Its class and attributes go to the one that is drawn.
 */
const { text, as = undefined } = defineProps({
    /** What is drawn. */
    text: { type: String, required: true },
    /** What is said instead, when it is not the same words. */
    as: { type: String, default: undefined },
});
</script>

<template>
    <span v-bind="$attrs" aria-hidden="true">{{ text }}</span><span class="sr-only said">{{ as ?? text }}</span>
</template>
