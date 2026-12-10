<template>
    <div class="tool-body">
        <FileDropZone accept=".pdf" :multiple="true" @files="addFiles" />
        <div v-if="files.length" class="tool-file-list">
            <div v-for="(f, i) in files" :key="i" class="tool-file-row">
                <span class="tool-file-grip" @mousedown="startDrag(i, $event)">⠿</span>
                <span class="tool-file-name">{{ f.name }}</span>
                <span class="tool-file-size">{{ formatSize(f.size) }}</span>
                <button class="tool-file-remove" @click="files.splice(i, 1)">✕</button>
            </div>
        </div>
        <div v-if="files.length >= 2" class="tool-actions">
            <button class="tool-btn" :disabled="processing" @click="run">
                {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_merge') }}
            </button>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { mergePdfs } from '../pdfOperations';

const emit = defineEmits(['done']);
const files = ref([]);
const processing = ref(false);

function addFiles(newFiles) { files.value.push(...newFiles); }

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

function startDrag() { /* drag-reorder: Phase 2 polish */ }

async function run() {
    processing.value = true;
    try {
        const data = await mergePdfs(files.value);
        emit('done', { data, filename: 'merged.pdf' });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-list { display: flex; flex-direction: column; gap: 4px; }
.tool-file-row { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; }
.tool-file-grip { cursor: grab; color: var(--ink-muted); user-select: none; }
.tool-file-name { flex: 1; font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-file-size { font-size: 11px; color: var(--ink-muted); }
.tool-file-remove { border: none; background: none; color: var(--ink-muted); cursor: pointer; font-size: 14px; padding: 2px 6px; border-radius: 4px; }
.tool-file-remove:hover { color: var(--danger); background: var(--danger-faint); }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.tool-btn:hover:not(:disabled) { opacity: 0.9; }
</style>
