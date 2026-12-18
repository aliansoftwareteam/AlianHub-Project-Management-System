<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <div class="dtk-row">
            <label class="dtk-check"><input v-model="options.trim" type="checkbox" class="ah-check" /> {{ $t('DataTools.clean_trim') }}</label>
            <label class="dtk-check"><input v-model="options.removeEmpty" type="checkbox" class="ah-check" /> {{ $t('DataTools.clean_empty_rows') }}</label>
            <label class="dtk-check"><input v-model="options.removeDuplicates" type="checkbox" class="ah-check" /> {{ $t('DataTools.clean_duplicates') }}</label>
            <label class="dtk-check"><input v-model="options.removeEmptyColumns" type="checkbox" class="ah-check" /> {{ $t('DataTools.clean_empty_columns') }}</label>
        </div>
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="parsed.rows.length">
            <p class="dtk-ok" data-test="clean-summary">
                {{ $t('DataTools.clean_summary', { empty: cleaned.removed.empty, duplicates: cleaned.removed.duplicates, columns: cleaned.removed.columns }) }}
            </p>
            <CsvResult :rows="cleaned.rows" :has-header="header" :file-name="fileName" suffix="clean" @done="$emit('done', $event)" />
        </template>
    </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue';
import DataInput from '../parts/DataInput.vue';
import CsvResult from '../parts/CsvResult.vue';
import { parseCsv, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { cleanRows } from '../lib/table';

defineEmits(['done']);
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);
const options = reactive({ trim: true, removeEmpty: true, removeDuplicates: true, removeEmptyColumns: false });

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const cleaned = computed(() => cleanRows(parsed.value.rows, { ...options, hasHeader: header.value }));
</script>
