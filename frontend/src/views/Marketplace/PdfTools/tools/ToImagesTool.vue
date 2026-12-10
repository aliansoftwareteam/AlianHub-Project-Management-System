<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null; images = []">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div v-if="processing" class="tool-progress">{{ $t('Marketplace.pdf_processing') }}...</div>
            <div v-if="images.length" class="img-grid">
                <div v-for="(img, i) in images" :key="i" class="img-thumb">
                    <img :src="img.url" :alt="'Page ' + (i + 1)" />
                    <a :href="img.url" :download="file.name.replace(/\.pdf$/i, '') + '_page_' + (i + 1) + '.png'" class="img-dl">{{ $t('Marketplace.pdf_download') }}</a>
                </div>
            </div>
            <div v-if="!processing && !images.length" class="tool-actions">
                <button class="tool-btn" @click="run">{{ $t('Marketplace.pdf_to_images') }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { getPdfjs } from '../pdfjs';

const file = ref(null);
const images = ref([]);
const processing = ref(false);

async function run() {
    processing.value = true;
    try {
        const pdfjsLib = await getPdfjs();
        const data = new Uint8Array(await file.value.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const results = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale: 2 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            results.push({ url: canvas.toDataURL('image/png') });
        }
        images.value = results;
    } catch (e) {
        console.error('PDF to images failed:', e);
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-progress { font-size: 13px; color: var(--ink-muted); }
.img-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
.img-thumb { display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: var(--surface-raised); }
.img-thumb img { width: 100%; height: auto; display: block; }
.img-dl { text-align: center; padding: 6px; font-size: 12px; color: var(--brand); text-decoration: none; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
</style>
