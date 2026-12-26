<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <div class="imt-actions">
                        <button v-for="preset in PRESETS" :key="preset.key" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="apply(preset.values)">
                            {{ $t(`ImageTools.preset_${preset.key}`) }}
                        </button>
                    </div>
                    <RangeField v-for="slider in SLIDERS" :key="slider.key" v-model="adjust[slider.key]" :label="$t(`ImageTools.adjust_${slider.key}`)" :min="slider.min" :max="slider.max" :test="`adjust-${slider.key}`" />
                    <label class="imt-check">
                        <input v-model="adjust.invert" type="checkbox" class="ah-check" />
                        {{ $t('ImageTools.adjust_invert') }}
                    </label>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--secondary" @click="apply({})">{{ $t('ImageTools.reset') }}</button>
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working" @click="run">
                            {{ working ? $t('ToolApps.processing') : $t('ToolApps.download') }}
                        </button>
                    </div>
                </div>
                <div class="imt-stage">
                    <CanvasView :canvas="preview" />
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, reactive, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import RangeField from '../components/RangeField.vue';
import CanvasView from '../components/CanvasView.vue';
import { useImageFile, useLatestRun, errorText } from '../lib/useImage';
import { encodeCanvas, previewScale } from '../lib/canvas';
import { renderAdjust } from '../lib/render';
import { NEUTRAL_ADJUSTMENTS } from '../lib/pixels';
import { outputTypeFor, renameFile } from '../lib/formats';

const SLIDERS = [
    { key: 'brightness', min: -100, max: 100 },
    { key: 'contrast', min: -100, max: 100 },
    { key: 'saturation', min: -100, max: 100 },
    { key: 'grayscale', min: 0, max: 100 },
    { key: 'sepia', min: 0, max: 100 },
    { key: 'blur', min: 0, max: 20 },
    { key: 'sharpen', min: 0, max: 100 },
];
const PRESETS = [
    { key: 'mono', values: { grayscale: 100, contrast: 10 } },
    { key: 'vintage', values: { sepia: 60, contrast: -10, saturation: -20, brightness: 5 } },
    { key: 'vivid', values: { saturation: 40, contrast: 15 } },
    { key: 'soft', values: { blur: 2, brightness: 8, contrast: -10 } },
    { key: 'crisp', values: { sharpen: 60, contrast: 10 } },
];

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();
const { schedule } = useLatestRun(80);

const adjust = reactive({ ...NEUTRAL_ADJUSTMENTS });
const preview = shallowRef(null);
const working = ref(false);
const runError = shallowRef(null);

function apply(values) {
    Object.assign(adjust, NEUTRAL_ADJUSTMENTS, values);
}

watch([image, () => ({ ...adjust })], () => {
    if (!image.value) { preview.value = null; return; }
    schedule((current) => {
        const scale = previewScale(image.value.width, image.value.height, 800);
        const canvas = renderAdjust(image.value.source, Math.round(image.value.width * scale), Math.round(image.value.height * scale), { ...adjust });
        if (current()) preview.value = canvas;
    });
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    // The full-size pass blocks the page, so let the button show it is working first.
    await new Promise((resolve) => setTimeout(resolve, 20));
    try {
        const type = outputTypeFor(file.value.type);
        const canvas = renderAdjust(image.value.source, image.value.width, image.value.height, { ...adjust });
        const data = await encodeCanvas(canvas, type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'edited', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
