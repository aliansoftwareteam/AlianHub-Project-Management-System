<template>
    <div class="dvt">
        <span class="dvt-seg" role="group" :aria-label="$t('DevTools.mode')">
            <button
                v-for="option in MODES"
                :key="option.value"
                type="button"
                class="ah-btn ah-btn--sm"
                :class="mode === option.value ? 'ah-btn--primary' : 'ah-btn--secondary'"
                :aria-pressed="mode === option.value"
                @click="mode = option.value"
            >{{ $t(option.label) }}</button>
        </span>
        <label v-if="mode === 'text'" class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="text" class="ah-input dvt-area" rows="6" spellcheck="false" data-test="dev-hash-input"></textarea>
        </label>
        <template v-else>
            <FileDropZone v-if="!file" @files="(files) => { file = files[0]; }" />
            <div v-else class="dvt-file">
                <span>{{ file.name }} · {{ formatBytes(file.size) }}</span>
                <button type="button" class="dvt-link" @click="file = null">{{ $t('ToolApps.clear') }}</button>
            </div>
        </template>
        <div class="dvt-row">
            <label class="dvt-field dvt-field--grow">
                {{ $t('DevTools.hmac_key') }}
                <input v-model="hmacKey" type="text" class="ah-input" autocomplete="off" spellcheck="false" :placeholder="$t('DevTools.hmac_key_hint')" />
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.output_format') }}
                <select v-model="format" class="ah-input dvt-select">
                    <option value="hex">{{ $t('DevTools.format_hex') }}</option>
                    <option value="base64">{{ $t('DevTools.format_base64') }}</option>
                </select>
            </label>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <p v-else-if="busy" class="dvt-note">{{ $t('ToolApps.processing') }}</p>
        <table v-if="results.length" class="dvt-table" data-test="dev-hash-results">
            <tbody>
                <tr v-for="row in results" :key="row.algorithm">
                    <th>{{ row.hmac ? `HMAC-${row.algorithm}` : row.algorithm }}</th>
                    <td class="dvt-mono" :data-test="`dev-hash-${row.algorithm}`">{{ row[format] }}</td>
                    <td class="dvt-actions">
                        <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="copy(row)">{{ copied === row.algorithm ? $t('ToolApps.copied') : $t('ToolApps.copy') }}</button>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { FileDropZone, formatBytes, copyText } from '../../shared';
import { hashAll } from '../lib/shared';

const MAX_FILE = 200 * 1024 * 1024;
const MODES = [
    { value: 'text', label: 'DevTools.mode_text' },
    { value: 'file', label: 'DevTools.mode_file' },
];

const { t } = useI18n();
const mode = ref('text');
const text = ref('');
const file = ref(null);
const hmacKey = ref('');
const format = ref('hex');
const results = ref([]);
const error = ref('');
const busy = ref(false);
const copied = ref('');

let run = 0;
let debounce;

async function compute() {
    const mine = ++run;
    error.value = '';
    if (mode.value === 'file' && !file.value) { results.value = []; return; }
    if (mode.value === 'file' && file.value.size > MAX_FILE) {
        results.value = [];
        error.value = t('DevTools.err_file_too_big', { max: formatBytes(MAX_FILE) });
        return;
    }
    busy.value = true;
    try {
        const data = mode.value === 'file' ? new Uint8Array(await file.value.arrayBuffer()) : text.value;
        const found = await hashAll(data, { hmacKey: hmacKey.value || undefined });
        if (mine === run) results.value = found;
    } catch (e) {
        if (mine === run) error.value = t('ToolApps.error_prefix', { message: e.message });
    } finally {
        if (mine === run) busy.value = false;
    }
}

watch([mode, text, file, hmacKey], () => {
    clearTimeout(debounce);
    debounce = setTimeout(compute, 150);
}, { immediate: true });

async function copy(row) {
    if (await copyText(row[format.value])) copied.value = row.algorithm;
    setTimeout(() => { if (copied.value === row.algorithm) copied.value = ''; }, 1500);
}
</script>

<style scoped src="./devTool.css"></style>
