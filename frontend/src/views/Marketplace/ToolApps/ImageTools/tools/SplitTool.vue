<template>
    <div class="imt-tool">
        <ImagePicker v-if="!image" :error="error" :loading="loading" @files="(files) => load(files[0])" />
        <template v-else>
            <FileBar :file="file" :width="image.width" :height="image.height" @clear="clear" />
            <div class="imt-split">
                <div class="imt-panel">
                    <div class="imt-row">
                        <label class="imt-field">
                            <span class="imt-label">{{ $t('ImageTools.rows') }}</span>
                            <input v-model.number="rows" type="number" min="1" max="20" class="ah-input imt-num" data-test="split-rows" />
                        </label>
                        <label class="imt-field">
                            <span class="imt-label">{{ $t('ImageTools.columns') }}</span>
                            <input v-model.number="cols" type="number" min="1" max="20" class="ah-input imt-num" data-test="split-cols" />
                        </label>
                    </div>
                    <p class="imt-stats">{{ $t('ImageTools.tiles_count', { count: tiles.length, width: tiles[0]?.w || 0, height: tiles[0]?.h || 0 }) }}</p>
                    <p v-if="runError" class="imt-error" role="alert">{{ errorText(t, runError) }}</p>
                    <div class="imt-actions">
                        <button type="button" class="ah-btn ah-btn--primary" data-test="image-download" :disabled="working || tiles.length < 2" @click="run">
                            {{ working ? $t('ToolApps.processing') : $t('ImageTools.split_action', { count: tiles.length }) }}
                        </button>
                    </div>
                </div>
                <div class="imt-stage">
                    <div class="imt-gridview">
                        <img :src="url" :alt="$t('ImageTools.preview')" />
                        <span v-for="tile in tiles" :key="`${tile.row}-${tile.col}`" class="imt-gridview__cell" :style="cellStyle(tile)"></span>
                    </div>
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
import { useImageFile, errorText } from '../lib/useImage';
import { encodeCanvas } from '../lib/canvas';
import { renderCrop } from '../lib/render';
import { gridTiles } from '../lib/geometry';
import { baseName, extFor, outputTypeFor } from '../lib/formats';

const emit = defineEmits(['done']);
const { t } = useI18n();
const { file, image, url, error, loading, load, clear } = useImageFile();

const rows = ref(3);
const cols = ref(3);
const working = ref(false);
const runError = shallowRef(null);

const tiles = computed(() => (image.value ? gridTiles(image.value.width, image.value.height, Math.min(20, rows.value), Math.min(20, cols.value)) : []));

const cellStyle = (tile) => ({
    left: `${(tile.x / image.value.width) * 100}%`,
    top: `${(tile.y / image.value.height) * 100}%`,
    width: `${(tile.w / image.value.width) * 100}%`,
    height: `${(tile.h / image.value.height) * 100}%`,
});

async function run() {
    working.value = true;
    runError.value = null;
    try {
        const type = outputTypeFor(file.value.type);
        const base = baseName(file.value.name);
        const files = [];
        for (const tile of tiles.value) {
            const data = await encodeCanvas(renderCrop(image.value.source, tile), type, 0.92);
            files.push({ name: `${base}_r${tile.row}_c${tile.col}.${extFor(type)}`, data, type });
        }
        emit('done', { files, zipName: `${base}-tiles.zip` });
    } catch (e) {
        runError.value = e;
    } finally {
        working.value = false;
    }
}
</script>

<style scoped>
.imt-gridview { position: relative; display: inline-block; line-height: 0; max-width: 100%; }
.imt-gridview__cell { position: absolute; box-sizing: border-box; border: 1px dashed var(--on-brand); outline: 1px dashed var(--brand); outline-offset: -2px; }
</style>
