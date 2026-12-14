<template>
    <div class="pp">
        <div class="pp-nav">
            <button class="pp-nav-btn" :disabled="currentPage <= 1" @click="goTo(currentPage - 1)">
                <svg width="16" height="16" viewBox="0 0 16 16"><path d="M10 12L6 8l4-4" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <span class="pp-nav-label">{{ currentPage }} / {{ pageCount }}</span>
            <button class="pp-nav-btn" :disabled="currentPage >= pageCount" @click="goTo(currentPage + 1)">
                <svg width="16" height="16" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
        </div>
        <div ref="container" class="pp-canvas-wrap">
            <canvas ref="canvas" class="pp-canvas"></canvas>
            <div ref="overlay" class="pp-overlay">
                <slot :page="currentPage" :pageWidth="pageWidth" :pageHeight="pageHeight" :scale="renderScale"></slot>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, watch, onBeforeUnmount } from 'vue';
import { getPdfjs } from './pdfjs';

const props = defineProps({
    file: { type: File, default: null },
    page: { type: Number, default: 1 },
    scale: { type: Number, default: 1.5 },
});

const emit = defineEmits(['loaded', 'update:page']);

const canvas = ref(null);
const container = ref(null);
const currentPage = ref(props.page);
const pageCount = ref(0);
const pageWidth = ref(0);
const pageHeight = ref(0);
const renderScale = ref(props.scale);

let pdfDoc = null;
let renderTask = null;
let renderGen = 0;

async function loadPdf() {
    if (!props.file) return;
    try {
        const pdfjsLib = await getPdfjs();
        const data = new Uint8Array(await props.file.arrayBuffer());
        pdfDoc = await pdfjsLib.getDocument({ data }).promise;
        pageCount.value = pdfDoc.numPages;
        currentPage.value = Math.min(props.page, pdfDoc.numPages);
        emit('loaded', { pageCount: pdfDoc.numPages });
        await renderPage();
    } catch (e) {
        console.error('PagePreview load error:', e);
    }
}

async function renderPage() {
    if (!pdfDoc || !canvas.value) return;
    const gen = ++renderGen;
    if (renderTask) {
        renderTask.cancel();
        try { await renderTask.promise; } catch (_) { void _; }
        renderTask = null;
    }
    if (gen !== renderGen) return;
    const page = await pdfDoc.getPage(currentPage.value);
    if (gen !== renderGen) return;
    const viewport = page.getViewport({ scale: props.scale });
    pageWidth.value = viewport.width;
    pageHeight.value = viewport.height;
    renderScale.value = props.scale;
    canvas.value.width = viewport.width;
    canvas.value.height = viewport.height;
    renderTask = page.render({ canvasContext: canvas.value.getContext('2d'), viewport });
    try {
        await renderTask.promise;
    } catch (e) {
        if (e.name !== 'RenderingCancelledException') throw e;
    } finally {
        if (gen === renderGen) renderTask = null;
    }
}

function goTo(n) {
    currentPage.value = Math.max(1, Math.min(n, pageCount.value));
    emit('update:page', currentPage.value);
    renderPage();
}

watch(() => props.file, () => loadPdf(), { immediate: true });
watch(() => props.page, (n) => { if (n !== currentPage.value) goTo(n); });

defineExpose({ renderPage, goTo });
onBeforeUnmount(() => { pdfDoc = null; });
</script>

<style scoped>
.pp { display: flex; flex-direction: column; gap: 8px; align-items: center; }
.pp-nav { display: flex; align-items: center; gap: 12px; }
.pp-nav-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border: 1px solid var(--border); border-radius: 6px;
    background: var(--surface-raised); cursor: pointer; color: var(--ink-muted);
}
.pp-nav-btn:hover:not(:disabled) { border-color: var(--brand); color: var(--brand); }
.pp-nav-btn:disabled { opacity: 0.3; cursor: not-allowed; }
.pp-nav-label { font-size: 13px; font-weight: 500; color: var(--ink-muted); min-width: 60px; text-align: center; }

.pp-canvas-wrap { position: relative; display: inline-block; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; background: var(--surface); }
.pp-canvas { display: block; max-width: 100%; height: auto; }
.pp-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; }
.pp-overlay > :deep(*) { pointer-events: auto; }
</style>
