<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="rotate-left" @click="turn(-90)">{{ $t('ImageTools.rotate_left') }}</button>
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="rotate-right" @click="turn(90)">{{ $t('ImageTools.rotate_right') }}</button>
                    </div>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :aria-pressed="flipH" @click="flipH = !flipH">{{ $t('ImageTools.flip_horizontal') }}</button>
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :aria-pressed="flipV" @click="flipV = !flipV">{{ $t('ImageTools.flip_vertical') }}</button>
                    </div>
                    <RangeField v-model="angle" :label="$t('ImageTools.angle')" :min="-180" :max="180" suffix="°" test="rotate-angle" />
                    <template v-if="angle % 90 !== 0">
                        <label class="imt-check">
                            <input v-model="transparent" type="checkbox" class="ah-check" />
                            {{ $t('ImageTools.transparent_corners') }}
                        </label>
                        <ColourField v-if="!transparent" v-model="background" :label="$t('ImageTools.background')" />
                    </template>
                    <p class="imt-stats">{{ $t('ImageTools.new_size', size) }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--secondary" @click="reset">{{ $t('ImageTools.reset') }}</button>
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working" @click="run">{{ $t('ToolApps.download') }}</button>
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
import { ref, shallowRef, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import RangeField from '../components/RangeField.vue';
import ColourField from '../components/ColourField.vue';
import CanvasView from '../components/CanvasView.vue';
import { useImageFile, errorText } from '../lib/useImage';
import { encodeCanvas, previewScale } from '../lib/canvas';
import { renderRotate } from '../lib/render';
import { rotatedSize } from '../lib/geometry';
import { outputTypeFor, renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();

const angle = ref(0);
const flipH = ref(false);
const flipV = ref(false);
const transparent = ref(true);
const background = ref(COLOURS.white);
const preview = shallowRef(null);
const working = ref(false);
const runError = shallowRef(null);

const freeAngle = computed(() => angle.value % 90 !== 0);
const size = computed(() => (image.value ? rotatedSize(image.value.width, image.value.height, angle.value) : { width: 0, height: 0 }));
const options = () => ({ angle: angle.value, flipH: flipH.value, flipV: flipV.value, background: freeAngle.value && !transparent.value ? background.value : null });

function turn(step) {
    angle.value = ((((angle.value + step + 180) % 360) + 360) % 360) - 180;
}

function reset() {
    angle.value = 0;
    flipH.value = false;
    flipV.value = false;
}

watch([image, angle, flipH, flipV, transparent, background], () => {
    if (!image.value) { preview.value = null; return; }
    const scale = previewScale(image.value.width, image.value.height, 900);
    preview.value = renderRotate(image.value.source, image.value.width * scale, image.value.height * scale, options());
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type, { needsAlpha: freeAngle.value && transparent.value });
        const data = await encodeCanvas(renderRotate(image.value.source, image.value.width, image.value.height, options()), type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'rotated', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
