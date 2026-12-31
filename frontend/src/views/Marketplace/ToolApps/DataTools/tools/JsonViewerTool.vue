<template>
    <div class="dtk-tool">
        <DataInput
            v-model="text"
            v-model:file-name="fileName"
            :csv-options="false"
            accept=".json,application/json,text/plain"
            hint-key="DataTools.paste_json"
            drop-key="DataTools.drop_json"
        />
        <p v-if="problem" class="dtk-error" data-test="json-error">
            {{ problem.line ? $t('DataTools.json_error_at', { line: problem.line, column: problem.column }) : $t('DataTools.json_error') }}
        </p>
        <template v-else-if="hasValue">
            <div class="dtk-row">
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.search_json') }}</span>
                    <input v-model="query" type="search" class="ah-input" data-test="json-search" :placeholder="$t('DataTools.search_json_placeholder')" />
                </label>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="setAll(true)">{{ $t('DataTools.expand_all') }}</button>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="setAll(false)">{{ $t('DataTools.collapse_all') }}</button>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="tool-download" @click="download">{{ $t('DataTools.download_formatted') }}</button>
            </div>
            <p class="dtk-note" aria-live="polite">
                <template v-if="copiedPath">{{ $t('DataTools.path_copied', { path: copiedPath }) }}</template>
                <template v-else-if="query.trim()">{{ $t('DataTools.match_count', { count: found.matches.size }, found.matches.size) }}</template>
                <template v-else>{{ $t('DataTools.copy_path_tip') }}</template>
            </p>
            <ul class="dtk-tree" data-test="json-tree">
                <JsonNode :value="value" path="$" :matches="found.matches" :open-paths="found.open" :expand-all="expandAll" @copy-path="copyPath" />
            </ul>
        </template>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import DataInput from '../parts/DataInput.vue';
import JsonNode from '../parts/JsonNode.vue';
import { copyText } from '../../shared';
import { jsonError, searchJson } from '../lib/jsonTree';
import { baseName } from '../lib/io';

const emit = defineEmits(['done']);
const text = ref('');
const fileName = ref('');
const query = ref('');
const expandAll = ref(0);
const copiedPath = ref('');

const parsed = computed(() => {
    if (!text.value.trim()) return { value: null, problem: null, ok: false };
    try {
        return { value: JSON.parse(text.value), problem: null, ok: true };
    } catch {
        return { value: null, problem: jsonError(text.value), ok: false };
    }
});
const problem = computed(() => parsed.value.problem);
const hasValue = computed(() => parsed.value.ok);
const value = computed(() => parsed.value.value);
const found = computed(() => searchJson(value.value, query.value));

function setAll(open) {
    const next = Math.abs(expandAll.value) + 1;
    expandAll.value = open ? next : -next;
}

let timer;
async function copyPath(path) {
    if (!(await copyText(path))) return;
    copiedPath.value = path;
    clearTimeout(timer);
    timer = setTimeout(() => { copiedPath.value = ''; }, 2000);
}

function download() {
    emit('done', { data: JSON.stringify(value.value, null, 2), filename: `${baseName(fileName.value)}.json`, type: 'application/json' });
}
</script>

<style scoped>
.dtk-tree { margin: 0; padding: 12px; font-family: var(--font-mono); font-size: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); overflow: auto; max-height: 560px; }
</style>
