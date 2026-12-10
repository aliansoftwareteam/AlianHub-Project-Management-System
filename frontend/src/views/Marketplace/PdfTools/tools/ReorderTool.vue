<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="loadFile" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="file = null; order = []">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_reorder_desc') }}</label>
            <div class="reorder-grid">
                <div v-for="(n, i) in order" :key="i" class="reorder-page" :class="{ dragging: dragIdx === i }"
                    draggable="true" @dragstart="dragIdx = i" @dragover.prevent @drop="dropAt(i)">
                    <span class="reorder-num">{{ n }}</span>
                </div>
            </div>
            <div class="tool-actions">
                <button class="tool-btn" :disabled="processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_reorder') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { reorderPages, getPdfInfo } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const pageCount = ref(0);
const order = ref([]);
const dragIdx = ref(-1);
const processing = ref(false);

async function loadFile(files) {
    file.value = files[0];
    const info = await getPdfInfo(file.value);
    pageCount.value = info.pageCount;
    order.value = Array.from({ length: info.pageCount }, (_, i) => i + 1);
}

function dropAt(toIdx) {
    if (dragIdx.value < 0 || dragIdx.value === toIdx) return;
    const item = order.value.splice(dragIdx.value, 1)[0];
    order.value.splice(toIdx, 0, item);
    dragIdx.value = -1;
}

async function run() {
    processing.value = true;
    try {
        const data = await reorderPages(file.value, order.value);
        emit('done', { data, filename: file.value.name.replace('.pdf', '_reordered.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.reorder-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.reorder-page { width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; cursor: grab; font-size: 14px; font-weight: 600; color: var(--ink); transition: border-color 0.1s; }
.reorder-page:hover { border-color: var(--brand); }
.reorder-page.dragging { opacity: 0.4; }
.reorder-num { pointer-events: none; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
