<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="file = null; images = []">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div class="ti-options">
                <div class="ti-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_format') }}</label>
                    <select v-model="imgFormat" class="ah-input tool-input-sm">
                        <option v-for="f in imgFormats" :key="f.value" :value="f.value">{{ f.label }}</option>
                    </select>
                </div>
                <div class="ti-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_dpi') }}</label>
                    <select v-model.number="dpi" class="ah-input tool-input-sm">
                        <option v-for="d in dpiOptions" :key="d.value" :value="d.value">{{ d.label }}</option>
                    </select>
                </div>
                <div v-if="imgFormat === 'jpeg'" class="ti-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_quality') }}</label>
                    <div class="ti-range-row">
                        <input type="range" v-model.number="jpegQuality" min="0.1" max="1" step="0.1" class="tool-range" />
                        <span class="tool-range-val">{{ Math.round(jpegQuality * 100) }}%</span>
                    </div>
                </div>
            </div>
            <div v-if="processing" class="ti-progress">
                {{ $t('Marketplace.pdf_processing') }}... {{ done }}/{{ pageCount }}
                <div class="ti-bar"><div class="ti-bar-fill" :style="{ width: (done / pageCount * 100) + '%' }"></div></div>
            </div>
            <div v-if="images.length" class="img-grid">
                <div v-for="(img, i) in images" :key="i" class="img-thumb">
                    <img :src="img.url" :alt="'Page ' + (i + 1)" />
                    <a :href="img.url" :download="imgName(i)" class="img-dl">{{ $t('Marketplace.pdf_download') }}</a>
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
import { getDocument } from '../pdfjs';

const imgFormats = [{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }];
const dpiOptions = [{ value: 72, label: '72 (screen)' }, { value: 150, label: '150 (standard)' }, { value: 300, label: '300 (high)' }];
const file = ref(null);
const pageCount = ref(0);
const images = ref([]);
const imgFormat = ref('png');
const dpi = ref(150);
const jpegQuality = ref(0.85);
const processing = ref(false);
const done = ref(0);

function imgName(i) {
    const base = file.value.name.replace(/\.pdf$/i, '');
    const ext = imgFormat.value === 'jpeg' ? 'jpg' : imgFormat.value;
    return `${base}_page_${i + 1}.${ext}`;
}

async function run() {
    processing.value = true;
    done.value = 0;
    try {
        const data = new Uint8Array(await file.value.arrayBuffer());
        const pdf = await getDocument({ data }).promise;
        pageCount.value = pdf.numPages;
        const scale = dpi.value / 72;
        const results = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            const mime = imgFormat.value === 'jpeg' ? 'image/jpeg' : imgFormat.value === 'webp' ? 'image/webp' : 'image/png';
            const q = imgFormat.value === 'jpeg' ? jpegQuality.value : undefined;
            results.push({ url: canvas.toDataURL(mime, q) });
            done.value = i;
        }
        images.value = results;
        pdf.destroy();
    } catch (e) {
        console.error('PDF to images failed:', e);
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.ti-options { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; }
.ti-field { display: flex; flex-direction: column; gap: 4px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input-sm { font-size: 14px; min-width: 100px; }
.ti-range-row { display: flex; align-items: center; gap: 8px; }
.tool-range { width: 100px; }
.tool-range-val { font-size: 11px; color: var(--ink-muted); }
.ti-progress { font-size: 13px; color: var(--ink-muted); display: flex; flex-direction: column; gap: 4px; }
.ti-bar { height: 4px; background: var(--surface-sunken); border-radius: 2px; overflow: hidden; }
.ti-bar-fill { height: 100%; background: var(--brand); border-radius: 2px; transition: width 0.2s; }
.img-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
.img-thumb { display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: var(--surface-raised); }
.img-thumb img { width: 100%; height: auto; display: block; }
.img-dl { text-align: center; padding: 6px; font-size: 12px; color: var(--brand); text-decoration: none; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
</style>
