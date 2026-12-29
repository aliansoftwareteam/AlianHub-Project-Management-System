<template>
    <fieldset class="rin" :disabled="disabled">
        <legend class="rin__legend">{{ $t('Marketplace.review_your_rating') }}</legend>
        <label v-for="n in 5" :key="n" class="rin__star" :class="{ 'is-on': n <= (hovered || modelValue) }" @mouseenter="hovered = n" @mouseleave="hovered = 0">
            <input type="radio" class="rin__input" :name="name" :value="n" :checked="n === modelValue" :data-test="`rating-input-${n}`" @change="$emit('update:modelValue', n)" />
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path :d="STAR_PATH" /></svg>
            <span class="rin__label">{{ $t('Marketplace.rating_one', { n }, n) }}</span>
        </label>
    </fieldset>
</template>

<script setup>
import { ref } from 'vue';
import { STAR_PATH } from './rating';

defineProps({
    modelValue: { type: Number, default: 0 },
    name: { type: String, default: 'plugin-rating' },
    disabled: { type: Boolean, default: false },
});
defineEmits(['update:modelValue']);

const hovered = ref(0);
</script>

<style scoped>
.rin { display: inline-flex; align-items: center; min-width: 0; margin: 0; padding: 0; border: 0; }
.rin__legend { float: left; margin-right: 10px; padding: 0; font-size: 13px; font-weight: 500; color: var(--ink); line-height: 32px; }
.rin__star { position: relative; display: inline-flex; padding: 3px; border-radius: 6px; color: var(--border); cursor: pointer; }
.rin__star.is-on { color: var(--warn); }
.rin__star svg { fill: currentColor; }
.rin__star:focus-within { box-shadow: var(--focus); }
.rin__input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
.rin__label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
