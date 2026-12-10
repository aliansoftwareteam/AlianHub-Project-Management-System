<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div class="tool-row">
                <div class="tool-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_format') }}</label>
                    <select v-model="format" class="ah-input tool-input">
                        <option value="{n}">{n}</option>
                        <option value="{n} / {total}">{n} / {total}</option>
                        <option value="Page {n}">Page {n}</option>
                        <option value="- {n} -">- {n} -</option>
                    </select>
                </div>
                <div class="tool-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_position') }}</label>
                    <select v-model="position" class="ah-input tool-input">
                        <option value="bottom-center">Bottom Center</option>
                        <option value="bottom-left">Bottom Left</option>
                        <option value="bottom-right">Bottom Right</option>
                        <option value="top-center">Top Center</option>
                    </select>
                </div>
            </div>
            <div class="tool-actions">
                <button class="tool-btn" :disabled="processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_page_numbers') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { addPageNumbers } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const format = ref('{n}');
const position = ref('bottom-center');
const processing = ref(false);

async function run() {
    processing.value = true;
    try {
        const data = await addPageNumbers(file.value, { format: format.value, position: position.value });
        emit('done', { data, filename: file.value.name.replace('.pdf', '_numbered.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-row { display: flex; gap: 16px; }
.tool-field { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
