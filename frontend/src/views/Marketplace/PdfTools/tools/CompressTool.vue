<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} ({{ formatSize(file.size) }})</span>
                <button class="tool-link" @click="file = null; result = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div v-if="result" class="tool-result">
                <span>{{ formatSize(result.byteLength) }} — {{ Math.round((1 - result.byteLength / file.size) * 100) }}% {{ $t('Marketplace.pdf_smaller') }}</span>
            </div>
            <div class="tool-actions">
                <button v-if="!result" class="tool-btn" :disabled="processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_compress') }}
                </button>
                <button v-else class="tool-btn" @click="download">{{ $t('Marketplace.pdf_download') }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { PDFDocument } from 'pdf-lib';

const emit = defineEmits(['done']);
const file = ref(null);
const result = ref(null);
const processing = ref(false);

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

async function run() {
    processing.value = true;
    try {
        const src = await PDFDocument.load(await file.value.arrayBuffer());
        const doc = await PDFDocument.create();
        const pages = await doc.copyPages(src, src.getPageIndices());
        pages.forEach((p) => doc.addPage(p));
        result.value = await doc.save();
    } finally { processing.value = false; }
}

function download() {
    emit('done', { data: result.value, filename: file.value.name.replace('.pdf', '_compressed.pdf') });
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-result { padding: 10px 14px; background: var(--success-faint); border-radius: 8px; font-size: 13px; color: var(--success); }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
