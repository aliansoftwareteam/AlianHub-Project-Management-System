<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div class="reorder-hint">{{ $t('Marketplace.pdf_drag_to_reorder') }}</div>
            <PageThumbnailGrid ref="grid" :file="file" draggable @loaded="onLoaded" @reorder="onReorder" />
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
import PageThumbnailGrid from '../PageThumbnailGrid.vue';
import { reorderPages } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const pageCount = ref(0);
const grid = ref(null);
const processing = ref(false);

function onLoaded({ pageCount: pc }) { pageCount.value = pc; }
function onReorder() {}

async function run() {
    processing.value = true;
    try {
        const order = grid.value?.getOrder() || [];
        const data = await reorderPages(file.value, order);
        emit('done', { data, filename: file.value.name.replace('.pdf', '_reordered.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.reorder-hint { font-size: 12px; color: var(--ink-muted); }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
