<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <FormatSelect v-model="type" lossy-only />
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.quality') }}</span>
                        <span class="imt-range">
                            <input v-model.number="quality" type="range" min="1" max="100" data-test="compress-quality" />
                            <span class="imt-value">{{ quality }}%</span>
                        </span>
                    </label>
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.max_width') }}</span>
                        <input v-model.number="maxWidth" type="number" min="0" :max="image.width" class="ah-input imt-num" :placeholder="$t('ImageTools.keep_size')" />
                    </label>
                    <div class="imt-stats" data-test="compress-stats">
                        <span>{{ $t('ImageTools.original') }}: <strong>{{ formatBytes(file.size) }}</strong></span>
                        <span v-if="result">{{ $t('ImageTools.result') }}: <strong>{{ formatBytes(result.size) }}</strong></span>
                        <span v-if="result" :class="{ 'imt-good': saved > 0 }">{{ $t('ImageTools.saved', { percent: saved }) }}</span>
                    </div>
                    <p v-if="result && saved < 0" class="imt-note">{{ $t('ImageTools.compress_bigger') }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="!result || busy" @click="download">{{ $t('ToolApps.download') }}</button>
                    </div>
                </div>
                <div class="imt-stage">
                    <div class="imt-seg">
                        <button type="button" :class="{ 'is-on': !showOriginal }" @click="showOriginal = false">{{ $t('ImageTools.result') }}</button>
                        <button type="button" :class="{ 'is-on': showOriginal }" @click="showOriginal = true">{{ $t('ImageTools.original') }}</button>
                    </div>
                    <img v-if="showOriginal || resultSrc" :src="showOriginal ? url : resultSrc" :alt="$t('ImageTools.preview')" />
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatBytes } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import FormatSelect from '../components/FormatSelect.vue';
import { useImageFile, useObjectUrl, useLatestRun, errorText } from '../lib/useImage';
import { encodeCanvas } from '../lib/canvas';
import { renderScaled } from '../lib/render';
import { fitInside } from '../lib/geometry';
import { renameFile, savings } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();
const { url: resultSrc, set: setResult } = useObjectUrl();
const { schedule, busy } = useLatestRun(200);

const type = ref('image/jpeg');
const quality = ref(75);
const maxWidth = ref(0);
const showOriginal = ref(false);
const result = shallowRef(null);
const runError = shallowRef(null);

const saved = computed(() => (result.value && file.value ? savings(file.value.size, result.value.size) : 0));

watch(file, (next) => { if (next?.type === 'image/webp') type.value = 'image/webp'; });

watch([image, type, quality, maxWidth], () => {
    result.value = null;
    setResult(null);
    if (!image.value) return;
    schedule(async (current) => {
        try {
            const size = maxWidth.value > 0 ? fitInside(image.value, maxWidth.value, 0) : image.value;
            const background = type.value === 'image/jpeg' ? COLOURS.white : null;
            const blob = await encodeCanvas(renderScaled(image.value.source, size.width, size.height, background), type.value, quality.value / 100);
            if (!current()) return;
            result.value = blob;
            setResult(blob);
            runError.value = null;
        } catch (e) {
            if (current()) runError.value = e;
        }
    });
}, { immediate: true });

function download() {
    emit('done', { data: result.value, filename: renameFile(file.value.name, 'compressed', type.value), type: type.value });
}
</script>
