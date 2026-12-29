<template>
    <div class="imt-tool">
        <ImagePicker multiple :error="addError" @files="add" />
        <div v-if="items.length" class="imt-split">
            <div class="imt-panel">
                <SegmentedChoice v-model="opts.direction" :label="$t('ImageTools.direction')" :options="directions" test="combine-direction" />
                <SegmentedChoice v-model="opts.align" :label="$t('ImageTools.align')" :options="aligns" />
                <label class="imt-check">
                    <input v-model="opts.match" type="checkbox" class="ah-check" />
                    {{ opts.direction === 'horizontal' ? $t('ImageTools.match_height') : $t('ImageTools.match_width') }}
                </label>
                <RangeField v-model="opts.gap" :label="$t('ImageTools.gap')" :min="0" :max="200" suffix=" px" />
                <label class="imt-check">
                    <input v-model="transparent" type="checkbox" class="ah-check" />
                    {{ $t('ImageTools.transparent_background') }}
                </label>
                <ColourField v-if="!transparent" v-model="background" :label="$t('ImageTools.background')" />
                <ul class="imt-list">
                    <li v-for="(item, i) in items" :key="item.id">
                        <img :src="item.url" alt="" />
                        <span class="imt-grow">{{ item.file.name }}</span>
                        <button type="button" class="imt-icon-btn" :disabled="i === 0" :aria-label="$t('ImageTools.move_up')" :title="$t('ImageTools.move_up')" @click="move(i, -1)">↑</button>
                        <button type="button" class="imt-icon-btn" :disabled="i === items.length - 1" :aria-label="$t('ImageTools.move_down')" :title="$t('ImageTools.move_down')" @click="move(i, 1)">↓</button>
                        <button type="button" class="imt-icon-btn" :aria-label="$t('ImageTools.remove_file')" :title="$t('ImageTools.remove_file')" @click="removeAt(i)">×</button>
                    </li>
                </ul>
                <p class="imt-stats">{{ $t('ImageTools.new_size', layout) }}</p>
                <p v-if="problem" class="imt-error" role="alert">{{ $t('ImageTools.too_large', { max: MAX_MEGAPIXELS, side: MAX_SIDE }) }}</p>
                <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                <div class="imt-actions">
                    <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working || items.length < 2 || Boolean(problem)" @click="run">{{ $t('ImageTools.combine_action') }}</button>
                </div>
            </div>
            <div class="imt-stage">
                <CanvasView :canvas="preview" />
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, shallowRef, computed, watch, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import ImagePicker from '../components/ImagePicker.vue';
import RangeField from '../components/RangeField.vue';
import ColourField from '../components/ColourField.vue';
import SegmentedChoice from '../components/SegmentedChoice.vue';
import CanvasView from '../components/CanvasView.vue';
import { useLatestRun, errorText } from '../lib/useImage';
import { loadImage, encodeCanvas, previewScale } from '../lib/canvas';
import { renderStack } from '../lib/render';
import { stackLayout } from '../lib/geometry';
import { MAX_SIDE, MAX_MEGAPIXELS, sizeProblem } from '../lib/formats';
import { COLOURS } from '../lib/defaults';

const MAX_IMAGES = 20;
const emit = defineEmits(['done']);
const { t } = useI18n();
const { schedule } = useLatestRun(60);

const directions = computed(() => [{ value: 'horizontal', label: t('ImageTools.side_by_side') }, { value: 'vertical', label: t('ImageTools.stacked') }]);
const aligns = computed(() => [{ value: 'start', label: t('ImageTools.align_start') }, { value: 'center', label: t('ImageTools.align_center') }, { value: 'end', label: t('ImageTools.align_end') }]);
const opts = reactive({ direction: 'horizontal', align: 'center', match: true, gap: 0 });
const transparent = ref(false);
const background = ref(COLOURS.white);
const items = shallowRef([]);
const preview = shallowRef(null);
const working = ref(false);
const addError = shallowRef(null);
const runError = shallowRef(null);
let nextId = 0;

async function add(files) {
    addError.value = null;
    const added = [];
    for (const file of files.slice(0, MAX_IMAGES - items.value.length)) {
        try {
            const image = await loadImage(file);
            added.push({ id: ++nextId, file, image, url: URL.createObjectURL(file) });
        } catch (e) {
            addError.value = e;
        }
    }
    items.value = [...items.value, ...added];
}

function release(item) {
    item.image.close();
    URL.revokeObjectURL(item.url);
}

function removeAt(index) {
    release(items.value[index]);
    items.value = items.value.filter((_, i) => i !== index);
}

function move(index, step) {
    const next = items.value.slice();
    [next[index], next[index + step]] = [next[index + step], next[index]];
    items.value = next;
}

const layout = computed(() => stackLayout(items.value.map((item) => item.image), opts));
const problem = computed(() => (items.value.length ? sizeProblem(layout.value.width, layout.value.height) : ''));
const fillColour = () => (transparent.value ? null : background.value);

watch([items, () => ({ ...opts }), transparent, background], () => {
    if (!items.value.length || problem.value) { preview.value = null; return; }
    schedule((current) => {
        const scale = previewScale(layout.value.width, layout.value.height, 1000);
        const sizes = items.value.map((item) => ({ width: item.image.width * scale, height: item.image.height * scale }));
        const small = stackLayout(sizes, { ...opts, gap: opts.gap * scale });
        const canvas = renderStack(items.value.map((item) => item.image.source), small, fillColour());
        if (current()) preview.value = canvas;
    });
}, { immediate: true });

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = transparent.value ? 'image/png' : 'image/jpeg';
        const data = await encodeCanvas(renderStack(items.value.map((item) => item.image.source), layout.value, fillColour()), type, 0.92);
        emit('done', { data, filename: type === 'image/png' ? 'combined.png' : 'combined.jpg', type });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}

onBeforeUnmount(() => items.value.forEach(release));
</script>
