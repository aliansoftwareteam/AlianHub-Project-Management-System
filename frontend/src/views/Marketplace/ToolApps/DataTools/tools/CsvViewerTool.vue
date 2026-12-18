<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="table.header.length">
            <div class="dtk-row">
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.filter_rows') }}</span>
                    <input v-model="query" type="search" class="ah-input" data-test="csv-viewer-filter" :placeholder="$t('DataTools.filter_placeholder')" />
                </label>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="tool-download" :disabled="!filtered.length" @click="download">{{ $t('DataTools.download_rows') }}</button>
            </div>
            <DataTable :header="table.header" :rows="filtered" sortable :limit="1000" />
        </template>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import DataInput from '../parts/DataInput.vue';
import DataTable from '../parts/DataTable.vue';
import { parseCsv, splitTable, toCsv, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { baseName } from '../lib/io';

const emit = defineEmits(['done']);
const text = ref('');
const delimiter = ref('auto');
const header = ref(true);
const fileName = ref('');
const query = ref('');

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const table = computed(() => splitTable(parsed.value.rows, header.value));
const filtered = computed(() => {
    const needle = query.value.trim().toLowerCase();
    if (!needle) return table.value.body;
    return table.value.body.filter((row) => row.some((cell) => String(cell).toLowerCase().includes(needle)));
});

function download() {
    const rows = header.value ? [table.value.header, ...filtered.value] : filtered.value;
    emit('done', { data: toCsv(rows), filename: `${baseName(fileName.value)}-filtered.csv`, type: 'text/csv' });
}
</script>
