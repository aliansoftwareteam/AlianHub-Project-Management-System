<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="input" class="ah-input dvt-area" rows="12" spellcheck="false" data-test="dev-json-input" :placeholder="$t('DevTools.json_placeholder')"></textarea>
        </label>
        <div class="dvt-row">
            <label class="dvt-field">
                {{ $t('DevTools.indent') }}
                <select v-model="indent" class="ah-input dvt-select">
                    <option v-for="option in INDENTS" :key="option.value" :value="option.value">{{ $t(option.label) }}</option>
                </select>
            </label>
            <label class="dvt-check"><input v-model="sortKeys" type="checkbox" class="ah-check" />{{ $t('DevTools.sort_keys') }}</label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-json-format" @click="run(false)">{{ $t('DevTools.format') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-json-minify" @click="run(true)">{{ $t('DevTools.minify') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <p v-else-if="output" class="dvt-ok" data-test="dev-json-valid">{{ $t('DevTools.json_valid') }}</p>
        <OutputBox :value="output" :label="$t('ToolApps.output')" filename="formatted.json" mime="application/json" :rows="14" />
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { formatJson } from '../lib/shared';
import { INDENTS } from '../lib/options';

const { t } = useI18n();
const input = ref('');
const indent = ref('2');
const sortKeys = ref(false);
const output = ref('');
const error = ref('');

function run(minify) {
    const result = formatJson(input.value, { indent: indent.value, sortKeys: sortKeys.value, minify });
    if (result.ok) {
        output.value = result.output;
        error.value = '';
        return;
    }
    output.value = '';
    const { message, line, column } = result.error;
    error.value = !input.value.trim() ? t('DevTools.err_empty_input')
        : line ? t('DevTools.json_error_at', { line, column, message }) : t('ToolApps.error_prefix', { message });
}
</script>

<style scoped src="./devTool.css"></style>
