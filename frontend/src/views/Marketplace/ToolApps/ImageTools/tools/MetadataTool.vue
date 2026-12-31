<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => open(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="close" />
            <div class="imt-split">
                <div class="imt-panel">
                    <img :src="url" :alt="$t('ImageTools.preview')" class="imt-thumb" />
                    <div class="imt-row">
                        <span v-for="flag in flags" :key="flag.key" class="imt-badge" :class="flag.on ? (flag.key === 'gps' ? 'imt-badge--warn' : 'imt-badge--ok') : ''">
                            {{ $t(`ImageTools.has_${flag.key}`) }}: {{ flag.on ? $t('ImageTools.yes') : $t('ImageTools.no') }}
                        </span>
                    </div>
                    <p v-if="meta?.gps" class="imt-note">{{ $t('ImageTools.gps_warning') }}</p>
                    <OutputBox :value="json" :label="$t('ImageTools.as_json')" :filename="`${baseName(file.name)}-metadata.json`" mime="application/json" :rows="6" />
                </div>
                <div class="imt-panel" data-test="metadata-table">
                    <h3>{{ $t('ImageTools.summary') }}</h3>
                    <table class="imt-table">
                        <tbody>
                            <tr v-for="row in summary" :key="row.key">
                                <th scope="row">{{ $t(`ImageTools.meta_${row.key}`) }}</th>
                                <td>{{ row.value }}</td>
                            </tr>
                        </tbody>
                    </table>
                    <template v-if="allTags.length">
                        <h3>{{ $t('ImageTools.all_tags') }}</h3>
                        <table class="imt-table">
                            <tbody>
                                <tr v-for="[name, value] in allTags" :key="name">
                                    <th scope="row">{{ name }}</th>
                                    <td>{{ value }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </template>
                    <p v-else class="imt-note" data-test="metadata-none">{{ $t('ImageTools.no_exif') }}</p>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { shallowRef, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox, formatBytes } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import FileBar from '../components/FileBar.vue';
import { useImageFile } from '../lib/useImage';
import { readBytes } from '../lib/canvas';
import { readMetadata, formatTag } from '../lib/exif';
import { baseName } from '../lib/formats';

const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();
const meta = shallowRef(null);

async function open(next) {
    meta.value = null;
    if (await load(next)) meta.value = readMetadata(await readBytes(next));
}

function close() {
    meta.value = null;
    clear();
}

const flags = computed(() => ['exif', 'gps', 'xmp', 'icc', 'iptc'].map((key) => ({ key, on: Boolean(meta.value?.has[key]) })));

const summary = computed(() => {
    if (!file.value || !image.value) return [];
    const tags = meta.value?.tags || {};
    const camera = [tags.Make, tags.Model].filter(Boolean).join(' ');
    const lens = [tags.LensMake, tags.LensModel].filter(Boolean).join(' ');
    const gps = meta.value?.gps;
    const rows = [
        ['type', meta.value?.format || file.value.type],
        ['size', formatBytes(file.value.size)],
        ['dimensions', t('ImageTools.dimensions', { width: image.value.width, height: image.value.height })],
        ['camera', camera],
        ['lens', lens],
        ['taken', tags.DateTimeOriginal || tags.DateTime],
        ['exposure', formatTag('ExposureTime', tags.ExposureTime)],
        ['aperture', formatTag('FNumber', tags.FNumber)],
        ['iso', formatTag('ISO', tags.ISO)],
        ['focal', formatTag('FocalLength', tags.FocalLength)],
        ['software', tags.Software],
        ['author', tags.Artist || tags.OwnerName],
        ['copyright', tags.Copyright],
        ['location', gps ? `${gps.latitude}, ${gps.longitude}` : ''],
        ['altitude', gps && gps.altitude !== null ? `${gps.altitude} m` : ''],
        ['orientation', meta.value?.orientation > 1 ? String(meta.value.orientation) : ''],
    ];
    return rows.filter(([, value]) => value).map(([key, value]) => ({ key, value }));
});

const allTags = computed(() => Object.entries(meta.value?.tags || {}).map(([name, value]) => [name, formatTag(name, value)]).filter(([, value]) => value));

const json = computed(() => (meta.value && image.value
    ? JSON.stringify({ file: file.value.name, type: meta.value.format, bytes: file.value.size, width: image.value.width, height: image.value.height, gps: meta.value.gps, tags: meta.value.tags }, null, 2)
    : ''));
</script>
