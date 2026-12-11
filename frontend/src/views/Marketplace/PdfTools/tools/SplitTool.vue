<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-topbar">
                <div class="tool-file-info">
                    <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                    <button class="tool-link" @click="reset">{{ $t('Marketplace.pdf_clear') }}</button>
                </div>
                <div class="split-modes">
                    <button :class="['split-mode', { active: splitMode === 'pick' }]" @click="splitMode = 'pick'">{{ $t('Marketplace.pdf_pick_pages') }}</button>
                    <button :class="['split-mode', { active: splitMode === 'ranges' }]" @click="splitMode = 'ranges'">{{ $t('Marketplace.pdf_ranges') }}</button>
                    <button :class="['split-mode', { active: splitMode === 'every' }]" @click="splitMode = 'every'">{{ $t('Marketplace.pdf_every_n') }}</button>
                </div>
            </div>

            <div v-if="splitMode === 'pick'" class="split-pick-hint">
                {{ $t('Marketplace.pdf_click_pages_to_extract') }}
                <div class="split-quick-btns">
                    <button class="tool-link" @click="selectAll">{{ $t('Marketplace.pdf_all') }}</button>
                    <button class="tool-link" @click="selectNone">{{ $t('Marketplace.pdf_none') }}</button>
                    <button class="tool-link" @click="selectOdd">{{ $t('Marketplace.pdf_odd') }}</button>
                    <button class="tool-link" @click="selectEven">{{ $t('Marketplace.pdf_even') }}</button>
                </div>
            </div>

            <div v-if="splitMode === 'ranges'" class="split-range-input">
                <label class="tool-label">{{ $t('Marketplace.pdf_range_placeholder') }}</label>
                <input v-model="ranges" class="ah-input tool-input" placeholder="1-3; 5-8; 9-12" />
                <span class="tool-hint">{{ $t('Marketplace.pdf_semicolon_hint') }}</span>
            </div>

            <div v-if="splitMode === 'every'" class="split-every-input">
                <label class="tool-label">{{ $t('Marketplace.pdf_split_every') }}</label>
                <input type="number" v-model.number="everyN" min="1" :max="pageCount" class="ah-input tool-input-sm" />
                <span class="tool-hint">{{ $t('Marketplace.pdf_pages') }}</span>
            </div>

            <PageThumbnailGrid
                ref="grid"
                :file="file"
                :selectable="splitMode === 'pick'"
                v-model="selectedPages"
                @loaded="onLoaded"
            />

            <div class="tool-actions">
                <button class="tool-btn" :disabled="!canSplit || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_split') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PageThumbnailGrid from '../PageThumbnailGrid.vue';
import { splitPdf, extractPages } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const pageCount = ref(0);
const splitMode = ref('pick');
const selectedPages = ref([]);
const ranges = ref('');
const everyN = ref(2);
const processing = ref(false);

const canSplit = computed(() => {
    if (splitMode.value === 'pick') return selectedPages.value.length > 0;
    if (splitMode.value === 'ranges') return ranges.value.trim().length > 0;
    if (splitMode.value === 'every') return everyN.value > 0 && everyN.value < pageCount.value;
    return false;
});

function onLoaded({ pageCount: pc }) { pageCount.value = pc; }
function reset() { file.value = null; selectedPages.value = []; ranges.value = ''; }

function selectAll() { selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1); }
function selectNone() { selectedPages.value = []; }
function selectOdd() { selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1).filter(n => n % 2 === 1); }
function selectEven() { selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1).filter(n => n % 2 === 0); }

async function run() {
    processing.value = true;
    try {
        if (splitMode.value === 'pick') {
            const sorted = [...selectedPages.value].sort((a, b) => a - b);
            const data = await extractPages(file.value, sorted);
            emit('done', { data, filename: file.value.name.replace('.pdf', '_extracted.pdf') });
        } else if (splitMode.value === 'ranges') {
            const parts = ranges.value.split(';').map(r => r.trim()).filter(Boolean);
            const results = await splitPdf(file.value, parts);
            for (const r of results) emit('done', { data: r.data, filename: r.name });
        } else {
            const parts = [];
            for (let i = 1; i <= pageCount.value; i += everyN.value) {
                const end = Math.min(i + everyN.value - 1, pageCount.value);
                parts.push(i === end ? `${i}` : `${i}-${end}`);
            }
            const results = await splitPdf(file.value, parts);
            for (const r of results) emit('done', { data: r.data, filename: r.name });
        }
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.tool-topbar { display: flex; flex-direction: column; gap: 10px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }

.split-modes { display: flex; gap: 2px; background: var(--surface-sunken); border-radius: 8px; padding: 2px; }
.split-mode { flex: 1; padding: 6px 10px; font-size: 12px; font-weight: 500; border: none; border-radius: 6px; background: none; color: var(--ink-muted); cursor: pointer; }
.split-mode.active { background: var(--surface-raised); color: var(--ink); box-shadow: 0 1px 2px var(--shadow-sm); }

.split-pick-hint { font-size: 12px; color: var(--ink-muted); display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.split-quick-btns { display: flex; gap: 8px; }

.split-range-input, .split-every-input { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; flex: 1; min-width: 120px; }
.tool-input-sm { width: 70px; font-size: 14px; }
.tool-hint { font-size: 11px; color: var(--ink-muted); }

.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
