<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <div class="dtk-row">
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.sql_table') }}</span>
                <input v-model="table" class="ah-input" data-test="sql-table" :placeholder="tableFallback" />
            </label>
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.sql_dialect') }}</span>
                <select v-model="dialect" class="ah-input">
                    <option value="ansi">{{ $t('DataTools.sql_ansi') }}</option>
                    <option value="mysql">{{ $t('DataTools.sql_mysql') }}</option>
                </select>
            </label>
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.sql_batch') }}</span>
                <input v-model.number="batch" type="number" min="1" max="1000" class="ah-input" />
            </label>
            <label class="dtk-check"><input v-model="createTable" type="checkbox" class="ah-check" /> {{ $t('DataTools.sql_create') }}</label>
            <label class="dtk-check"><input v-model="emptyAsNull" type="checkbox" class="ah-check" /> {{ $t('DataTools.sql_empty_missing') }}</label>
        </div>
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="sql">
            <OutputBox :value="sql" :label="$t('ToolApps.output')" :rows="14" />
            <div class="dtk-actions">
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="tool-download" @click="download">{{ $t('ToolApps.download') }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { OutputBox } from '../../shared';
import DataInput from '../parts/DataInput.vue';
import { parseCsv, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { toSql } from '../lib/table';
import { baseName } from '../lib/io';

const emit = defineEmits(['done']);
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);
const table = ref('');
const dialect = ref('ansi');
const batch = ref(100);
const createTable = ref(false);
const emptyAsNull = ref(true);

const tableFallback = computed(() => baseName(fileName.value).replace(/\W+/g, '_') || 'data');
const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const sql = computed(() => toSql(parsed.value.rows, {
    table: table.value.trim() || tableFallback.value,
    hasHeader: header.value,
    dialect: dialect.value,
    createTable: createTable.value,
    batch: batch.value,
    emptyAsNull: emptyAsNull.value,
}));

function download() {
    emit('done', { data: sql.value, filename: `${baseName(fileName.value)}.sql`, type: 'application/sql' });
}
</script>
