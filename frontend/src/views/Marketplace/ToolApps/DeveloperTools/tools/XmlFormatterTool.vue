<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="input" class="ah-input dvt-area" rows="12" spellcheck="false" data-test="dev-xml-input"></textarea>
        </label>
        <div class="dvt-row">
            <label class="dvt-field">
                {{ $t('DevTools.indent') }}
                <select v-model="indent" class="ah-input dvt-select">
                    <option v-for="option in INDENTS" :key="option.value" :value="option.value">{{ $t(option.label) }}</option>
                </select>
            </label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-xml-format" @click="run(false)">{{ $t('DevTools.format') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="run(true)">{{ $t('DevTools.minify') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-xml-validate" @click="validate">{{ $t('DevTools.validate') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <p v-else-if="valid" class="dvt-ok" data-test="dev-xml-valid">{{ $t('DevTools.xml_valid') }}</p>
        <OutputBox :value="output" :label="$t('ToolApps.output')" filename="formatted.xml" mime="application/xml" :rows="14" />
    </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { formatXml, validateXml } from '../lib/xml';
import { errorText, codedError } from '../lib/shared';
import { INDENTS } from '../lib/options';

const { t } = useI18n();
const input = ref('');
const indent = ref('2');
const output = ref('');
const error = ref('');
const valid = ref(false);

watch(input, () => { valid.value = false; });

function attempt(fn) {
    try {
        fn();
        error.value = '';
        valid.value = true;
    } catch (e) {
        error.value = errorText(t, e);
        valid.value = false;
    }
}

const run = (minify) => attempt(() => { output.value = formatXml(input.value, { indent: indent.value, minify }); });
const validate = () => attempt(() => {
    if (!input.value.trim()) throw codedError('empty_input');
    validateXml(input.value);
});
</script>

<style scoped src="./devTool.css"></style>
