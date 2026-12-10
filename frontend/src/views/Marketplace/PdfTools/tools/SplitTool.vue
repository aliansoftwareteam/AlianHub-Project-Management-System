<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_range_placeholder') }}</label>
            <input v-model="ranges" class="ah-input tool-input" placeholder="1-3, 5, 8-10" />
            <div class="tool-actions">
                <button class="tool-btn" :disabled="!ranges.trim() || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_split') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { splitPdf } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const ranges = ref('');
const processing = ref(false);

async function run() {
    processing.value = true;
    try {
        const parts = ranges.value.split(';').map((r) => r.trim()).filter(Boolean);
        const results = await splitPdf(file.value, parts.length ? parts : [ranges.value]);
        for (const r of results) emit('done', { data: r.data, filename: r.name });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
