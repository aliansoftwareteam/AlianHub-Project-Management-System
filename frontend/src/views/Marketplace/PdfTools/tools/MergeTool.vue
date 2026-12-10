<template>
    <div class="tool-body">
        <FileDropZone accept=".pdf" :multiple="true" @files="addFiles" />
        <div v-if="files.length" class="tool-file-list">
            <div
                v-for="(f, i) in files"
                :key="i"
                class="tool-file-row"
                :class="{ dragging: dragIdx === i }"
                draggable="true"
                @dragstart="dragIdx = i"
                @dragover.prevent
                @drop="dropAt(i)"
                @dragend="dragIdx = -1"
            >
                <span class="tool-file-num">{{ i + 1 }}</span>
                <span class="tool-file-grip">⠿</span>
                <span class="tool-file-name">{{ f.name }}</span>
                <span class="tool-file-size">{{ formatSize(f.size) }}</span>
                <button class="tool-file-move" :disabled="i === 0" @click="moveUp(i)">▲</button>
                <button class="tool-file-move" :disabled="i === files.length - 1" @click="moveDown(i)">▼</button>
                <button class="tool-file-remove" @click="files.splice(i, 1)">✕</button>
            </div>
        </div>
        <div v-if="files.length >= 2" class="tool-field">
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
import { ref, watch } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { mergePdfs } from '../pdfOperations';

const emit = defineEmits(['done']);
const files = ref([]);
const outputName = ref('');
const processing = ref(false);
const dragIdx = ref(-1);

function addFiles(newFiles) { files.value.push(...newFiles); }

watch(() => files.value.length, () => {
    if (files.value.length && !outputName.value) {
        const base = files.value[0].name.replace(/\.pdf$/i, '');
        outputName.value = base + '_merged.pdf';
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
        const data = await mergePdfs(files.value);
        const filename = outputName.value.trim() || 'merged.pdf';
        emit('done', { data, filename: filename.endsWith('.pdf') ? filename : filename + '.pdf' });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-list { display: flex; flex-direction: column; gap: 4px; }
.tool-file-row {
    display: flex; align-items: center; gap: 8px; padding: 8px 12px;
    background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px;
    cursor: grab; transition: border-color 0.1s, opacity 0.1s;
}
.tool-file-row:hover { border-color: var(--brand); }
.tool-file-row.dragging { opacity: 0.4; }
.tool-file-num {
    display: flex; align-items: center; justify-content: center;
    min-width: 24px; height: 24px; border-radius: 50%;
    background: var(--brand); color: var(--on-brand);
    font-size: 11px; font-weight: 700; flex-shrink: 0;
}
.tool-file-grip { color: var(--ink-muted); font-size: 14px; cursor: grab; user-select: none; }
.tool-file-name { flex: 1; font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-file-size { font-size: 11px; color: var(--ink-muted); flex-shrink: 0; }
.tool-file-move { border: none; background: none; color: var(--ink-muted); cursor: pointer; font-size: 10px; padding: 2px 4px; border-radius: 4px; }
.tool-file-move:hover:not(:disabled) { color: var(--brand); background: var(--brand-faint); }
.tool-file-move:disabled { opacity: 0.3; cursor: not-allowed; }
.tool-file-remove { border: none; background: none; color: var(--ink-muted); cursor: pointer; font-size: 14px; padding: 2px 6px; border-radius: 4px; }
.tool-file-remove:hover { color: var(--danger); background: var(--danger-faint); }
.tool-field { display: flex; flex-direction: column; gap: 4px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
