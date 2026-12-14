<template>
    <div class="ptg">
        <div v-if="loading" class="ptg-loading">
            <div class="ptg-progress-bar">
                <div class="ptg-progress-fill" :style="{ width: progressPct + '%' }"></div>
            </div>
            <span class="ptg-progress-text">{{ rendered }} / {{ total }} {{ $t('Marketplace.pdf_pages') }}</span>
        </div>
        <div v-if="pages.length" class="ptg-grid">
            <div
                v-for="(pg, i) in pages"
                :key="pg.num"
                class="ptg-page"
                :class="{
                    selected: isSelected(pg.num),
                    dragging: dragIdx === i,
                    'drop-before': dropTarget === i && dropTarget < dragIdx,
                    'drop-after': dropTarget === i && dropTarget > dragIdx,
                }"
                :draggable="draggable"
                @click="onPageClick(pg.num, $event)"
                @dragstart="onDragStart(i, $event)"
                @dragover.prevent="onDragOver(i)"
                @dragleave="onDragLeave"
                @drop="onDrop(i)"
                @dragend="onDragEnd"
            >
                <div class="ptg-thumb-wrap" :style="{ transform: 'rotate(' + (pg.rotation || 0) + 'deg)' }">
                    <canvas :ref="el => { if (el) canvasRefs[i] = el; }" class="ptg-canvas"></canvas>
                </div>
                <div class="ptg-page-footer">
                    <span class="ptg-num">{{ pg.num }}</span>
                    <slot name="page-actions" :page="pg" :index="i"></slot>
                </div>
                <div v-if="isSelected(pg.num)" class="ptg-check">
                    <svg width="16" height="16" viewBox="0 0 16 16"><path d="M13.5 4.5l-7 7L3 8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, watch, nextTick, onBeforeUnmount } from 'vue';
import { getPdfjs } from './pdfjs';

const props = defineProps({
    file: { type: [File, Object], default: null },
    pdfData: { type: [Uint8Array, ArrayBuffer], default: null },
    selectable: { type: Boolean, default: false },
    multiSelect: { type: Boolean, default: true },
    draggable: { type: Boolean, default: false },
    modelValue: { type: Array, default: () => [] },
    scale: { type: Number, default: 0.5 },
});

const emit = defineEmits(['update:modelValue', 'reorder', 'loaded']);

const pages = ref([]);
const loading = ref(false);
const total = ref(0);
const rendered = ref(0);
const canvasRefs = ref({});
const dragIdx = ref(-1);
const dropTarget = ref(-1);

const progressPct = ref(0);

let pdfDoc = null;

function isSelected(num) {
    return props.modelValue.includes(num);
}

function onPageClick(num, e) {
    if (!props.selectable) return;
    const sel = [...props.modelValue];
    if (e.shiftKey && sel.length && props.multiSelect) {
        const last = sel[sel.length - 1];
        const from = Math.min(last, num);
        const to = Math.max(last, num);
        for (let i = from; i <= to; i++) {
            if (!sel.includes(i)) sel.push(i);
        }
    } else if (props.multiSelect) {
        const idx = sel.indexOf(num);
        if (idx >= 0) sel.splice(idx, 1);
        else sel.push(num);
    } else {
        emit('update:modelValue', sel.includes(num) ? [] : [num]);
        return;
    }
    emit('update:modelValue', sel);
}

function onDragStart(i, e) {
    if (!props.draggable) return;
    dragIdx.value = i;
    e.dataTransfer.effectAllowed = 'move';
}

function onDragOver(i) {
    if (!props.draggable || dragIdx.value < 0) return;
    dropTarget.value = i;
}

function onDragLeave() { dropTarget.value = -1; }

function onDrop(toIdx) {
    if (!props.draggable || dragIdx.value < 0 || dragIdx.value === toIdx) {
        dragIdx.value = -1;
        dropTarget.value = -1;
        return;
    }
    const item = pages.value.splice(dragIdx.value, 1)[0];
    pages.value.splice(toIdx, 0, item);
    dragIdx.value = -1;
    dropTarget.value = -1;
    emit('reorder', pages.value.map(p => p.num));
}

