<template>
    <div class="dtk-tool">
        <section class="dtk-panel">
            <h3 class="dtk-section-title">{{ $t('DataTools.mock_fields') }}</h3>
            <div v-for="(field, at) in fields" :key="field.id" class="dtk-rule" data-test="mock-field">
                <input v-model="field.name" class="ah-input" :aria-label="$t('DataTools.mock_field_name')" :placeholder="$t('DataTools.mock_field_name')" />
                <select v-model="field.type" class="ah-input" :aria-label="$t('DataTools.mock_field_type')">
                    <option v-for="type in FIELD_TYPES" :key="type" :value="type">{{ $t(`DataTools.mock_${type}`) }}</option>
                </select>
                <template v-if="field.type === 'integer' || field.type === 'decimal'">
                    <input v-model="field.min" type="number" class="ah-input dtk-num" :aria-label="$t('DataTools.mock_min')" :placeholder="$t('DataTools.mock_min')" />
                    <input v-model="field.max" type="number" class="ah-input dtk-num" :aria-label="$t('DataTools.mock_max')" :placeholder="$t('DataTools.mock_max')" />
                </template>
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="fields.length < 2" :aria-label="$t('DataTools.remove_rule')" @click="fields.splice(at, 1)">✕</button>
            </div>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm dtk-add" :disabled="fields.length >= MAX_MOCK_FIELDS" data-test="mock-add" @click="add('word')">{{ $t('DataTools.mock_add_field') }}</button>
        </section>
        <div class="dtk-row">
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.mock_rows', { max: MAX_MOCK_ROWS }) }}</span>
                <input v-model.number="count" type="number" min="1" :max="MAX_MOCK_ROWS" class="ah-input" data-test="mock-count" />
            </label>
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.mock_format') }}</span>
                <select v-model="format" class="ah-input" data-test="mock-format">
                    <option value="csv">{{ $t('DataTools.format_csv') }}</option>
                    <option value="json">{{ $t('DataTools.format_json') }}</option>
                </select>
            </label>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="mock-generate" @click="seed = Date.now()">{{ $t('DataTools.mock_regenerate') }}</button>
        </div>
        <OutputBox :value="preview" :label="$t('DataTools.mock_preview', { count: shownRows })" :rows="12" />
        <div class="dtk-actions">
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="tool-download" :disabled="!generated.records.length" @click="download">{{ $t('DataTools.mock_download', { count: generated.records.length }) }}</button>
        </div>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { OutputBox } from '../../shared';
import { toCsv } from '../lib/csv';
import { mockRows, FIELD_TYPES, MAX_MOCK_ROWS, MAX_MOCK_FIELDS } from '../lib/mock';

const emit = defineEmits(['done']);
const PREVIEW_ROWS = 50;
let nextId = 1;
const fields = ref([]);
const count = ref(100);
const format = ref('csv');
const seed = ref(Date.now());

function add(type, name = '') {
    fields.value.push({ id: nextId++, name, type, min: '', max: '' });
}
[['id', 'id'], ['full_name', 'name'], ['email', 'email'], ['city', 'city'], ['date', 'joined'], ['integer', 'score']].forEach(([type, name]) => add(type, name));

const generated = computed(() => mockRows(fields.value, count.value, seed.value));
const shownRows = computed(() => Math.min(PREVIEW_ROWS, generated.value.records.length));

function render(records) {
    const { names } = generated.value;
    if (format.value === 'json') return JSON.stringify(records.map((row) => Object.fromEntries(names.map((name, index) => [name, row[index]]))), null, 2);
    return toCsv([names, ...records]);
}

const preview = computed(() => render(generated.value.records.slice(0, PREVIEW_ROWS)));

function download() {
    const json = format.value === 'json';
    emit('done', { data: render(generated.value.records), filename: json ? 'mock-data.json' : 'mock-data.csv', type: json ? 'application/json' : 'text/csv' });
}
</script>

<style scoped>
.dtk-num { width: 96px !important; min-width: 96px !important; }
</style>
