<template>
    <div class="tob">
        <div class="tob-bar">
            <span v-if="label" class="tob-label">{{ label }}</span>
            <span class="tob-actions">
                <button type="button" class="mp-btn mp-btn--outline mp-btn--sm" data-test="tool-copy" :disabled="!value" @click="copy">
                    {{ copied ? $t('ToolApps.copied') : $t('ToolApps.copy') }}
                </button>
                <button v-if="filename" type="button" class="mp-btn mp-btn--outline mp-btn--sm" data-test="tool-download" :disabled="!value" @click="download">
                    {{ $t('ToolApps.download') }}
                </button>
            </span>
        </div>
        <textarea class="ah-input tob-text" :class="{ 'tob-text--error': error }" readonly :rows="rows" :value="value" :aria-label="label || $t('ToolApps.output')" data-test="tool-output"></textarea>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { copyText, downloadBlob } from './download';

const props = defineProps({
    value: { type: String, default: '' },
    label: { type: String, default: '' },
    filename: { type: String, default: '' },
    mime: { type: String, default: 'text/plain' },
    rows: { type: Number, default: 10 },
    error: { type: Boolean, default: false },
});

const copied = ref(false);
let timer;

async function copy() {
    if (!(await copyText(props.value))) return;
    copied.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => { copied.value = false; }, 1500);
}

function download() {
    downloadBlob(props.value, props.filename, props.mime);
}
</script>

<style scoped>
.tob { display: flex; flex-direction: column; gap: 6px; }
.tob-bar { display: flex; align-items: center; gap: 8px; }
.tob-label { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.tob-actions { margin-left: auto; display: flex; gap: 6px; }
.tob-text { width: 100%; font-family: var(--font-mono); font-size: 12px; resize: vertical; }
.tob-text--error { border-color: var(--danger); color: var(--danger); }
</style>
