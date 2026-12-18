<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <label class="imt-check">
                        <input v-model="transparent" type="checkbox" class="ah-check" />
                        {{ $t('ImageTools.transparent_background') }}
                    </label>
                    <ColourField v-if="!transparent" v-model="background" :label="$t('ImageTools.background')" />
                    <RangeField v-model="padding" :label="$t('ImageTools.padding')" :min="0" :max="30" suffix="%" />
                    <RangeField v-model="radius" :label="$t('ImageTools.corner_radius')" :min="0" :max="50" suffix="%" />
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.app_name') }}</span>
                        <input v-model="appName" class="ah-input" :placeholder="$t('ImageTools.app_name_placeholder')" />
                    </label>
                    <p v-if="!square" class="imt-note">{{ $t('ImageTools.favicon_square_note') }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working" @click="run">{{ $t('ImageTools.favicon_action') }}</button>
                    </div>
                    <OutputBox :value="HEAD_TAGS" :label="$t('ImageTools.favicon_html')" :rows="5" />
                </div>
                <div class="imt-stage">
                    <div class="imt-icons" data-test="favicon-previews">
                        <figure v-for="entry in previews" :key="entry.size" class="imt-icons__item">
                            <img :src="entry.url" :width="Math.min(entry.size, 128)" :height="Math.min(entry.size, 128)" :alt="$t('ImageTools.icon_size', { size: entry.size })" />
                            <figcaption>{{ $t('ImageTools.icon_size', { size: entry.size }) }}</figcaption>
                        </figure>
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import RangeField from '../components/RangeField.vue';
import ColourField from '../components/ColourField.vue';
import { useImageFile, useLatestRun, errorText } from '../lib/useImage';
import { canvasToBlob, readBytes } from '../lib/canvas';
import { renderIcon } from '../lib/render';
import { centreSquare } from '../lib/geometry';
import { buildIco, webManifest, ICO_SIZES, ICON_SET, HEAD_TAGS } from '../lib/icons';
import { COLOURS } from '../lib/defaults';

const PREVIEW_SIZES = [16, 32, 48, 180, 512];
const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, error, loading, load, clear } = useImageFile();
const { schedule } = useLatestRun(120);

const transparent = ref(true);
const background = ref(COLOURS.iconBackground);
const padding = ref(0);
const radius = ref(0);
const appName = ref('');
const previews = shallowRef([]);
const working = ref(false);
const runError = shallowRef(null);

const square = computed(() => !image.value || image.value.width === image.value.height);
const iconOptions = () => ({ background: transparent.value ? null : background.value, padding: padding.value, radius: radius.value });
const pngOf = (size) => canvasToBlob(renderIcon(image.value.source, size, centreSquare(image.value), iconOptions()), 'image/png');

function releasePreviews() {
    previews.value.forEach((entry) => URL.revokeObjectURL(entry.url));
    previews.value = [];
}

watch([image, transparent, background, padding, radius], () => {
    if (!image.value) { releasePreviews(); return; }
    schedule(async (current) => {
        const blobs = await Promise.all(PREVIEW_SIZES.map(pngOf));
        if (!current()) return;
        releasePreviews();
        previews.value = PREVIEW_SIZES.map((size, i) => ({ size, url: URL.createObjectURL(blobs[i]) }));
    });
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const files = [];
        for (const entry of ICON_SET) files.push({ name: entry.name, data: await pngOf(entry.size), type: 'image/png' });
        const icoImages = await Promise.all(ICO_SIZES.map(async (size) => ({ size, bytes: await readBytes(await pngOf(size)) })));
        files.unshift({ name: 'favicon.ico', data: new Blob([buildIco(icoImages)], { type: 'image/x-icon' }), type: 'image/x-icon' });
        files.push({ name: 'site.webmanifest', data: webManifest(appName.value.trim() || t('ImageTools.app_name_placeholder'), transparent.value ? COLOURS.iconBackground : background.value), type: 'application/manifest+json' });
        emit('done', { files, zipName: 'favicons.zip' });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}

onBeforeUnmount(releasePreviews);
</script>

<style scoped>
.imt-icons { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: center; gap: 20px; }
.imt-icons__item { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 0; }
.imt-icons__item img { box-shadow: none; image-rendering: auto; }
.imt-icons__item figcaption { font-size: 11.5px; color: var(--ink-2); background: var(--surface); padding: 1px 6px; border-radius: 6px; }
</style>
