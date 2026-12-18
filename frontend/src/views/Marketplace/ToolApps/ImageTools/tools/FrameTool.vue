<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <SegmentedChoice v-model="opts.style" :label="$t('ImageTools.frame_style')" :options="styles" test="frame-style" />
                    <SegmentedChoice v-if="opts.style !== 'none'" v-model="opts.theme" :label="$t('ImageTools.frame_theme')" :options="themes" />
                    <label v-if="opts.style !== 'none'" class="imt-field">
                        <span class="imt-label">{{ opts.style === 'browser' ? $t('ImageTools.frame_address') : $t('ImageTools.frame_title') }}</span>
                        <input v-model="opts.label" class="ah-input" :placeholder="opts.style === 'browser' ? $t('ImageTools.frame_address_placeholder') : ''" />
                    </label>
                    <SegmentedChoice v-model="opts.background" :label="$t('ImageTools.background')" :options="backgrounds" />
                    <div v-if="opts.background !== 'transparent'" class="imt-row">
                        <ColourField v-model="opts.from" :label="opts.background === 'gradient' ? $t('ImageTools.colour_from') : $t('ImageTools.colour')" />
                        <ColourField v-if="opts.background === 'gradient'" v-model="opts.to" :label="$t('ImageTools.colour_to')" />
                    </div>
                    <RangeField v-model="opts.padding" :label="$t('ImageTools.padding')" :min="0" :max="maxPadding" suffix=" px" />
                    <RangeField v-model="opts.radius" :label="$t('ImageTools.corner_radius')" :min="0" :max="48" suffix=" px" />
                    <RangeField v-model="opts.shadow" :label="$t('ImageTools.shadow')" :min="0" :max="120" />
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
import SegmentedChoice from '../components/SegmentedChoice.vue';
import CanvasView from '../components/CanvasView.vue';
import { useImageFile, useLatestRun, errorText } from '../lib/useImage';
import { encodeCanvas, previewScale } from '../lib/canvas';
import { renderFrame } from '../lib/render';
import { frameLayout } from '../lib/textLayout';
import { renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();
const { schedule } = useLatestRun(60);

const styles = computed(() => [{ value: 'browser', label: t('ImageTools.frame_browser') }, { value: 'window', label: t('ImageTools.frame_window') }, { value: 'none', label: t('ImageTools.frame_none') }]);
const themes = computed(() => [{ value: 'light', label: t('ImageTools.theme_light') }, { value: 'dark', label: t('ImageTools.theme_dark') }]);
const backgrounds = computed(() => [{ value: 'gradient', label: t('ImageTools.bg_gradient') }, { value: 'solid', label: t('ImageTools.bg_solid') }, { value: 'transparent', label: t('ImageTools.bg_none') }]);
const opts = reactive({ style: 'browser', theme: 'light', label: '', background: 'gradient', from: COLOURS.frameFrom, to: COLOURS.frameTo, padding: 64, radius: 12, shadow: 40 });
const preview = shallowRef(null);
const working = ref(false);
const runError = shallowRef(null);

const maxPadding = computed(() => Math.max(100, Math.round(Math.max(image.value?.width || 0, image.value?.height || 0) / 4)));

watch([image, () => ({ ...opts })], () => {
    if (!image.value) { preview.value = null; return; }
    schedule((current) => {
        const full = frameLayout(image.value, { style: opts.style, padding: opts.padding });
        const scale = previewScale(full.width, full.height, 1000);
        const canvas = renderFrame(image.value.source, Math.round(image.value.width * scale), Math.round(image.value.height * scale), { ...opts }, scale);
        if (current()) preview.value = canvas;
    });
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const data = await encodeCanvas(renderFrame(image.value.source, image.value.width, image.value.height, { ...opts }), 'image/png');
        emit('done', { data, filename: renameFile(file.value.name, 'framed', 'image/png'), type: 'image/png' });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
