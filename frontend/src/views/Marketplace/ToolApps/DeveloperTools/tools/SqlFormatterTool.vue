<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="input" class="ah-input dvt-area" rows="12" spellcheck="false" data-test="dev-sql-input"></textarea>
        </label>
        <div class="dvt-row">
            <label class="dvt-field">
                {{ $t('DevTools.sql_dialect') }}
                <select v-model="language" class="ah-input dvt-select">
                    <option v-for="dialect in DIALECTS" :key="dialect.id" :value="dialect.id">{{ dialect.labelKey ? $t(dialect.labelKey) : dialect.label }}</option>
                </select>
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.sql_keywords') }}
                <select v-model="keywordCase" class="ah-input dvt-select">
                    <option v-for="option in CASES" :key="option" :value="option">{{ $t(`DevTools.sql_case_${option}`) }}</option>
                </select>
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.indent') }}
                <select v-model="tabWidth" class="ah-input dvt-select">
                    <option v-for="option in INDENTS.slice(0, 2)" :key="option.value" :value="option.value">{{ $t(option.label) }}</option>
                </select>
            </label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-sql-format" :disabled="busy" @click="run">{{ $t('DevTools.format') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <OutputBox :value="output" :label="$t('ToolApps.output')" filename="formatted.sql" mime="application/sql" :rows="14" />
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { DIALECTS, formatSql } from '../lib/sql';
import { errorText } from '../lib/shared';
import { INDENTS } from '../lib/options';

const CASES = ['upper', 'lower', 'preserve'];

const { t } = useI18n();
const input = ref('');
const language = ref('sql');
const keywordCase = ref('upper');
const tabWidth = ref('2');
const output = ref('');
const error = ref('');
const busy = ref(false);

async function run() {
    busy.value = true;
    try {
        output.value = await formatSql(input.value, { language: language.value, keywordCase: keywordCase.value, tabWidth: tabWidth.value });
        error.value = '';
    } catch (e) {
        output.value = '';
        error.value = errorText(t, e);
    } finally {
        busy.value = false;
    }
}
</script>

<style scoped src="./devTool.css"></style>
