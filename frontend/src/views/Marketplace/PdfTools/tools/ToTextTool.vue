<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null; text = ''">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div v-if="processing" class="tool-progress">{{ $t('Marketplace.pdf_processing') }}...</div>
            <textarea v-if="text" readonly class="tool-textarea" :value="text"></textarea>
            <div class="tool-actions">
                <button v-if="!text && !processing" class="tool-btn" @click="run">{{ $t('Marketplace.pdf_to_text') }}</button>
                <button v-if="text" class="tool-btn" @click="copy">{{ copied ? '✓' : $t('Marketplace.pdf_copy') }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';

const file = ref(null);
const text = ref('');
const processing = ref(false);
const copied = ref(false);

async function run() {
    processing.value = true;
    try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '';
        const data = new Uint8Array(await file.value.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const lines = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            lines.push(content.items.map((item) => item.str).join(' '));
        }
        text.value = lines.join('\n\n');
    } catch (e) {
        console.error('PDF to text failed:', e);
    } finally { processing.value = false; }
}

async function copy() {
    await navigator.clipboard.writeText(text.value);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 2000);
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-progress { font-size: 13px; color: var(--ink-muted); }
.tool-textarea { width: 100%; min-height: 200px; font-family: inherit; font-size: 13px; padding: 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink); resize: vertical; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
</style>
