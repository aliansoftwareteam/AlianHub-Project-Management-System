<template>
    <div class="dtk-table">
        <p class="dtk-note" data-test="data-table-count">
            {{ shown.length < rows.length ? $t('DataTools.showing_some', { shown: shown.length, total: rows.length }) : $t('DataTools.row_count', { count: rows.length }, rows.length) }}
        </p>
        <div class="dtk-table-scroll">
            <table data-test="data-table">
                <thead>
                    <tr>
                        <th v-for="(name, index) in header" :key="index" :aria-sort="ariaSort(index)">
                            <button v-if="sortable" type="button" class="dtk-th-btn" :data-test="`data-sort-${index}`" @click="toggle(index)">
                                {{ name }}<span aria-hidden="true">{{ arrow(index) }}</span>
                            </button>
                            <template v-else>{{ name }}</template>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(row, line) in shown" :key="line">
                        <td v-for="(_, index) in header" :key="index">{{ row[index] ?? '' }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { sortRows } from '../lib/table';

const props = defineProps({
    header: { type: Array, required: true },
    rows: { type: Array, required: true },
    limit: { type: Number, default: 500 },
    sortable: { type: Boolean, default: false },
});

const sortColumn = ref(-1);
const sortDir = ref('asc');

watch(() => props.header, () => { sortColumn.value = -1; });

const ordered = computed(() => (sortColumn.value < 0 ? props.rows : sortRows(props.rows, [{ column: sortColumn.value, dir: sortDir.value }])));
const shown = computed(() => ordered.value.slice(0, props.limit));

function toggle(index) {
    if (sortColumn.value !== index) { sortColumn.value = index; sortDir.value = 'asc'; } else if (sortDir.value === 'asc') sortDir.value = 'desc';
    else sortColumn.value = -1;
}

const arrow = (index) => (sortColumn.value !== index ? '' : sortDir.value === 'asc' ? ' ▲' : ' ▼');
const ariaSort = (index) => (sortColumn.value !== index ? 'none' : sortDir.value === 'asc' ? 'ascending' : 'descending');
</script>

<style scoped>
.dtk-table { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dtk-table-scroll { overflow: auto; max-height: 520px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
table { border-collapse: collapse; font-size: 12px; width: max-content; min-width: 100%; }
th, td { padding: 6px 10px; border-bottom: 1px solid var(--hairline); text-align: left; white-space: pre; max-width: 360px; overflow: hidden; text-overflow: ellipsis; color: var(--ink); }
th { position: sticky; top: 0; background: var(--surface-2); font-weight: 600; z-index: 1; }
.dtk-th-btn { border: none; background: none; padding: 0; font: inherit; color: inherit; cursor: pointer; }
.dtk-th-btn:hover { color: var(--brand); }
tbody tr:hover td { background: var(--surface-hover); }
</style>
