<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="file = null; selectedPages = []">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div class="delete-hint">
                {{ $t('Marketplace.pdf_click_pages_to_delete') }}
                <span v-if="selectedPages.length" class="delete-count">{{ selectedPages.length }} {{ $t('Marketplace.pdf_selected') }}</span>
            </div>
            <PageThumbnailGrid :file="file" selectable v-model="selectedPages" @loaded="onLoaded" />
            <div class="tool-actions">
                <button class="tool-btn tool-btn-danger" :disabled="!selectedPages.length || selectedPages.length >= pageCount || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_delete_pages') }}
                </button>
                <span v-if="selectedPages.length >= pageCount" class="tool-warn">{{ $t('Marketplace.pdf_cant_delete_all') }}</span>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PageThumbnailGrid from '../PageThumbnailGrid.vue';
import { deletePages } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const pageCount = ref(0);
const selectedPages = ref([]);
const processing = ref(false);

function onLoaded({ pageCount: pc }) { pageCount.value = pc; }

async function run() {
    processing.value = true;
    try {
        const data = await deletePages(file.value, selectedPages.value);
        emit('done', { data, filename: file.value.name.replace('.pdf', '_trimmed.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.delete-hint { font-size: 12px; color: var(--ink-muted); display: flex; align-items: center; gap: 12px; }
.delete-count { font-weight: 500; color: var(--danger); }
.tool-actions { display: flex; align-items: center; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn-danger { background: var(--danger); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.tool-warn { font-size: 12px; color: var(--danger); }
</style>
