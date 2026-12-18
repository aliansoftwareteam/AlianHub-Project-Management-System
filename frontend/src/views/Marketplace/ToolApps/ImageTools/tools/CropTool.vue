<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.aspect_ratio') }}</span>
                        <select v-model="ratioKey" class="ah-input" data-test="crop-ratio">
                            <option v-for="option in ratios" :key="option.key" :value="option.key">{{ option.label }}</option>
                        </select>
                    </label>
                    <SegmentedChoice v-model="shape" :label="$t('ImageTools.shape')" :options="shapes" test="crop-shape" />
                    <div class="imt-row">
                        <label v-for="side in ['x', 'y', 'w', 'h']" :key="side" class="imt-field">
                            <span class="imt-label">{{ $t(`ImageTools.crop_${side}`) }}</span>
                            <input :value="rect[side]" type="number" min="0" class="ah-input imt-num" @change="setSide(side, $event.target.value)" />
                        </label>
                    </div>
                    <p class="imt-note">{{ $t('ImageTools.crop_hint') }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--secondary" @click="reset">{{ $t('ImageTools.reset') }}</button>
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working" @click="run">{{ $t('ImageTools.crop_action') }}</button>
                    </div>
                </div>
                <div class="imt-stage">
                    <RegionSelect v-model="regions" :src="url" :width="image.width" :height="image.height" :ratio="ratio" :circle="shape === 'circle'" />
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import SegmentedChoice from '../components/SegmentedChoice.vue';
import RegionSelect from '../components/RegionSelect.vue';
import { useImageFile, errorText } from '../lib/useImage';
import { encodeCanvas } from '../lib/canvas';
import { renderCrop } from '../lib/render';
import { clampRect, largestRect, applyRatio } from '../lib/geometry';
import { outputTypeFor, renameFile } from '../lib/formats';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();

const RATIOS = [['free', 0], ['1:1', 1], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9], ['3:4', 3 / 4], ['4:5', 4 / 5], ['9:16', 9 / 16]];
const ratios = computed(() => RATIOS.map(([key]) => ({ key, label: key === 'free' ? t('ImageTools.ratio_free') : key })));
const shapes = computed(() => [{ value: 'rect', label: t('ImageTools.shape_rect') }, { value: 'circle', label: t('ImageTools.shape_circle') }]);

const ratioKey = ref('free');
const shape = ref('rect');
const regions = ref([]);
const working = ref(false);
const runError = shallowRef(null);

const ratio = computed(() => RATIOS.find(([key]) => key === ratioKey.value)?.[1] || 0);
const rect = computed(() => regions.value[0] || { x: 0, y: 0, w: image.value?.width || 0, h: image.value?.height || 0 });

function reset() {
    regions.value = image.value ? [largestRect(image.value.width, image.value.height, ratio.value)] : [];
}

watch(image, reset);
watch(ratio, (next) => {
    if (image.value) regions.value = [applyRatio(rect.value, next, image.value.width, image.value.height)];
});
watch(shape, (next) => { if (next === 'circle' && ratioKey.value === 'free') ratioKey.value = '1:1'; });

function setSide(side, value) {
    const next = { ...rect.value, [side]: Math.round(Number(value) || 0) };
    if (ratio.value && side === 'w') next.h = next.w / ratio.value;
    if (ratio.value && side === 'h') next.w = next.h * ratio.value;
    regions.value = [clampRect(next, image.value.width, image.value.height)];
}

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const circle = shape.value === 'circle';
        const type = outputTypeFor(file.value.type, { needsAlpha: circle });
        const data = await encodeCanvas(renderCrop(image.value.source, rect.value, { circle }), type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'cropped', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
