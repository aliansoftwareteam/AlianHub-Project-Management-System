<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <p v-if="parsed.truncated" class="dtk-warn">{{ $t('DataTools.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) }}</p>
        <template v-if="names.length">
            <div class="dtk-cols">
                <section class="dtk-col-panel">
                    <h3 class="dtk-section-title">{{ $t('DataTools.cols_pick') }}</h3>
                    <p class="dtk-note">{{ $t('DataTools.cols_pick_hint') }}</p>
                    <ul class="dtk-col-list" data-test="columns-list">
                        <li v-for="(item, at) in order" :key="item.index" class="dtk-col-item">
                            <label class="dtk-check"><input v-model="item.keep" type="checkbox" class="ah-check" /> {{ names[item.index] }}</label>
                            <span class="dtk-col-move">
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="at === 0" :aria-label="$t('DataTools.move_up', { name: names[item.index] })" @click="move(at, -1)">↑</button>
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="at === order.length - 1" :aria-label="$t('DataTools.move_down', { name: names[item.index] })" @click="move(at, 1)">↓</button>
                            </span>
                        </li>
                    </ul>
                </section>
                <section class="dtk-col-panel">
                    <h3 class="dtk-section-title">{{ $t('DataTools.cols_split') }}</h3>
                    <div class="dtk-rule">
                        <select v-model.number="splitAt" class="ah-input" :aria-label="$t('DataTools.column')">
                            <option v-for="(name, index) in names" :key="index" :value="index">{{ name }}</option>
                        </select>
                        <input v-model="splitBy" class="ah-input dtk-sep" :aria-label="$t('DataTools.separator')" :placeholder="$t('DataTools.separator')" />
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="!splitBy" data-test="columns-split" @click="split">{{ $t('DataTools.split') }}</button>
                    </div>
                    <h3 class="dtk-section-title">{{ $t('DataTools.cols_merge') }}</h3>
                    <div class="dtk-merge">
                        <label v-for="(name, index) in names" :key="index" class="dtk-check"><input v-model="mergePick" type="checkbox" class="ah-check" :value="index" /> {{ name }}</label>
                    </div>
                    <div class="dtk-rule">
                        <input v-model="mergeBy" class="ah-input dtk-sep" :aria-label="$t('DataTools.separator')" :placeholder="$t('DataTools.separator')" />
                        <input v-if="header" v-model="mergeName" class="ah-input" :aria-label="$t('DataTools.new_column_name')" :placeholder="$t('DataTools.new_column_name')" />
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="mergePick.length < 2" data-test="columns-merge" @click="merge">{{ $t('DataTools.merge') }}</button>
                    </div>
                    <button v-if="edited" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="reset">{{ $t('DataTools.start_over') }}</button>
                </section>
            </div>
            <CsvResult :rows="result" :has-header="header" :file-name="fileName" suffix="columns" @done="$emit('done', $event)" />
        </template>
    </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import DataInput from '../parts/DataInput.vue';
import CsvResult from '../parts/CsvResult.vue';
import { parseCsv, headerOf, MAX_ROWS, MAX_COLS } from '../lib/csv';
import { pickColumns, splitColumn, mergeColumns } from '../lib/table';

defineEmits(['done']);
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);
const work = ref([]);
const edited = ref(false);
const order = ref([]);
const splitAt = ref(0);
const splitBy = ref(' ');
const mergePick = ref([]);
const mergeBy = ref(' ');
const mergeName = ref('');

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const names = computed(() => headerOf(work.value, header.value));

function resetOrder() {
    order.value = names.value.map((_, index) => ({ index, keep: true }));
    mergePick.value = [];
    splitAt.value = 0;
}

function reset() {
    work.value = parsed.value.rows;
    edited.value = false;
    resetOrder();
}

watch([parsed, header], reset, { immediate: true });

function move(at, step) {
    const list = order.value.slice();
    [list[at], list[at + step]] = [list[at + step], list[at]];
    order.value = list;
}

function applyOrder() {
    return pickColumns(work.value, order.value.filter((item) => item.keep).map((item) => item.index));
}

function split() {
    const kept = applyOrder();
    const at = order.value.filter((item) => item.keep).findIndex((item) => item.index === splitAt.value);
    work.value = at < 0 ? kept : splitColumn(kept, at, splitBy.value, { hasHeader: header.value });
    edited.value = true;
    resetOrder();
}

function merge() {
    const kept = order.value.filter((item) => item.keep);
    const positions = mergePick.value.map((index) => kept.findIndex((item) => item.index === index)).filter((at) => at >= 0);
    work.value = mergeColumns(applyOrder(), positions, mergeBy.value, { hasHeader: header.value, name: mergeName.value.trim() });
    edited.value = true;
    resetOrder();
}

const result = computed(() => applyOrder());
</script>

<style scoped>
.dtk-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
.dtk-col-panel { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
.dtk-col-list { list-style: none; margin: 0; padding: 0; max-height: 280px; overflow: auto; }
.dtk-col-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--hairline); }
.dtk-col-move { display: flex; gap: 2px; }
.dtk-merge { display: flex; flex-wrap: wrap; gap: 4px 12px; max-height: 140px; overflow: auto; }
.dtk-sep { width: 90px !important; min-width: 90px !important; }
</style>
