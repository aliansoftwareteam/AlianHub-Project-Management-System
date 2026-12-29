<template>
    <span class="rst" role="img" :aria-label="label" data-test="rating-stars">
        <span class="rst__stars" aria-hidden="true">
            <svg v-for="n in 5" :key="n" class="rst__star" viewBox="0 0 24 24" :width="size" :height="size"><path :d="STAR_PATH" /></svg>
            <span class="rst__fill" :style="{ width: `${filled}%` }">
                <svg v-for="n in 5" :key="n" class="rst__star" viewBox="0 0 24 24" :width="size" :height="size"><path :d="STAR_PATH" /></svg>
            </span>
        </span>
        <span v-if="count !== null" class="rst__text" aria-hidden="true">{{ shown }} ({{ formattedCount }})</span>
    </span>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { languageTagOf } from '@/views/Settings/Language/localePrefs';
import { STAR_PATH } from './rating';

const props = defineProps({
    average: { type: Number, default: 0 },
    /* null for one person's rating, which is a whole number with nothing to count. */
    count: { type: Number, default: null },
    size: { type: Number, default: 14 },
});

const { t, locale } = useI18n();
const number = (value, options) => new Intl.NumberFormat(languageTagOf(locale.value), options).format(value);
const filled = computed(() => Math.min(Math.max(props.average / 5, 0), 1) * 100);
const shown = computed(() => number(props.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const formattedCount = computed(() => number(props.count || 0));
const label = computed(() => (props.count === null
    ? t('Marketplace.rating_one', { n: props.average }, props.average)
    : t('Marketplace.rating_average', { average: shown.value, n: formattedCount.value }, props.count)));
</script>

<style scoped>
.rst { display: inline-flex; align-items: center; gap: 6px; }
.rst__stars { position: relative; display: inline-flex; color: var(--border); }
.rst__fill { position: absolute; inset: 0 auto 0 0; display: inline-flex; overflow: hidden; color: var(--warn); }
.rst__star { flex: none; fill: currentColor; }
.rst__text { font-size: 12px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
</style>
