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
                :data-test="`dev-b64-mode-${option.value}`"
                @click="setMode(option.value)"
            >{{ $t(option.label) }}</button>
        </span>

        <template v-if="mode === 'text'">
            <label class="dvt-field">
                {{ $t('ToolApps.input') }}
                <textarea v-model="input" class="ah-input dvt-area" rows="10" spellcheck="false" data-test="dev-b64-input"></textarea>
            </label>
            <div class="dvt-row">
                <label class="dvt-check"><input v-model="urlSafe" type="checkbox" class="ah-check" />{{ $t('DevTools.b64_url_safe') }}</label>
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-b64-encode" @click="encode">{{ $t('DevTools.encode') }}</button>
                <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-b64-decode" @click="decode">{{ $t('DevTools.decode') }}</button>
            </div>
            <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
            <OutputBox :value="output" :label="$t('ToolApps.output')" filename="base64.txt" :rows="10" />
        </template>

        <template v-else-if="mode === 'file'">
            <FileDropZone v-if="!file" @files="pick" />
            <div v-else class="dvt-file">
                <span>{{ file.name }} · {{ formatBytes(file.size) }}</span>
                <button type="button" class="dvt-link" @click="clearFile">{{ $t('ToolApps.clear') }}</button>
            </div>
            <label class="dvt-check"><input v-model="dataUrl" type="checkbox" class="ah-check" />{{ $t('DevTools.b64_data_url') }}</label>
            <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
            <OutputBox :value="fileOutput" :label="$t('ToolApps.output')" :filename="file ? `${file.name}.b64.txt` : ''" :rows="10" />
        </template>

        <template v-else>
            <label class="dvt-field">
                {{ $t('DevTools.b64_paste') }}
                <textarea v-model="encoded" class="ah-input dvt-area" rows="10" spellcheck="false" data-test="dev-b64-encoded"></textarea>
            </label>
            <div class="dvt-row">
                <label class="dvt-field dvt-field--grow">
                    {{ $t('DevTools.file_name') }}
                    <input v-model="outName" type="text" class="ah-input" />
                </label>
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-b64-to-file" @click="toFile">{{ $t('DevTools.b64_save_file') }}</button>
            </div>
            <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
            <p v-else-if="savedBytes !== null" class="dvt-ok">{{ $t('DevTools.b64_saved', { size: formatBytes(savedBytes) }) }}</p>
        </template>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox, FileDropZone, formatBytes } from '../../shared';
import { encodeText, decodeText, bytesToBase64, base64ToBytes, errorText, codedError } from '../lib/shared';

const MAX_FILE = 25 * 1024 * 1024;
const MODES = [
    { value: 'text', label: 'DevTools.mode_text' },
    { value: 'file', label: 'DevTools.mode_file' },
    { value: 'toFile', label: 'DevTools.b64_mode_to_file' },
];

const emit = defineEmits(['done']);
const { t } = useI18n();
const mode = ref('text');
const input = ref('');
const urlSafe = ref(false);
const output = ref('');
const error = ref('');
const file = ref(null);
const fileBase64 = ref('');
const dataUrl = ref(false);
const encoded = ref('');
const outName = ref('decoded.bin');
const savedBytes = ref(null);

const fileOutput = computed(() => (fileBase64.value && dataUrl.value ? `data:${file.value.type || 'application/octet-stream'};base64,${fileBase64.value}` : fileBase64.value));

watch(encoded, () => { savedBytes.value = null; });

function setMode(next) {
    mode.value = next;
    error.value = '';
}

function attempt(fn) {
    try {
        fn();
        error.value = '';
    } catch (e) {
        error.value = errorText(t, e);
    }
}

const encode = () => attempt(() => { output.value = encodeText(input.value, { urlSafe: urlSafe.value }); });
const decode = () => attempt(() => {
    output.value = '';
    output.value = decodeText(input.value);
});

async function pick(files) {
    const [chosen] = files;
    error.value = '';
    if (chosen.size > MAX_FILE) {
        error.value = t('DevTools.err_file_too_big', { max: formatBytes(MAX_FILE) });
        return;
    }
    file.value = chosen;
    fileBase64.value = bytesToBase64(new Uint8Array(await chosen.arrayBuffer()));
}

function clearFile() {
    file.value = null;
    fileBase64.value = '';
}

const toFile = () => attempt(() => {
    if (!encoded.value.trim()) throw codedError('empty_input');
    const mime = /^data:([^;,]+)/.exec(encoded.value.trim());
    const bytes = base64ToBytes(encoded.value);
    savedBytes.value = bytes.length;
    emit('done', { data: bytes, filename: outName.value.trim() || 'decoded.bin', type: mime ? mime[1] : 'application/octet-stream' });
});
</script>

<style scoped src="./devTool.css"></style>
