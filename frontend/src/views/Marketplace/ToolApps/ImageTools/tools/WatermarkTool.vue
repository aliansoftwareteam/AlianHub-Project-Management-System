<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <SegmentedChoice v-model="opts.mode" :options="modes" test="wm-mode" />
                    <template v-if="opts.mode === 'text'">
                        <label class="imt-field">
                            <span class="imt-label">{{ $t('ImageTools.watermark_text') }}</span>
                            <input v-model="opts.text" class="ah-input" :placeholder="$t('ImageTools.watermark_placeholder')" data-test="wm-text" />
                        </label>
                        <RangeField v-model="opts.fontSize" :label="$t('ImageTools.text_size')" :min="1" :max="30" suffix="%" />
                        <ColourField v-model="opts.colour" :label="$t('ImageTools.colour')" />
                    </template>
                    <template v-else>
                        <div class="imt-field">
                            <span class="imt-label">{{ $t('ImageTools.logo') }}</span>
                            <FileBar v-if="logo.image.value" :file="logo.file.value" :width="logo.image.value.width" :height="logo.image.value.height" @clear="logo.clear" />
                            <ImagePicker v-else :label="$t('ImageTools.drop_logo')" :error="logo.error.value" @files="(files) => logo.load(files[0])" />
                        </div>
                        <RangeField v-model="opts.logoScale" :label="$t('ImageTools.logo_size')" :min="2" :max="100" suffix="%" />
                    </template>
                    <RangeField v-model="opts.opacity" :label="$t('ImageTools.opacity')" :min="0.05" :max="1" :step="0.05" />
                    <RangeField v-model="opts.rotation" :label="$t('ImageTools.angle')" :min="-90" :max="90" suffix="°" />
                    <div class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.position') }}</span>
                        <div class="imt-row">
                            <div class="imt-grid9" role="radiogroup" :aria-label="$t('ImageTools.position')">
                                <button
                                    v-for="position in POSITIONS"
                                    :key="position"
                                    type="button"
                                    role="radio"
                                    :aria-checked="opts.position === position"
                                    :aria-label="$t(`ImageTools.pos_${position.replace('-', '_')}`)"
                                    :title="$t(`ImageTools.pos_${position.replace('-', '_')}`)"
                                    :class="{ 'is-on': opts.position === position }"
                                    @click="opts.position = position"
                                >•</button>
                            </div>
                            <label class="imt-check">
                                <input type="checkbox" class="ah-check" :checked="opts.position === 'tile'" data-test="wm-tile" @change="opts.position = $event.target.checked ? 'tile' : 'bottom-right'" />
                                {{ $t('ImageTools.tile') }}
                            </label>
                        </div>
                    </div>
                    <RangeField v-if="opts.position === 'tile'" v-model="opts.gap" :label="$t('ImageTools.tile_gap')" :min="0" :max="50" suffix="%" />
                    <RangeField v-else v-model="opts.margin" :label="$t('ImageTools.margin')" :min="0" :max="20" suffix="%" />
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working || !ready" @click="run">{{ $t('ToolApps.download') }}</button>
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
import { renderWatermark } from '../lib/render';
import { POSITIONS } from '../lib/geometry';
import { outputTypeFor, renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();
const logo = useImageFile();
const { schedule } = useLatestRun(60);

const modes = computed(() => [{ value: 'text', label: t('ImageTools.mode_text') }, { value: 'image', label: t('ImageTools.mode_image') }]);
const opts = reactive({ mode: 'text', text: '', fontSize: 6, colour: COLOURS.watermark, opacity: 0.5, rotation: 0, position: 'bottom-right', margin: 3, gap: 12, logoScale: 20 });
const preview = shallowRef(null);
const working = ref(false);
const runError = shallowRef(null);

const ready = computed(() => (opts.mode === 'image' ? Boolean(logo.image.value) : Boolean(opts.text.trim())));

watch([image, () => ({ ...opts }), logo.image], () => {
    if (!image.value) { preview.value = null; return; }
    schedule((current) => {
        const scale = previewScale(image.value.width, image.value.height, 900);
        const canvas = renderWatermark(image.value.source, Math.round(image.value.width * scale), Math.round(image.value.height * scale), { ...opts }, logo.image.value);
        if (current()) preview.value = canvas;
    });
}, { immediate: true, deep: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type);
        const canvas = renderWatermark(image.value.source, image.value.width, image.value.height, { ...opts }, logo.image.value);
        const data = await encodeCanvas(canvas, type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'watermarked', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
