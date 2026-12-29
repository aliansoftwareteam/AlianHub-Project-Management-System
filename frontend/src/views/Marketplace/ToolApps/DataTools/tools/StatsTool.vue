<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="stats.length">
            <p class="dtk-note">{{ $t('DataTools.row_count', { count: table.body.length }, table.body.length) }}</p>
            <DataTable :header="statHeader" :rows="statRows" :limit="MAX_COLS" data-test="stats-table" />
            <div class="dtk-actions">
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="tool-download" @click="download">{{ $t('DataTools.download_stats') }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import DataInput from '../parts/DataInput.vue';
import DataTable from '../parts/DataTable.vue';
import { parseCsv, splitTable, toCsv, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { columnStats } from '../lib/table';
import { baseName } from '../lib/io';

const emit = defineEmits(['done']);
const { t } = useI18n();
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const table = computed(() => splitTable(parsed.value.rows, header.value));
const stats = computed(() => columnStats(table.value.header, table.value.body));

const FIELDS = ['name', 'type', 'count', 'empty', 'unique', 'sum', 'mean', 'median', 'min', 'max', 'stdDev'];
const statHeader = computed(() => FIELDS.map((field) => t(`DataTools.stat_${field}`)));
const show = (value) => (value === null || value === undefined ? '' : String(value));
const statRows = computed(() => stats.value.map((column) => FIELDS.map((field) => {
    if (field === 'type') return t(column.numeric ? 'DataTools.type_number' : 'DataTools.type_text');
    return show(column[field]);
})));

function download() {
    emit('done', { data: toCsv([statHeader.value, ...statRows.value]), filename: `${baseName(fileName.value)}-stats.csv`, type: 'text/csv' });
}
</script>
