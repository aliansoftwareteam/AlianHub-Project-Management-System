<template>
    <section class="dtk-result">
        <h3 class="dtk-section-title">{{ $t('DataTools.result') }}</h3>
        <DataTable :header="table.header" :rows="table.body" />
        <div class="dtk-row">
            <DelimiterSelect v-model="outDelimiter" />
            <label class="dtk-check"><input v-model="protect" type="checkbox" class="ah-check" /> {{ $t('DataTools.protect_formulas') }}</label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="tool-download" :disabled="!rows.length" @click="download">{{ $t('ToolApps.download') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="tool-copy" :disabled="!rows.length" @click="copy">{{ copied ? $t('ToolApps.copied') : $t('ToolApps.copy') }}</button>
        </div>
    </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { copyText } from '../../shared';
import DataTable from './DataTable.vue';
import DelimiterSelect from './DelimiterSelect.vue';
import { splitTable, toCsv } from '../lib/csv';
import { baseName, delimiterInfo } from '../lib/io';

const props = defineProps({
    rows: { type: Array, required: true },
    hasHeader: { type: Boolean, default: true },
    fileName: { type: String, default: '' },
    suffix: { type: String, required: true },
});
const emit = defineEmits(['done']);

const outDelimiter = ref(',');
const protect = ref(true);
const copied = ref(false);

const table = computed(() => splitTable(props.rows, props.hasHeader));
const csv = () => toCsv(props.rows, { delimiter: outDelimiter.value, escapeFormulas: protect.value });

function download() {
    const info = delimiterInfo(outDelimiter.value);
    emit('done', { data: csv(), filename: `${baseName(props.fileName)}-${props.suffix}.${info.ext}`, type: info.mime });
}

let timer;
async function copy() {
    if (!(await copyText(csv()))) return;
    copied.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => { copied.value = false; }, 1500);
}
</script>

<style scoped>
.dtk-result { display: flex; flex-direction: column; gap: 10px; }
</style>
