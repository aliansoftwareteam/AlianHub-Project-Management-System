<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <RangeField v-model="opts.padding" :label="$t('ImageTools.padding')" :min="0" :max="maxSpace" suffix=" px" test="border-padding" />
                    <template v-if="opts.padding">
                        <label class="imt-check">
                            <input v-model="clearPadding" type="checkbox" class="ah-check" />
                            {{ $t('ImageTools.transparent_padding') }}
                        </label>
                        <ColourField v-if="!clearPadding" v-model="opts.paddingColour" :label="$t('ImageTools.padding_colour')" />
                    </template>
                    <RangeField v-model="opts.border" :label="$t('ImageTools.border_width')" :min="0" :max="maxSpace" suffix=" px" test="border-width" />
                    <ColourField v-if="opts.border" v-model="opts.borderColour" :label="$t('ImageTools.border_colour')" />
                    <RangeField v-model="opts.radius" :label="$t('ImageTools.corner_radius')" :min="0" :max="maxRadius" suffix=" px" test="border-radius" />
                    <p class="imt-stats">{{ $t('ImageTools.new_size', layout) }}</p>
                    <p v-if="needsAlpha" class="imt-note">{{ $t('ImageTools.saved_as_png') }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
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
import { ref, reactive, shallowRef, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import RangeField from '../components/RangeField.vue';
import ColourField from '../components/ColourField.vue';
import CanvasView from '../components/CanvasView.vue';
import { useImageFile, useLatestRun, errorText } from '../lib/useImage';
import { encodeCanvas, previewScale } from '../lib/canvas';
import { renderBorder, borderLayout } from '../lib/render';
import { outputTypeFor, renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();
const { schedule } = useLatestRun(60);

const opts = reactive({ padding: 40, paddingColour: COLOURS.padding, border: 8, borderColour: COLOURS.border, radius: 24 });
const clearPadding = ref(false);
const preview = shallowRef(null);
const working = ref(false);
const runError = shallowRef(null);

const maxSpace = computed(() => Math.max(50, Math.round(Math.min(image.value?.width || 0, image.value?.height || 0) / 2)));
const maxRadius = computed(() => Math.max(50, Math.round(Math.min(layout.value.width, layout.value.height) / 2)));
const layout = computed(() => (image.value ? borderLayout(image.value.width, image.value.height, opts) : { width: 0, height: 0 }));
const needsAlpha = computed(() => opts.radius > 0 || (opts.padding > 0 && clearPadding.value));
const options = () => ({ ...opts, paddingColour: clearPadding.value ? null : opts.paddingColour });

watch([image, () => ({ ...opts }), clearPadding], () => {
    if (!image.value) { preview.value = null; return; }
    schedule((current) => {
        const scale = previewScale(layout.value.width, layout.value.height, 900);
        const canvas = renderBorder(image.value.source, Math.round(image.value.width * scale), Math.round(image.value.height * scale), options(), scale);
        if (current()) preview.value = canvas;
    });
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type, { needsAlpha: needsAlpha.value });
        const data = await encodeCanvas(renderBorder(image.value.source, image.value.width, image.value.height, options()), type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'framed', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
