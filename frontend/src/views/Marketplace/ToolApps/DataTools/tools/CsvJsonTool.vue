<template>
    <div class="dtk-tool">
        <div class="dtk-toggle" role="group" :aria-label="$t('DataTools.direction')">
            <button type="button" :aria-pressed="direction === 'csv'" data-test="csv-json-to-json" @click="direction = 'csv'">{{ $t('DataTools.csv_to_json') }}</button>
            <button type="button" :aria-pressed="direction === 'json'" data-test="csv-json-to-csv" @click="direction = 'json'">{{ $t('DataTools.json_to_csv') }}</button>
        </div>

        <template v-if="direction === 'csv'">
            <DataInput v-model="csvText" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
            <div class="dtk-row">
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.json_shape') }}</span>
                    <select v-model="shape" class="ah-input" data-test="csv-json-shape">
                        <option value="objects">{{ $t('DataTools.shape_objects') }}</option>
                        <option value="arrays">{{ $t('DataTools.shape_arrays') }}</option>
                    </select>
                </label>
                <label class="dtk-check"><input v-model="typed" type="checkbox" class="ah-check" /> {{ $t('DataTools.typed_values') }}</label>
                <label class="dtk-check"><input v-model="minify" type="checkbox" class="ah-check" /> {{ $t('DataTools.minify') }}</label>
            </div>
        </template>

        <template v-else>
            <DataInput
                v-model="jsonText"
                v-model:file-name="fileName"
                :csv-options="false"
                accept=".json,application/json,text/plain"
                hint-key="DataTools.paste_json"
                drop-key="DataTools.drop_json"
            />
            <div class="dtk-row">
                <DelimiterSelect v-model="outDelimiter" label="DataTools.output_delimiter" />
                <label class="dtk-check"><input v-model="protect" type="checkbox" class="ah-check" /> {{ $t('DataTools.protect_formulas') }}</label>
            </div>
        </template>

        <p v-if="result.error" class="dtk-error" data-test="csv-json-error">{{ result.error }}</p>
        <p v-if="result.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="result.output">
            <OutputBox :value="result.output" :label="$t('ToolApps.output')" :rows="12" />
            <div class="dtk-actions">
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="tool-download" @click="download">{{ $t('ToolApps.download') }}</button>
                <span class="dtk-note">{{ result.note }}</span>
            </div>
        </template>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import DataInput from '../parts/DataInput.vue';
import DelimiterSelect from '../parts/DelimiterSelect.vue';
import { parseCsv, toCsv, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { csvRowsToJson, jsonToRows } from '../lib/table';
import { jsonError } from '../lib/jsonTree';
import { baseName, delimiterInfo } from '../lib/io';

const emit = defineEmits(['done']);
const { t } = useI18n();
const direction = ref('csv');
const csvText = ref('');
const jsonText = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);
const shape = ref('objects');
const typed = ref(false);
const minify = ref(false);
const outDelimiter = ref(',');
const protect = ref(true);

const result = computed(() => (direction.value === 'csv' ? fromCsv() : fromJson()));

function fromCsv() {
    if (!csvText.value.trim()) return {};
    const parsed = parseCsv(csvText.value, { delimiter: delimiter.value });
    const data = csvRowsToJson(parsed.rows, { hasHeader: header.value, shape: shape.value, typed: typed.value });
    return { output: JSON.stringify(data, null, minify.value ? 0 : 2), truncated: parsed.truncated, note: t('DataTools.record_count', { count: data.length }, data.length) };
}

function fromJson() {
    if (!jsonText.value.trim()) return {};
    let data;
    try {
        data = JSON.parse(jsonText.value);
    } catch {
        const problem = jsonError(jsonText.value);
        return { error: problem?.line ? t('DataTools.json_error_at', { line: problem.line, column: problem.column }) : t('DataTools.json_error') };
    }
    try {
        const rows = jsonToRows(data);
        return { output: toCsv(rows, { delimiter: outDelimiter.value, escapeFormulas: protect.value }), note: t('DataTools.row_count', { count: Math.max(0, rows.length - 1) }, Math.max(0, rows.length - 1)) };
    } catch {
        return { error: t('DataTools.json_not_tabular') };
    }
}

function download() {
    const name = baseName(fileName.value);
    if (direction.value === 'csv') emit('done', { data: result.value.output, filename: `${name}.json`, type: 'application/json' });
    else {
        const info = delimiterInfo(outDelimiter.value);
        emit('done', { data: result.value.output, filename: `${name}.${info.ext}`, type: info.mime });
    }
}
</script>
