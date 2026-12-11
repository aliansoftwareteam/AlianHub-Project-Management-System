<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} ({{ formatSize(file.size) }})</span>
                <button class="tool-link" @click="file = null; result = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>

            <div class="compress-quality">
                <label class="tool-label">{{ $t('Marketplace.pdf_quality') }}</label>
                <div class="compress-presets">
                    <button v-for="p in presets" :key="p.key"
                        :class="['compress-preset', { active: quality === p.key }]"
                        @click="quality = p.key">
                        <span class="compress-preset-name">{{ $t('Marketplace.pdf_quality_' + p.key) }}</span>
                        <span class="compress-preset-desc">{{ p.desc }}</span>
                    </button>
                </div>
            </div>

            <div v-if="result" class="compress-result">
                <div class="compress-bar">
                    <div class="compress-bar-fill" :style="{ width: savingsPercent + '%' }"></div>
                </div>
                <div class="compress-stats">
                    <span>{{ formatSize(file.size) }} → {{ formatSize(result.byteLength) }}</span>
                    <span class="compress-savings">{{ savingsPercent }}% {{ $t('Marketplace.pdf_smaller') }}</span>
                </div>
            </div>

            <div class="tool-actions">
                <button v-if="!result" class="tool-btn" :disabled="processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_compress') }}
                </button>
                <button v-else class="tool-btn" @click="download">{{ $t('Marketplace.pdf_download') }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { PDFDocument } from 'pdf-lib';

const emit = defineEmits(['done']);
const file = ref(null);
const result = ref(null);
const quality = ref('balanced');
const processing = ref(false);

const presets = [
    { key: 'max', desc: 'Smallest file' },
    { key: 'balanced', desc: 'Good balance' },
    { key: 'high', desc: 'Best quality' },
];

const savingsPercent = computed(() => {
    if (!result.value || !file.value) return 0;
    return Math.max(0, Math.round((1 - result.value.byteLength / file.value.size) * 100));
});

function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

async function run() {
    processing.value = true;
    result.value = null;
    try {
        const src = await PDFDocument.load(await file.value.arrayBuffer());
        const doc = await PDFDocument.create();
        const pages = await doc.copyPages(src, src.getPageIndices());
        pages.forEach((p) => doc.addPage(p));

        const opts = {};
        if (quality.value === 'max') {
            opts.useObjectStreams = true;
        }
        result.value = await doc.save(opts);
    } finally { processing.value = false; }
}

function download() {
    emit('done', { data: result.value, filename: file.value.name.replace('.pdf', '_compressed.pdf') });
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; max-width: 500px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }

.compress-quality { display: flex; flex-direction: column; gap: 6px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.compress-presets { display: flex; gap: 6px; }
.compress-preset {
    flex: 1; padding: 10px; border: 1px solid var(--border); border-radius: 8px;
    background: var(--surface); cursor: pointer; display: flex; flex-direction: column; gap: 2px; text-align: center;
}
.compress-preset.active { border-color: var(--brand); background: var(--brand-faint); }
.compress-preset:hover { border-color: var(--brand); }
.compress-preset-name { font-size: 13px; font-weight: 500; color: var(--ink); }
.compress-preset-desc { font-size: 11px; color: var(--ink-muted); }

.compress-result { display: flex; flex-direction: column; gap: 6px; padding: 12px; background: var(--surface-raised); border-radius: 8px; border: 1px solid var(--border); }
.compress-bar { height: 6px; background: var(--surface-sunken); border-radius: 3px; overflow: hidden; }
.compress-bar-fill { height: 100%; background: var(--success); border-radius: 3px; transition: width 0.3s; }
.compress-stats { display: flex; justify-content: space-between; font-size: 13px; color: var(--ink); }
.compress-savings { font-weight: 600; color: var(--success); }

.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
