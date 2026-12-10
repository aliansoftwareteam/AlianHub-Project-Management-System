<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="onFiles" />
        <template v-else>
            <div class="viewer-topbar">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="reset">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div v-if="loading" class="tool-progress">{{ $t('Marketplace.pdf_processing') }}...</div>
            <div v-if="error" class="tool-error">{{ error }}</div>
            <div ref="viewer" class="viewer-scroll">
                <canvas v-for="(_, i) in pages" :key="i" :ref="el => { if (el) canvasRefs[i] = el; }" class="viewer-page"></canvas>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, nextTick } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { getPdfjs } from '../pdfjs';

const file = ref(null);
const pages = ref([]);
const pageCount = ref(0);
const canvasRefs = ref({});
const loading = ref(false);
const error = ref('');

function reset() {
    file.value = null;
    pages.value = [];
    pageCount.value = 0;
    canvasRefs.value = {};
    error.value = '';
}

async function onFiles(files) {
    file.value = files[0];
    loading.value = true;
    error.value = '';
    try {
        const pdfjsLib = await getPdfjs();
        const data = new Uint8Array(await file.value.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        pageCount.value = pdf.numPages;
        pages.value = Array(pdf.numPages).fill(null);
        await nextTick();
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = canvasRefs.value[i - 1];
            if (!canvas) continue;
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        }
    } catch (e) {
        console.error('Viewer error:', e);
        error.value = e.message || 'Failed to load PDF';
    } finally { loading.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.viewer-topbar { display: flex; align-items: center; justify-content: space-between; padding: 10px 24px; font-size: 13px; color: var(--ink); border-bottom: 1px solid var(--border); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-progress { padding: 24px; font-size: 13px; color: var(--ink-muted); }
.tool-error { padding: 10px 24px; font-size: 12px; color: var(--danger); }
.viewer-scroll { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 12px; background: var(--surface-sunken); }
.viewer-page { max-width: 100%; border: 1px solid var(--border); border-radius: 4px; box-shadow: 0 1px 4px var(--shadow-sm); }
</style>
