<template>
    <div class="imt-tool">
        <ImagePicker multiple @files="add" />
        <div v-if="items.length" class="imt-split">
            <div class="imt-panel">
                <h3>{{ $t('ImageTools.batch_resize') }}</h3>
                <div class="imt-row">
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.max_width') }}</span>
                        <input v-model.number="maxWidth" type="number" min="0" class="ah-input imt-num" :placeholder="$t('ImageTools.keep_size')" data-test="batch-max-width" />
                    </label>
                    <label class="imt-field">
                        <span class="imt-label">{{ $t('ImageTools.max_height') }}</span>
                        <input v-model.number="maxHeight" type="number" min="0" class="ah-input imt-num" :placeholder="$t('ImageTools.keep_size')" />
                    </label>
                </div>
                <p class="imt-note">{{ $t('ImageTools.batch_fit_note') }}</p>
                <FormatSelect v-model="type" keep-option />
                <RangeField v-model="quality" :label="$t('ImageTools.quality')" :min="1" suffix="%" />
                <div class="imt-actions">
                    <button type="button" class="ah-btn ah-btn--secondary" :disabled="working" @click="reset">{{ $t('ToolApps.clear') }}</button>
                    <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working" @click="run">
                        {{ working ? $t('ImageTools.batch_progress', { done: doneCount, total: items.length }) : $t('ImageTools.batch_action', { count: items.length }) }}
                    </button>
                </div>
            </div>
            <ul class="imt-list" data-test="batch-list">
                <li v-for="(item, i) in items" :key="item.id">
                    <img :src="item.url" alt="" />
                    <span class="imt-grow">{{ item.file.name }}</span>
                    <span class="imt-note">{{ formatBytes(item.file.size) }}<template v-if="item.result"> → {{ formatBytes(item.result.size) }}</template></span>
                    <span v-if="item.error" class="imt-badge imt-badge--warn">{{ errorText(t, item.error) }}</span>
                    <span v-else-if="item.result" class="imt-badge imt-badge--ok">✓</span>
                    <button type="button" class="imt-icon-btn" :disabled="working" :aria-label="$t('ImageTools.remove_file')" :title="$t('ImageTools.remove_file')" @click="removeAt(i)">×</button>
                </li>
            </ul>
        </div>
    </div>
</template>

<script setup>
import { ref, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatBytes } from '../../shared';
import ImagePicker from '../components/ImagePicker.vue';
import FormatSelect from '../components/FormatSelect.vue';
import RangeField from '../components/RangeField.vue';
import { errorText } from '../lib/useImage';
import { loadImage, assertSize, encodeCanvas } from '../lib/canvas';
import { renderScaled } from '../lib/render';
import { fitInside } from '../lib/geometry';
import { formatOf, outputTypeFor, renameFile } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const MAX_FILES = 200;
const emit = defineEmits(['done']);
const { t } = useI18n();

const items = ref([]);
const maxWidth = ref(0);
const maxHeight = ref(0);
const type = ref('');
const quality = ref(85);
const working = ref(false);
const doneCount = ref(0);
let nextId = 0;

function add(files) {
    const room = MAX_FILES - items.value.length;
    items.value = [...items.value, ...files.slice(0, room).map((file) => ({ id: ++nextId, file, url: URL.createObjectURL(file), result: null, error: null }))];
}

function removeAt(index) {
    URL.revokeObjectURL(items.value[index].url);
    items.value = items.value.filter((_, i) => i !== index);
}

function reset() {
    items.value.forEach((item) => URL.revokeObjectURL(item.url));
    items.value = [];
}

async function processOne(item) {
    const image = await loadImage(item.file);
    try {
        assertSize(image.width, image.height);
        const size = fitInside(image, maxWidth.value || 0, maxHeight.value || 0);
        const mime = type.value || outputTypeFor(item.file.type);
        const background = formatOf(mime)?.alpha ? null : COLOURS.white;
        const blob = await encodeCanvas(renderScaled(image.source, size.width, size.height, background), mime, formatOf(mime)?.lossy ? quality.value / 100 : undefined);
        return { blob, name: renameFile(item.file.name, '', mime), mime };
    } finally {
        image.close();
    }
}

async function run() {
    working.value = true;
    doneCount.value = 0;
    const files = [];
    for (const item of items.value) {
        try {
            const out = await processOne(item);
            item.result = out.blob;
            item.error = null;
            files.push({ name: out.name, data: out.blob, type: out.mime });
        } catch (e) {
            item.result = null;
            item.error = e;
        }
        doneCount.value++;
    }
    working.value = false;
    if (files.length) emit('done', { files, zipName: 'images.zip' });
}

onBeforeUnmount(reset);
</script>
