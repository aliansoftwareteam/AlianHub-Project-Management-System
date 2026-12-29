<template>
    <div class="dtk-input">
        <FileDropZone :accept="accept" :label="$t(dropKey)" :hint="fileName" icon="📄" @files="load" />
        <textarea
            v-model="text"
            class="ah-input ah-textarea dtk-input-text"
            :rows="rows"
            spellcheck="false"
            :placeholder="$t(hintKey)"
            :aria-label="$t(hintKey)"
            data-test="data-input"
        ></textarea>
        <p v-if="error" class="dtk-error" role="alert">{{ error }}</p>
        <div v-if="csvOptions" class="dtk-row">
            <label class="ah-field">
                <span class="ah-field__label">{{ $t('DataTools.delimiter') }}</span>
                <select v-model="delimiter" class="ah-input" data-test="data-delimiter">
                    <option value="auto">{{ $t('DataTools.delim_auto') }}</option>
                    <option v-for="option in DELIMITER_OPTIONS" :key="option.label" :value="option.value">{{ $t(option.label) }}</option>
                </select>
            </label>
            <label class="dtk-check">
                <input v-model="header" type="checkbox" class="ah-check" data-test="data-header" />
                {{ $t('DataTools.first_row_header') }}
            </label>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { FileDropZone } from '../../shared';
import { readFileText, DELIMITER_OPTIONS } from '../lib/io';

defineProps({
    accept: { type: String, default: '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values' },
    hintKey: { type: String, default: 'DataTools.paste_csv' },
    dropKey: { type: String, default: 'DataTools.drop_csv' },
    rows: { type: Number, default: 8 },
    csvOptions: { type: Boolean, default: true },
});

const text = defineModel({ type: String, default: '' });
const delimiter = defineModel('delimiter', { type: String, default: 'auto' });
const header = defineModel('header', { type: Boolean, default: true });
const fileName = defineModel('fileName', { type: String, default: '' });

const { t } = useI18n();
const error = ref('');

async function load(files) {
    const [file] = files;
    error.value = '';
    try {
        text.value = await readFileText(file);
        fileName.value = file.name;
    } catch (failure) {
        error.value = failure.code === 'too_large' ? t('DataTools.file_too_large') : t('ToolApps.error_prefix', { message: failure.message });
    }
}
</script>
