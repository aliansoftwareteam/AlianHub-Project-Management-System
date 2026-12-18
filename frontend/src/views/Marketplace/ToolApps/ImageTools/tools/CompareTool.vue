<template>
    <div class="imt-tool">
        <div class="imt-row imt-compare-pick">
            <div v-for="side in sides" :key="side.key" class="imt-field">
                <span class="imt-label">{{ $t(`ImageTools.image_${side.key}`) }}</span>
                <FileBar v-if="side.state.image.value" :file="side.state.file.value" :width="side.state.image.value.width" :height="side.state.image.value.height" @clear="side.state.clear" />
                <ImagePicker v-else :error="side.state.error.value" :loading="side.state.loading.value" @files="(files) => side.state.load(files[0])" />
            </div>
        </div>
        <div v-if="a.image.value && b.image.value" class="imt-split">
            <div class="imt-panel">
                <SegmentedChoice v-model="mode" :label="$t('ImageTools.view')" :options="modes" test="compare-mode" />
                <template v-if="mode === 'slider'">
                    <RangeField v-model="split" :label="$t('ImageTools.divider')" suffix="%" test="compare-split" />
                </template>
                <template v-else>
                    <RangeField v-model="threshold" :label="$t('ImageTools.tolerance')" :min="0" :max="128" />
                    <p class="imt-stats" data-test="compare-result">
                        <strong>{{ $t('ImageTools.changed_pixels', { percent: changedPercent }) }}</strong>
                    </p>
                </template>
                <p v-if="sizesDiffer" class="imt-note">{{ $t('ImageTools.compare_sizes_differ') }}</p>
                <div v-if="mode === 'difference'" class="imt-actions">
                    <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="!diffCanvas" @click="download">{{ $t('ImageTools.download_difference') }}</button>
                </div>
            </div>
            <div class="imt-stage">
                <div v-if="mode === 'slider'" class="imt-compare">
                    <img :src="a.url.value" :alt="$t('ImageTools.image_a')" />
                    <img :src="b.url.value" :alt="$t('ImageTools.image_b')" class="imt-compare__over" :style="{ clipPath: `inset(0 0 0 ${split}%)` }" />
                    <span class="imt-compare__line" :style="{ left: `${split}%` }"></span>
                </div>
                <CanvasView v-else :canvas="diffCanvas" :label="$t('ImageTools.difference')" />
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import RangeField from '../components/RangeField.vue';
import SegmentedChoice from '../components/SegmentedChoice.vue';
import CanvasView from '../components/CanvasView.vue';
import { useImageFile, useLatestRun } from '../lib/useImage';
import { previewScale, context2d, canvasToBlob, makeCanvas } from '../lib/canvas';
import { renderScaled } from '../lib/render';
import { diffPixels } from '../lib/pixels';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const a = useImageFile();
const b = useImageFile();
const sides = [{ key: 'a', state: a }, { key: 'b', state: b }];
const { schedule } = useLatestRun(80);

const modes = computed(() => [{ value: 'slider', label: t('ImageTools.slider') }, { value: 'difference', label: t('ImageTools.difference') }]);
const mode = ref('slider');
const split = ref(50);
const threshold = ref(16);
const changed = ref(0);
const diffCanvas = shallowRef(null);

const sizesDiffer = computed(() => a.image.value && b.image.value && (a.image.value.width !== b.image.value.width || a.image.value.height !== b.image.value.height));
const changedPercent = computed(() => (Math.round(changed.value * 10000) / 100).toString());

/* Both images are drawn at the first image's size, so a resized copy still lines up. */
watch([a.image, b.image, mode, threshold], () => {
    diffCanvas.value = null;
    if (mode.value !== 'difference' || !a.image.value || !b.image.value) return;
    schedule((current) => {
        const scale = previewScale(a.image.value.width, a.image.value.height, 1600);
        const width = Math.max(1, Math.round(a.image.value.width * scale));
        const height = Math.max(1, Math.round(a.image.value.height * scale));
        const pixelsOf = (image) => context2d(renderScaled(image.source, width, height), { willReadFrequently: true }).getImageData(0, 0, width, height).data;
        const diff = diffPixels(pixelsOf(a.image.value), pixelsOf(b.image.value), { threshold: threshold.value, highlight: COLOURS.diff });
        const canvas = makeCanvas(width, height);
        const ctx = context2d(canvas);
        const out = ctx.createImageData(width, height);
        out.data.set(diff.data);
        ctx.putImageData(out, 0, 0);
        if (!current()) return;
        changed.value = diff.ratio;
        diffCanvas.value = canvas;
    });
});

async function download() {
    const data = await canvasToBlob(diffCanvas.value, 'image/png');
    emit('done', { data, filename: 'difference.png', type: 'image/png' });
}
</script>

<style scoped>
.imt-compare-pick { align-items: flex-start; }
.imt-compare-pick > .imt-field { flex: 1 1 280px; }
.imt-compare { position: relative; display: inline-block; line-height: 0; max-width: 100%; }
.imt-compare img { display: block; max-width: 100%; max-height: 62vh; }
.imt-compare__over { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; }
.imt-compare__line { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--brand); pointer-events: none; }
</style>
