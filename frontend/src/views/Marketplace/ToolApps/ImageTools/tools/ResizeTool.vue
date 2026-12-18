<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <SegmentedChoice v-model="mode" :label="$t('ImageTools.resize_by')" :options="modes" />
                    <template v-if="mode === 'pixels'">
                        <div class="imt-row">
                            <label class="imt-field">
                                <span class="imt-label">{{ $t('ImageTools.width') }}</span>
                                <input :value="width" type="number" min="1" :max="MAX_SIDE" class="ah-input imt-num" data-test="resize-width" @input="setSide('width', $event.target.value)" />
                            </label>
                            <label class="imt-field">
                                <span class="imt-label">{{ $t('ImageTools.height') }}</span>
                                <input :value="height" type="number" min="1" :max="MAX_SIDE" class="ah-input imt-num" data-test="resize-height" @input="setSide('height', $event.target.value)" />
                            </label>
                        </div>
                        <label class="imt-check">
                            <input v-model="lock" type="checkbox" class="ah-check" />
                            {{ $t('ImageTools.keep_ratio') }}
                        </label>
                    </template>
                    <RangeField v-else v-model="percent" :label="$t('ImageTools.scale')" :min="1" :max="400" suffix="%" />
                    <p class="imt-stats">{{ $t('ImageTools.new_size', { width: target.width, height: target.height }) }}</p>
                    <p v-if="problem" class="imt-error" role="alert">{{ $t('ImageTools.too_large', { max: MAX_MEGAPIXELS, side: MAX_SIDE }) }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working || Boolean(problem)" @click="run">{{ $t('ImageTools.resize_action') }}</button>
                    </div>
                </div>
                <div class="imt-stage">
                    <img :src="url" :alt="$t('ImageTools.preview')" />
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
import RangeField from '../components/RangeField.vue';
import SegmentedChoice from '../components/SegmentedChoice.vue';
import { useImageFile, errorText } from '../lib/useImage';
import { encodeCanvas } from '../lib/canvas';
import { renderScaled } from '../lib/render';
import { resizeTarget, linkedSide } from '../lib/geometry';
import { MAX_SIDE, MAX_MEGAPIXELS, outputTypeFor, renameFile, sizeProblem } from '../lib/formats';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();

const modes = computed(() => [{ value: 'pixels', label: t('ImageTools.pixels') }, { value: 'percent', label: t('ImageTools.percent') }]);
const mode = ref('pixels');
const width = ref(0);
const height = ref(0);
const lock = ref(true);
const percent = ref(50);
const working = ref(false);
const runError = shallowRef(null);

watch(image, (next) => {
    width.value = next?.width || 0;
    height.value = next?.height || 0;
});

function setSide(side, value) {
    const number = Math.round(Number(value) || 0);
    if (side === 'width') width.value = number; else height.value = number;
    if (lock.value && image.value && number) {
        const other = linkedSide(image.value, number, side);
        if (side === 'width') height.value = other; else width.value = other;
    }
}

const target = computed(() => (image.value
    ? resizeTarget(image.value, { mode: mode.value, width: width.value, height: height.value, percent: percent.value, lock: false })
    : { width: 0, height: 0 }));
const problem = computed(() => sizeProblem(target.value.width, target.value.height));

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type);
        const canvas = renderScaled(image.value.source, target.value.width, target.value.height);
        const data = await encodeCanvas(canvas, type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, `${target.value.width}x${target.value.height}`, type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
