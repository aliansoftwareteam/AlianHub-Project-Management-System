<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <SegmentedChoice v-model="mode" :label="$t('ImageTools.effect')" :options="modes" test="blur-mode" />
                    <RangeField v-model="strength" :label="$t('ImageTools.strength')" :min="5" :max="100" />
                    <p class="imt-note">{{ $t('ImageTools.blur_hint') }}</p>
                    <p class="imt-stats">{{ $t('ImageTools.areas', { count: regions.length }, regions.length) }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--secondary" :disabled="!regions.length" @click="regions = []">{{ $t('ImageTools.clear_areas') }}</button>
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working || !regions.length" @click="run">{{ $t('ToolApps.download') }}</button>
                    </div>
                </div>
                <div class="imt-stage">
                    <RegionSelect v-model="regions" :src="previewSrc || url" :width="image.width" :height="image.height" multiple />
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
import RegionSelect from '../components/RegionSelect.vue';
import { useImageFile, useObjectUrl, useLatestRun, errorText } from '../lib/useImage';
import { encodeCanvas, canvasToBlob, previewScale } from '../lib/canvas';
import { renderRegions } from '../lib/render';
import { outputTypeFor, renameFile } from '../lib/formats';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();
const { url: previewSrc, set: setPreview } = useObjectUrl();
const { schedule } = useLatestRun(120);

const modes = computed(() => [{ value: 'pixelate', label: t('ImageTools.pixelate') }, { value: 'blur', label: t('ImageTools.blur') }]);
const mode = ref('pixelate');
const strength = ref(40);
const regions = ref([]);
const working = ref(false);
const runError = shallowRef(null);

watch(image, () => { regions.value = []; setPreview(null); });

watch([regions, mode, strength], () => {
    if (!image.value) return;
    schedule(async (current) => {
        const scale = previewScale(image.value.width, image.value.height, 1000);
        const canvas = renderRegions(image.value.source, Math.round(image.value.width * scale), Math.round(image.value.height * scale), regions.value, { mode: mode.value, strength: strength.value, scale });
        const blob = await canvasToBlob(canvas, 'image/png');
        if (current()) setPreview(blob);
    });
}, { deep: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type);
        const canvas = renderRegions(image.value.source, image.value.width, image.value.height, regions.value, { mode: mode.value, strength: strength.value });
        const data = await encodeCanvas(canvas, type, 0.92);
        emit('done', { data, filename: renameFile(file.value.name, 'hidden', type), type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
