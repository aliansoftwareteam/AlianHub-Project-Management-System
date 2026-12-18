<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <img :src="url" :alt="$t('ImageTools.preview')" class="imt-thumb" />
                    <RangeField v-model="count" :label="$t('ImageTools.colour_count')" :min="2" :max="12" />
                    <OutputBox :value="listing" :label="$t('ImageTools.palette_list')" :filename="`${baseName(file.name)}-palette.txt`" :rows="6" />
                </div>
                <div class="imt-panel">
                    <div class="imt-swatches" data-test="palette-swatches">
                        <button
                            v-for="colour in palette"
                            :key="colour.hex"
                            type="button"
                            class="imt-swatch"
                            :title="$t('ImageTools.click_to_copy')"
                            @click="copy(colour.hex)"
                        >
                            <span class="imt-swatch__chip" :style="{ backgroundColor: colour.hex }"></span>
                            <span class="imt-swatch__hex">{{ copied === colour.hex ? $t('ToolApps.copied') : colour.hex }}</span>
                            <span class="imt-swatch__meta">{{ colour.rgb }}</span>
                            <span class="imt-swatch__meta">{{ Math.round(colour.share * 100) }}%</span>
                        </button>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch } from 'vue';
import { OutputBox, copyText } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import RangeField from '../components/RangeField.vue';
import { useImageFile } from '../lib/useImage';
import { previewScale, context2d } from '../lib/canvas';
import { renderScaled } from '../lib/render';
import { extractPalette } from '../lib/palette';
import { baseName } from '../lib/formats';

const { file, image, url, error, loading, load, clear } = useImageFile();
const count = ref(6);
const palette = shallowRef([]);
const copied = ref('');
let pixels = null;

watch(image, (next) => {
    pixels = null;
    if (!next) return;
    const scale = previewScale(next.width, next.height, 200);
    const canvas = renderScaled(next.source, Math.max(1, Math.round(next.width * scale)), Math.max(1, Math.round(next.height * scale)));
    pixels = context2d(canvas, { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
}, { immediate: true });

watch([image, count], () => { palette.value = pixels ? extractPalette(pixels, count.value) : []; }, { immediate: true });

const listing = computed(() => palette.value.map((colour) => `${colour.hex}  ${colour.rgb}`).join('\n'));

async function copy(hex) {
    if (await copyText(hex)) {
        copied.value = hex;
        setTimeout(() => { if (copied.value === hex) copied.value = ''; }, 1200);
    }
}
</script>

<style scoped>
.imt-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; }
.imt-swatch { display: flex; flex-direction: column; gap: 2px; padding: 0 0 8px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); cursor: pointer; overflow: hidden; text-align: left; }
.imt-swatch:hover, .imt-swatch:focus-visible { border-color: var(--brand); }
.imt-swatch__chip { display: block; height: 64px; margin-bottom: 6px; }
.imt-swatch__hex { padding: 0 10px; font-family: var(--font-mono); font-size: 13px; font-weight: 600; color: var(--ink); }
.imt-swatch__meta { padding: 0 10px; font-size: 11.5px; color: var(--ink-2); }
</style>
