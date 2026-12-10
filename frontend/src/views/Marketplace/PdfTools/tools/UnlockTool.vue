<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_password') }}</label>
            <input v-model="password" type="password" class="ah-input tool-input" />
            <div v-if="error" class="tool-error">{{ error }}</div>
            <div class="tool-actions">
                <button class="tool-btn" :disabled="!password || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_unlock') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { PDFDocument } from 'pdf-lib';

const emit = defineEmits(['done']);
const file = ref(null);
const password = ref('');
const error = ref('');
const processing = ref(false);

async function run() {
    processing.value = true;
    error.value = '';
    try {
        const doc = await PDFDocument.load(await file.value.arrayBuffer(), { password: password.value });
        const data = await doc.save();
        emit('done', { data, filename: file.value.name.replace('.pdf', '_unlocked.pdf') });
    } catch (e) {
        error.value = e.message || 'Failed to unlock PDF';
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-error { font-size: 12px; color: var(--danger); }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