function onDragEnd() { dragIdx.value = -1; dropTarget.value = -1; }

async function renderPdf(source) {
    loading.value = true;
    rendered.value = 0;
    pages.value = [];
    canvasRefs.value = {};

    try {
        const pdfjsLib = await getPdfjs();
        let data;
        if (source instanceof File) {
            data = new Uint8Array(await source.arrayBuffer());
        } else if (source instanceof Uint8Array) {
            data = source;
        } else if (source instanceof ArrayBuffer) {
            data = new Uint8Array(source);
        } else {
            return;
        }

        pdfDoc = await pdfjsLib.getDocument({ data }).promise;
        total.value = pdfDoc.numPages;
        pages.value = Array.from({ length: pdfDoc.numPages }, (_, i) => ({ num: i + 1, rotation: 0 }));

        await nextTick();

        for (let i = 0; i < pdfDoc.numPages; i++) {
            const page = await pdfDoc.getPage(i + 1);
            const viewport = page.getViewport({ scale: props.scale });
            const canvas = canvasRefs.value[i];
            if (!canvas) continue;
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            rendered.value = i + 1;
            progressPct.value = Math.round(((i + 1) / pdfDoc.numPages) * 100);
        }

        emit('loaded', { pageCount: pdfDoc.numPages });
    } catch (e) {
        console.error('PageThumbnailGrid render error:', e);
    } finally {
        loading.value = false;
    }
}

watch(() => props.file, (f) => { if (f) renderPdf(f); }, { immediate: true });
watch(() => props.pdfData, (d) => { if (d) renderPdf(d); });

function getOrder() { return pages.value.map(p => p.num); }
function getPages() { return pages.value; }
function setRotation(pageNum, deg) {
    const pg = pages.value.find(p => p.num === pageNum);
    if (pg) pg.rotation = (pg.rotation + deg) % 360;
}

defineExpose({ getOrder, getPages, setRotation, renderPdf });

onBeforeUnmount(() => { pdfDoc = null; });
</script>

<style scoped>
.ptg { width: 100%; }
.ptg-loading { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px; }
.ptg-progress-bar { width: 100%; max-width: 300px; height: 4px; background: var(--border); border-radius: 2px; overflow: hidden; }
.ptg-progress-fill { height: 100%; background: var(--brand); transition: width 0.2s; }
.ptg-progress-text { font-size: 12px; color: var(--ink-muted); }

.ptg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 12px; }

.ptg-page {
    position: relative; display: flex; flex-direction: column; align-items: center;
    padding: 8px; border-radius: 8px; border: 2px solid transparent;
    background: var(--surface-raised); cursor: pointer;
    transition: border-color 0.15s, box-shadow 0.15s, opacity 0.15s;
}
.ptg-page:hover { border-color: var(--brand); box-shadow: 0 2px 8px var(--shadow-sm); }
.ptg-page.selected { border-color: var(--brand); background: var(--brand-faint); }
.ptg-page.dragging { opacity: 0.4; }
.ptg-page.drop-before { border-left: 3px solid var(--brand); }
.ptg-page.drop-after { border-right: 3px solid var(--brand); }

.ptg-thumb-wrap { display: flex; align-items: center; justify-content: center; transition: transform 0.2s; }
.ptg-canvas { max-width: 100%; height: auto; border-radius: 4px; box-shadow: 0 1px 3px var(--shadow-sm); }

.ptg-page-footer { display: flex; align-items: center; justify-content: center; gap: 4px; margin-top: 6px; width: 100%; }
.ptg-num { font-size: 11px; font-weight: 600; color: var(--ink-muted); }

.ptg-check {
    position: absolute; top: 6px; right: 6px;
    width: 22px; height: 22px; border-radius: 50%;
    background: var(--brand); display: flex; align-items: center; justify-content: center;
}
</style>
