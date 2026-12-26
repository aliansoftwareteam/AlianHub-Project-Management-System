<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:file-name="fileName" :csv-options="false" />
        <div class="dtk-row">
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.input_delimiter') }}</span>
                <select v-model="delimiter" class="ah-input" data-test="data-delimiter">
                    <option value="auto">{{ $t('DataTools.delim_auto') }}</option>
                    <option v-for="option in DELIMITER_OPTIONS" :key="option.label" :value="option.value">{{ $t(option.label) }}</option>
                </select>
            </label>
            <DelimiterSelect v-model="outDelimiter" />
            <label class="dtk-check"><input v-model="protect" type="checkbox" class="ah-check" /> {{ $t('DataTools.protect_formulas') }}</label>
        </div>
        <p v-if="text.trim()" class="dtk-note">{{ $t('DataTools.detected_delimiter', { name: $t(delimiterInfo(parsed.delimiter).label) }) }}</p>
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="output">
            <OutputBox :value="output" :label="$t('ToolApps.output')" :rows="12" />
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
import DelimiterSelect from '../parts/DelimiterSelect.vue';
import { parseCsv, toCsv, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { baseName, delimiterInfo, DELIMITER_OPTIONS } from '../lib/io';

const emit = defineEmits(['done']);
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const outDelimiter = ref('\t');
const protect = ref(true);

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const output = computed(() => (parsed.value.rows.length ? toCsv(parsed.value.rows, { delimiter: outDelimiter.value, escapeFormulas: protect.value }) : ''));

function download() {
    const info = delimiterInfo(outDelimiter.value);
    emit('done', { data: output.value, filename: `${baseName(fileName.value)}.${info.ext}`, type: info.mime });
}
</script>
