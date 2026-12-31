<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="table.header.length">
            <section class="dtk-panel">
                <h3 class="dtk-section-title">{{ $t('DataTools.sort_by') }}</h3>
                <div v-for="(rule, at) in sorts" :key="rule.id" class="dtk-rule" data-test="sort-rule">
                    <select v-model.number="rule.column" class="ah-input" :aria-label="$t('DataTools.column')">
                        <option v-for="(name, index) in table.header" :key="index" :value="index">{{ name }}</option>
                    </select>
                    <select v-model="rule.dir" class="ah-input" :aria-label="$t('DataTools.sort_order')">
                        <option value="asc">{{ $t('DataTools.sort_asc') }}</option>
                        <option value="desc">{{ $t('DataTools.sort_desc') }}</option>
                    </select>
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('DataTools.remove_rule')" @click="sorts.splice(at, 1)">✕</button>
                </div>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm dtk-add" data-test="sort-add" @click="addSort">{{ $t('DataTools.add_sort') }}</button>
            </section>

            <section class="dtk-panel">
                <div class="dtk-rule">
                    <h3 class="dtk-section-title">{{ $t('DataTools.filter_by') }}</h3>
                    <select v-if="filters.length > 1" v-model="mode" class="ah-input" :aria-label="$t('DataTools.match_mode')">
                        <option value="all">{{ $t('DataTools.match_all') }}</option>
                        <option value="any">{{ $t('DataTools.match_any') }}</option>
                    </select>
                </div>
                <div v-for="(rule, at) in filters" :key="rule.id" class="dtk-rule" data-test="filter-rule">
                    <select v-model.number="rule.column" class="ah-input" :aria-label="$t('DataTools.column')">
                        <option v-for="(name, index) in table.header" :key="index" :value="index">{{ name }}</option>
                    </select>
                    <select v-model="rule.op" class="ah-input" :aria-label="$t('DataTools.condition')">
                        <option v-for="op in FILTER_OPS" :key="op" :value="op">{{ $t(`DataTools.op_${op}`) }}</option>
                    </select>
                    <input v-if="!VALUELESS_OPS.has(rule.op)" v-model="rule.value" class="ah-input" :aria-label="$t('DataTools.value')" :placeholder="$t('DataTools.value')" />
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('DataTools.remove_rule')" @click="filters.splice(at, 1)">✕</button>
                </div>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm dtk-add" data-test="filter-add" @click="addFilter">{{ $t('DataTools.add_filter') }}</button>
            </section>

            <p class="dtk-note" data-test="sort-filter-count">{{ $t('DataTools.kept_rows', { kept: resultBody.length, total: table.body.length }) }}</p>
            <CsvResult :rows="resultRows" :has-header="header" :file-name="fileName" suffix="sorted" @done="$emit('done', $event)" />
        </template>
    </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import DataInput from '../parts/DataInput.vue';
import CsvResult from '../parts/CsvResult.vue';
import { parseCsv, splitTable, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { sortRows, filterRows, FILTER_OPS, VALUELESS_OPS } from '../lib/table';

defineEmits(['done']);
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);
const sorts = ref([]);
const filters = ref([]);
const mode = ref('all');
let nextId = 1;

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const table = computed(() => splitTable(parsed.value.rows, header.value));

watch(() => table.value.header.length, (width) => {
    sorts.value = sorts.value.filter((rule) => rule.column < width);
    filters.value = filters.value.filter((rule) => rule.column < width);
});

const addSort = () => sorts.value.push({ id: nextId++, column: 0, dir: 'asc' });
const addFilter = () => filters.value.push({ id: nextId++, column: 0, op: 'contains', value: '' });

const resultBody = computed(() => sortRows(filterRows(table.value.body, filters.value, mode.value), sorts.value));
const resultRows = computed(() => (header.value && parsed.value.rows.length ? [parsed.value.rows[0], ...resultBody.value] : resultBody.value));
</script>
