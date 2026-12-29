<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <SegmentedChoice v-model="opts.mode" :label="$t('ImageTools.text_style')" :options="modes" test="text-mode" />
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.top_text') }}</span>
                        <textarea v-model="opts.top" class="ah-input imt-text" rows="2" data-test="text-top"></textarea>
                    </label>
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.bottom_text') }}</span>
                        <textarea v-model="opts.bottom" class="ah-input imt-text" rows="2" data-test="text-bottom"></textarea>
                    </label>
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.font') }}</span>
                        <select v-model="opts.font" class="ah-input">
                            <option v-for="font in fonts" :key="font" :value="font">{{ $t(`ImageTools.font_${font}`) }}</option>
                        </select>
                    </label>
                    <RangeField v-model="opts.fontSize" :label="$t('ImageTools.text_size')" :min="2" :max="20" suffix="%" />
                    <label class="imt-check">
                        <input v-model="opts.uppercase" type="checkbox" class="ah-check" />
                        {{ $t('ImageTools.uppercase') }}
                    </label>
                    <div class="imt-row">
                        <ColourField v-model="opts.colour" :label="$t('ImageTools.text_colour')" />
                        <ColourField v-if="opts.mode === 'band'" v-model="opts.bandColour" :label="$t('ImageTools.band_colour')" />
                        <ColourField v-else v-model="opts.strokeColour" :label="$t('ImageTools.outline_colour')" />
                    </div>
                    <RangeField v-if="opts.mode !== 'band'" v-model="opts.stroke" :label="$t('ImageTools.outline')" :min="0" :max="30" />
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working || !hasText" @click="run">{{ $t('ToolApps.download') }}</button>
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
import SegmentedChoice from '../components/SegmentedChoice.vue';
import CanvasView from '../components/CanvasView.vue';
import { useImageFile, useLatestRun, errorText } from '../lib/useImage';
import { encodeCanvas, previewScale } from '../lib/canvas';
import { renderText } from '../lib/render';
import { FONTS } from '../lib/textLayout';
import { outputTypeFor, renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();
const { schedule } = useLatestRun(60);

const fonts = Object.keys(FONTS);
const modes = computed(() => [{ value: 'overlay', label: t('ImageTools.text_overlay') }, { value: 'band', label: t('ImageTools.text_band') }]);
const opts = reactive({ mode: 'overlay', top: '', bottom: '', font: 'impact', fontSize: 8, uppercase: true, colour: COLOURS.caption, strokeColour: COLOURS.captionStroke, stroke: 12, bandColour: COLOURS.band });
const preview = shallowRef(null);
const working = ref(false);
const runError = shallowRef(null);

const hasText = computed(() => Boolean(opts.top.trim() || opts.bottom.trim()));

watch(() => opts.mode, (mode) => {
    if (mode === 'band') { opts.colour = COLOURS.bandText; opts.uppercase = false; opts.font = 'sans'; }
    else { opts.colour = COLOURS.caption; opts.uppercase = true; opts.font = 'impact'; }
});

watch([image, () => ({ ...opts })], () => {
    if (!image.value) { preview.value = null; return; }
    schedule((current) => {
        const scale = previewScale(image.value.width, image.value.height, 900);
        const canvas = renderText(image.value.source, Math.round(image.value.width * scale), Math.round(image.value.height * scale), { ...opts });
        if (current()) preview.value = canvas;
    });
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type);
        const data = await encodeCanvas(renderText(image.value.source, image.value.width, image.value.height, { ...opts }), type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'captioned', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
