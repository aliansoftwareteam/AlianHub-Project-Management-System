<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_watermark_text') }}</label>
            <input v-model="text" class="ah-input tool-input" placeholder="CONFIDENTIAL" />
            <div class="tool-row">
                <div class="tool-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_watermark_opacity') }}</label>
                    <input type="range" v-model.number="opacity" min="0.05" max="1" step="0.05" class="tool-range" />
                    <span class="tool-range-val">{{ Math.round(opacity * 100) }}%</span>
                </div>
                <div class="tool-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_watermark_size') }}</label>
                    <input type="number" v-model.number="fontSize" min="10" max="120" class="ah-input tool-input-sm" />
                </div>
            </div>
            <div class="tool-actions">
                <button class="tool-btn" :disabled="!text.trim() || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_watermark') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { addWatermark } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const text = ref('');
const opacity = ref(0.3);
const fontSize = ref(50);
const processing = ref(false);

async function run() {
    processing.value = true;
    try {
        const data = await addWatermark(file.value, text.value, { opacity: opacity.value, fontSize: fontSize.value });
        emit('done', { data, filename: file.value.name.replace('.pdf', '_watermarked.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-row { display: flex; gap: 16px; }
.tool-field { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.tool-range { width: 100%; }
.tool-range-val { font-size: 11px; color: var(--ink-muted); }
.tool-input-sm { width: 80px; font-size: 14px; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
