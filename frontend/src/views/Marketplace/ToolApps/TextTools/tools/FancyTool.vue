<template>
    <div class="tt-body">
        <TextInput v-model="text" :rows="3" :placeholder="$t('TextTools.fancy_placeholder')" />
        <p class="tt-note">{{ $t('TextTools.fancy_hint') }}</p>
        <ul class="ttf-list" data-test="fancy-list">
            <li v-for="row in rows" :key="row.style" class="ttf-row">
                <span class="ttf-name">{{ $t(`TextTools.fancy_${row.style}`) }}</span>
                <span class="ttf-value" :data-test="`fancy-${row.style}`">{{ row.value }}</span>
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="!row.value" @click="copy(row)">
                    {{ copied === row.style ? $t('ToolApps.copied') : $t('ToolApps.copy') }}
                </button>
            </li>
        </ul>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { copyText } from '../../shared';
import TextInput from '../TextInput.vue';
import { fancyText, FANCY_STYLES } from '../lib/fancy';

const { t } = useI18n();
const text = ref('');
const copied = ref('');
let timer;

const sample = computed(() => text.value || t('TextTools.fancy_sample'));
const rows = computed(() => FANCY_STYLES.map((style) => ({ style, value: fancyText(sample.value, style) })));

async function copy(row) {
    if (!(await copyText(row.value))) return;
    copied.value = row.style;
    clearTimeout(timer);
    timer = setTimeout(() => { copied.value = ''; }, 1500);
}
</script>

<style scoped>
.ttf-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
.ttf-row { display: grid; grid-template-columns: 140px 1fr auto; align-items: center; gap: 12px; padding: 8px 12px; border-bottom: 1px solid var(--hairline); }
.ttf-row:last-child { border-bottom: none; }
.ttf-name { font-size: 12px; color: var(--ink-2); }
.ttf-value { font-size: 16px; color: var(--ink); word-break: break-word; }
@media (max-width: 600px) {
    .ttf-row { grid-template-columns: 1fr auto; }
    .ttf-name { grid-column: 1 / -1; }
}
</style>
