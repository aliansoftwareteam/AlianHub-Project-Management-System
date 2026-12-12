<template>
    <div class="tool-body">
        <FileDropZone accept=".pdf" :multiple="true" @files="addFiles" />
        <div v-if="files.length" class="merge-list">
            <div v-for="(f, i) in files" :key="f.id" class="merge-card"
                :class="{ dragging: dragIdx === i }"
                draggable="true" @dragstart="dragIdx = i" @dragover.prevent @drop="dropAt(i)" @dragend="dragIdx = -1">
                <div class="merge-thumb-wrap">
                    <canvas :ref="el => { if (el) thumbRefs[f.id] = el; }" class="merge-thumb" width="80" height="110"></canvas>
                    <span class="merge-num">{{ i + 1 }}</span>
                </div>
                <div class="merge-info">
                    <span class="merge-name">{{ f.file.name }}</span>
                    <span class="merge-meta">{{ f.pages }} {{ $t('Marketplace.pdf_pages') }} · {{ formatSize(f.file.size) }}</span>
                </div>
                <div class="merge-btns">
                    <button class="merge-move" :disabled="i === 0" @click="moveUp(i)">▲</button>
                    <button class="merge-move" :disabled="i === files.length - 1" @click="moveDown(i)">▼</button>
                    <button class="merge-remove" @click="files.splice(i, 1)">✕</button>
                </div>
            </div>
        </div>
        <div v-if="files.length >= 2" class="merge-output">
            <label class="tool-label">{{ $t('Marketplace.pdf_output_name') }}</label>
            <input v-model="outputName" class="ah-input tool-input" />
        </div>
        <div v-if="files.length >= 2" class="tool-actions">
            <button class="tool-btn" :disabled="processing" @click="run">
                {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_merge') }}
            </button>
        </div>
    </div>
</template>

<script setup>
import { ref, watch, nextTick } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { mergePdfs } from '../pdfOperations';
import { getDocument } from '../pdfjs';

const emit = defineEmits(['done']);
const files = ref([]);
const outputName = ref('');
const processing = ref(false);
const dragIdx = ref(-1);
const thumbRefs = ref({});
let nextId = 0;

async function addFiles(newFiles) {
    for (const f of newFiles) {
        const entry = { id: nextId++, file: f, pages: 0 };
        files.value.push(entry);
        renderThumb(entry);
    }
}

async function renderThumb(entry) {
    try {
        const buf = await entry.file.arrayBuffer();
        const pdf = await getDocument({ data: new Uint8Array(buf) }).promise;
        entry.pages = pdf.numPages;
        await nextTick();
        const canvas = thumbRefs.value[entry.id];
        if (!canvas) return;
        const page = await pdf.getPage(1);
        const vp = page.getViewport({ scale: 80 / page.getViewport({ scale: 1 }).width });
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        pdf.destroy();
    } catch (err) { console.warn('Thumbnail render failed', err); }
}

watch(() => files.value.length, () => {
    if (files.value.length && !outputName.value) {
        outputName.value = files.value[0].file.name.replace(/\.pdf$/i, '') + '_merged.pdf';
    }
});

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function moveUp(i) {
    if (i <= 0) return;
    const arr = files.value;
    [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
    files.value = [...arr];
}

function moveDown(i) {
    if (i >= files.value.length - 1) return;
    const arr = files.value;
    [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
    files.value = [...arr];
}

function dropAt(toIdx) {
    if (dragIdx.value < 0 || dragIdx.value === toIdx) return;
    const item = files.value.splice(dragIdx.value, 1)[0];
    files.value.splice(toIdx, 0, item);
    dragIdx.value = -1;
}

async function run() {
    processing.value = true;
    try {
        const rawFiles = files.value.map(f => f.file);
        const data = await mergePdfs(rawFiles);
        const filename = outputName.value.trim() || 'merged.pdf';
        emit('done', { data, filename: filename.endsWith('.pdf') ? filename : filename + '.pdf' });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }

.merge-list { display: flex; flex-direction: column; gap: 6px; }
.merge-card {
    display: flex; align-items: center; gap: 12px; padding: 8px 12px;
    background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px;
    cursor: grab; transition: border-color 0.1s, opacity 0.1s;
}
.merge-card:hover { border-color: var(--brand); }
.merge-card.dragging { opacity: 0.4; }

.merge-thumb-wrap { position: relative; flex-shrink: 0; }
.merge-thumb { width: 48px; height: auto; border-radius: 4px; border: 1px solid var(--border); background: var(--surface); }
.merge-num {
    position: absolute; top: -6px; left: -6px;
    display: flex; align-items: center; justify-content: center;
    min-width: 20px; height: 20px; border-radius: 50%;
    background: var(--brand); color: var(--on-brand);
    font-size: 10px; font-weight: 700;
}

.merge-info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
.merge-name { font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.merge-meta { font-size: 11px; color: var(--ink-muted); }

.merge-btns { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
.merge-move { border: none; background: none; color: var(--ink-muted); cursor: pointer; font-size: 10px; padding: 2px 4px; border-radius: 4px; }
.merge-move:hover:not(:disabled) { color: var(--brand); background: var(--brand-faint); }
.merge-move:disabled { opacity: 0.3; cursor: not-allowed; }
.merge-remove { border: none; background: none; color: var(--ink-muted); cursor: pointer; font-size: 14px; padding: 2px 6px; border-radius: 4px; }
.merge-remove:hover { color: var(--danger); background: var(--danger-faint); }

.merge-output { display: flex; flex-direction: column; gap: 4px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
