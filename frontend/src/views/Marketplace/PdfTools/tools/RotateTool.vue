<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_rotation_angle') }}</label>
            <div class="tool-radio-group">
                <label v-for="a in [90, 180, 270]" :key="a" class="tool-radio">
                    <input type="radio" :value="a" v-model.number="angle" /> {{ a }}°
                </label>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_pages') }} ({{ $t('Marketplace.pdf_range_placeholder') }})</label>
            <input v-model="pages" class="ah-input tool-input" :placeholder="$t('Marketplace.pdf_all_pages')" />
            <div class="tool-actions">
                <button class="tool-btn" :disabled="processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_rotate') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { rotatePages } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const angle = ref(90);
const pages = ref('');
const processing = ref(false);

function parsePages(input) {
    if (!input.trim()) return [];
    const nums = [];
    for (const part of input.split(',')) {
        const t = part.trim();
        if (t.includes('-')) {
            const [a, b] = t.split('-').map(Number);
            for (let i = a; i <= b; i++) nums.push(i);
        } else nums.push(Number(t));
    }
    return nums.filter((n) => n > 0);
}

async function run() {
    processing.value = true;
    try {
        const data = await rotatePages(file.value, angle.value, parsePages(pages.value));
        emit('done', { data, filename: file.value.name.replace('.pdf', '_rotated.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-radio-group { display: flex; gap: 16px; }
.tool-radio { display: flex; align-items: center; gap: 4px; font-size: 14px; color: var(--ink); cursor: pointer; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
