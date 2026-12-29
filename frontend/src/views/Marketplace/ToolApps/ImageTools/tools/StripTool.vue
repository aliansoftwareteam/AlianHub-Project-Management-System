<template>
    <div class="imt-tool">
        <ImagePicker multiple @files="add" />
        <template v-if="items.length">
            <ul class="imt-list" data-test="strip-list">
                <li v-for="(item, i) in items" :key="item.id">
                    <span class="imt-grow">{{ item.file.name }}</span>
                    <template v-if="item.error">
                        <span class="imt-badge imt-badge--warn">{{ errorText(t, item.error) }}</span>
                    </template>
                    <template v-else-if="item.result">
                        <span v-for="key in item.found" :key="key" class="imt-badge" :class="{ 'imt-badge--warn': key === 'gps' }">{{ $t(`ImageTools.has_${key}`) }}</span>
                        <span v-if="!item.found.length" class="imt-badge">{{ $t('ImageTools.strip_none_found') }}</span>
                        <span class="imt-note">{{ formatBytes(item.file.size) }} → {{ formatBytes(item.result.size) }}</span>
                        <span class="imt-badge imt-badge--ok" :title="item.reencoded ? $t('ImageTools.strip_reencoded') : $t('ImageTools.strip_lossless')">
                            {{ item.reencoded ? $t('ImageTools.strip_reencoded_short') : $t('ImageTools.strip_lossless_short') }}
                        </span>
                    </template>
                    <span v-else class="imt-note">{{ $t('ToolApps.processing') }}</span>
                    <button type="button" class="imt-icon-btn" :aria-label="$t('ImageTools.remove_file')" :title="$t('ImageTools.remove_file')" @click="items.splice(i, 1)">×</button>
                </li>
            </ul>
            <p class="imt-note">{{ $t('ImageTools.strip_note') }}</p>
            <div class="imt-actions">
                <button type="button" class="ah-btn ah-btn--secondary" @click="items = []">{{ $t('ToolApps.clear') }}</button>
                <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="!ready.length" @click="download">
                    {{ ready.length > 1 ? $t('ToolApps.download_all') : $t('ToolApps.download') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatBytes } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import { errorText } from '../lib/useImage';
import { readBytes, loadImage, assertSize, encodeCanvas } from '../lib/canvas';
import { readMetadata } from '../lib/exif';
import { stripMetadata } from '../lib/stripMetadata';
import { renderScaled } from '../lib/render';
import { outputTypeFor, renameFile, sniffMime } from '../lib/formats';

const emit = defineEmits(['done']);
const { t } = useI18n();
const items = ref([]);
let nextId = 0;

const ready = computed(() => items.value.filter((item) => item.result));

/* A rotated photo relies on its orientation tag, so it is redrawn upright instead of losing the tag. */
async function clean(file) {
    const bytes = await readBytes(file);
    const meta = readMetadata(bytes);
    const found = ['exif', 'gps', 'xmp', 'iptc', 'comment', 'text'].filter((key) => meta.has[key]);
    const stripped = meta.orientation === 1 ? stripMetadata(bytes) : null;
    if (stripped) return { found, result: new Blob([stripped.bytes], { type: stripped.format }), type: stripped.format, reencoded: false };
    const image = await loadImage(file);
    try {
        assertSize(image.width, image.height);
        const type = outputTypeFor(sniffMime(bytes) || file.type);
        const result = await encodeCanvas(renderScaled(image.source, image.width, image.height), type, 0.95);
        return { found, result, type, reencoded: true };
    } finally {
        image.close();
    }
}

async function add(files) {
    const added = files.map((file) => ({ id: ++nextId, file, found: [], result: null, type: '', reencoded: false, error: null }));
    items.value = [...items.value, ...added];
    for (const entry of added) {
        const item = items.value.find((candidate) => candidate.id === entry.id);
        if (!item) continue;
        try { Object.assign(item, await clean(item.file)); } catch (e) { item.error = e; }
    }
}

function download() {
    emit('done', { files: ready.value.map((item) => ({ name: renameFile(item.file.name, 'clean', item.type), data: item.result, type: item.type })), zipName: 'clean-images.zip' });
}
</script>
