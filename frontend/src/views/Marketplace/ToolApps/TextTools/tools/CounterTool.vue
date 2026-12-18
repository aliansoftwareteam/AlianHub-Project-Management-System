<template>
    <div class="tt-body">
        <TextInput v-model="text" :rows="10" />
        <div class="ttc-stats" data-test="text-stats">
            <div v-for="stat in cards" :key="stat.key" class="ttc-stat" :data-test="`stat-${stat.key}`">
                <span class="ttc-value">{{ stat.value }}</span>
                <span class="ttc-name">{{ $t(stat.label) }}</span>
            </div>
        </div>
        <div v-if="common.length" class="tt-field">
            <span class="tt-label">{{ $t('TextTools.top_words') }}</span>
            <div class="tt-chips">
                <span v-for="entry in common" :key="entry.word" class="tt-chip">{{ entry.word }} · {{ entry.count }}</span>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import TextInput from '../TextInput.vue';
import { textStats, topWords } from '../lib/stats';

const { t } = useI18n();
const n = (value) => value.toLocaleString();
const text = ref('');
const stats = computed(() => textStats(text.value));
const common = computed(() => topWords(text.value, 10));

const cards = computed(() => [
    { key: 'words', label: 'TextTools.stat_words', value: n(stats.value.words) },
    { key: 'characters', label: 'TextTools.stat_characters', value: n(stats.value.characters) },
    { key: 'characters_no_spaces', label: 'TextTools.stat_characters_no_spaces', value: n(stats.value.charactersNoSpaces) },
    { key: 'sentences', label: 'TextTools.stat_sentences', value: n(stats.value.sentences) },
    { key: 'paragraphs', label: 'TextTools.stat_paragraphs', value: n(stats.value.paragraphs) },
    { key: 'lines', label: 'TextTools.stat_lines', value: n(stats.value.lines) },
    { key: 'reading', label: 'TextTools.stat_reading', value: t('TextTools.minutes', { n: stats.value.readingMinutes }) },
    { key: 'speaking', label: 'TextTools.stat_speaking', value: t('TextTools.minutes', { n: stats.value.speakingMinutes }) },
]);
</script>

<style scoped>
.ttc-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.ttc-stat { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
.ttc-value { font-size: 22px; font-weight: 700; color: var(--ink); font-variant-numeric: tabular-nums; }
.ttc-name { font-size: 12px; color: var(--ink-2); }
</style>
