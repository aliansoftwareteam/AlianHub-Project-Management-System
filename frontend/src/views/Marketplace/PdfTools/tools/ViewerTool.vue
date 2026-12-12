<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="onFiles" />
        <template v-else>
            <div class="viewer-topbar">
                <div class="viewer-nav">
                    <button class="viewer-nav-btn" :disabled="currentPage <= 1" @click="goTo(currentPage - 1)">‹</button>
                    <span class="viewer-page-info">{{ currentPage }} / {{ pageCount }}</span>
                    <button class="viewer-nav-btn" :disabled="currentPage >= pageCount" @click="goTo(currentPage + 1)">›</button>
                </div>
                <span class="viewer-file-name">{{ file.name }}</span>
                <div class="viewer-zoom">
                    <button class="viewer-nav-btn" @click="zoomOut">−</button>
                    <span class="viewer-zoom-val">{{ Math.round(scale * 100) }}%</span>
                    <button class="viewer-nav-btn" @click="zoomIn">+</button>
                </div>
                <button class="tool-link" @click="reset">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div v-if="loading" class="viewer-loading">{{ $t('Marketplace.pdf_processing') }}...</div>
            <div v-if="error" class="viewer-error">{{ error }}</div>
            <div ref="scrollEl" class="viewer-scroll" @scroll="onScroll">
                <canvas v-for="(_, i) in pages" :key="i" :ref="el => { if (el) canvasRefs[i] = el; }" class="viewer-page"></canvas>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, nextTick } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { getDocument } from '../pdfjs';

const file = ref(null);
const pages = ref([]);
const pageCount = ref(0);
const currentPage = ref(1);
const scale = ref(1.2);
const canvasRefs = ref({});
const scrollEl = ref(null);
const loading = ref(false);
const error = ref('');
let pdfDoc = null;

function reset() {
    file.value = null;
    pages.value = [];
    pageCount.value = 0;
    canvasRefs.value = {};
    error.value = '';
    if (pdfDoc) { pdfDoc.destroy(); pdfDoc = null; }
}

function zoomIn() { scale.value = Math.min(3, scale.value + 0.2); renderAll(); }
function zoomOut() { scale.value = Math.max(0.4, scale.value - 0.2); renderAll(); }

function goTo(n) {
    currentPage.value = n;
    const canvas = canvasRefs.value[n - 1];
    if (canvas) canvas.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function onScroll() {
    if (!scrollEl.value) return;
    const rect = scrollEl.value.getBoundingClientRect();
    const mid = rect.top + rect.height / 3;
    for (let i = 0; i < pages.value.length; i++) {
        const c = canvasRefs.value[i];
        if (!c) continue;
        const cr = c.getBoundingClientRect();
        if (cr.top <= mid && cr.bottom > mid) { currentPage.value = i + 1; return; }
    }
}

async function onFiles(files) {
    file.value = files[0];
    loading.value = true;
    error.value = '';
    try {
        const data = new Uint8Array(await file.value.arrayBuffer());
        pdfDoc = await getDocument({ data }).promise;
        pageCount.value = pdfDoc.numPages;
        pages.value = Array(pdfDoc.numPages).fill(null);
        await nextTick();
        await renderAll();
    } catch (e) {
        error.value = e.message || 'Failed to load PDF';
    } finally { loading.value = false; }
}

async function renderAll() {
    if (!pdfDoc) return;
    await nextTick();
    for (let i = 1; i <= pdfDoc.numPages; i++) {
        const page = await pdfDoc.getPage(i);
        const viewport = page.getViewport({ scale: scale.value });
        const canvas = canvasRefs.value[i - 1];
        if (!canvas) continue;
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    }
}
</script>

<style scoped>
.tool-body { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.viewer-topbar {
    display: flex; align-items: center; gap: 12px; padding: 8px 16px;
    border-bottom: 1px solid var(--border); font-size: 13px; color: var(--ink); flex-wrap: wrap;
}
.viewer-nav { display: flex; align-items: center; gap: 4px; }
.viewer-nav-btn { border: 1px solid var(--border); background: var(--surface); color: var(--ink); border-radius: 4px; padding: 2px 8px; cursor: pointer; font-size: 14px; }
.viewer-nav-btn:hover:not(:disabled) { border-color: var(--brand); color: var(--brand); }
.viewer-nav-btn:disabled { opacity: 0.3; cursor: not-allowed; }
.viewer-page-info { font-size: 13px; min-width: 50px; text-align: center; }
.viewer-file-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.viewer-zoom { display: flex; align-items: center; gap: 4px; }
.viewer-zoom-val { font-size: 12px; min-width: 36px; text-align: center; }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; flex-shrink: 0; }
.viewer-loading { padding: 24px; font-size: 13px; color: var(--ink-muted); }
.viewer-error { padding: 10px 24px; font-size: 12px; color: var(--danger); }
.viewer-scroll { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 12px; background: var(--surface-sunken); }
.viewer-page { max-width: 100%; border: 1px solid var(--border); border-radius: 4px; box-shadow: 0 1px 4px var(--shadow-sm); }
</style>
