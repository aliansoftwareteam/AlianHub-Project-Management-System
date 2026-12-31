<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <FormatSelect v-model="type" />
                    <RangeField v-if="lossy" v-model="quality" :label="$t('ImageTools.quality')" :min="1" suffix="%" />
                    <ColourField v-if="!keepsAlpha" v-model="background" :label="$t('ImageTools.background')" />
                    <p v-if="!keepsAlpha" class="imt-note">{{ $t('ImageTools.no_transparency') }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working" @click="run">
                            {{ working ? $t('ToolApps.processing') : $t('ImageTools.convert_to', { format: formatOf(type)?.label }) }}
                        </button>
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
import { ref, shallowRef, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import FormatSelect from '../components/FormatSelect.vue';
import RangeField from '../components/RangeField.vue';
import ColourField from '../components/ColourField.vue';
import { useImageFile, errorText } from '../lib/useImage';
import { encodeCanvas } from '../lib/canvas';
import { renderScaled } from '../lib/render';
import { formatOf, renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();

const type = ref('image/webp');
const quality = ref(90);
const background = ref(COLOURS.white);
const working = ref(false);
const runError = shallowRef(null);

const lossy = computed(() => Boolean(formatOf(type.value)?.lossy));
const keepsAlpha = computed(() => Boolean(formatOf(type.value)?.alpha));

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const canvas = renderScaled(image.value.source, image.value.width, image.value.height, keepsAlpha.value ? null : background.value);
        const data = await encodeCanvas(canvas, type.value, lossy.value ? quality.value / 100 : undefined);
        emit('done', { data, filename: renameFile(file.value.name, '', type.value), type: type.value });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>
