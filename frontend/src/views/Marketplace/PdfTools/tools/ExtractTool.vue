<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="file = null; selectedPages = []">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div class="extract-hint">
                {{ $t('Marketplace.pdf_click_pages_to_extract') }}
                <div class="extract-quick-btns">
                    <button class="tool-link" @click="selectAll">{{ $t('Marketplace.pdf_all') }}</button>
                    <button class="tool-link" @click="selectedPages = []">{{ $t('Marketplace.pdf_none') }}</button>
                    <button class="tool-link" @click="selectOdd">{{ $t('Marketplace.pdf_odd') }}</button>
                    <button class="tool-link" @click="selectEven">{{ $t('Marketplace.pdf_even') }}</button>
                </div>
            </div>
            <div v-if="selectedPages.length" class="extract-selection">
                {{ selectedPages.length }} {{ $t('Marketplace.pdf_selected') }}
            </div>
            <PageThumbnailGrid :file="file" selectable v-model="selectedPages" @loaded="onLoaded" />
            <div class="tool-actions">
                <button class="tool-btn" :disabled="!selectedPages.length || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_extract') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PageThumbnailGrid from '../PageThumbnailGrid.vue';
import { extractPages } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const pageCount = ref(0);
const selectedPages = ref([]);
const processing = ref(false);

function onLoaded({ pageCount: pc }) { pageCount.value = pc; }
function selectAll() { selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1); }
function selectOdd() { selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1).filter(n => n % 2 === 1); }
function selectEven() { selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1).filter(n => n % 2 === 0); }

async function run() {
    processing.value = true;
    try {
        const sorted = [...selectedPages.value].sort((a, b) => a - b);
        const data = await extractPages(file.value, sorted);
        emit('done', { data, filename: file.value.name.replace('.pdf', '_extracted.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.extract-hint { font-size: 12px; color: var(--ink-muted); display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.extract-quick-btns { display: flex; gap: 8px; }
.extract-selection { font-size: 13px; font-weight: 500; color: var(--brand); }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
