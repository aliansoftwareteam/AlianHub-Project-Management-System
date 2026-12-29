<template>
    <div class="dvt">
        <div class="dvt-row">
            <span class="dvt-seg" role="group" :aria-label="$t('DevTools.direction')">
                <button
                    v-for="option in DIRECTIONS"
                    :key="option.value"
                    type="button"
                    class="ah-btn ah-btn--sm"
                    :class="direction === option.value ? 'ah-btn--primary' : 'ah-btn--secondary'"
                    :aria-pressed="direction === option.value"
                    :data-test="`dev-yaml-${option.value}`"
                    @click="direction = option.value"
                >{{ $t(option.label) }}</button>
            </span>
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="!output" @click="swap">{{ $t('DevTools.swap') }}</button>
        </div>
        <label class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="input" class="ah-input dvt-area" rows="12" spellcheck="false" data-test="dev-yaml-input"></textarea>
        </label>
        <div class="dvt-row">
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-yaml-run" @click="convert">{{ $t('DevTools.convert') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <OutputBox :value="output" :label="$t('ToolApps.output')" :filename="direction === 'toJson' ? 'converted.json' : 'converted.yaml'" :mime="direction === 'toJson' ? 'application/json' : 'application/yaml'" :rows="14" />
    </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { yamlToJson, jsonToYaml } from '../lib/yaml';
import { errorText, codedError } from '../lib/shared';

const DIRECTIONS = [
    { value: 'toJson', label: 'DevTools.yaml_to_json' },
    { value: 'toYaml', label: 'DevTools.json_to_yaml' },
];

const { t } = useI18n();
const direction = ref('toJson');
const input = ref('');
const output = ref('');
const error = ref('');

watch(direction, () => { output.value = ''; error.value = ''; });

function convert() {
    try {
        if (!input.value.trim()) throw codedError('empty_input');
        output.value = direction.value === 'toJson' ? yamlToJson(input.value) : jsonToYaml(input.value);
        error.value = '';
    } catch (e) {
        output.value = '';
        error.value = errorText(t, e);
    }
}

function swap() {
    const next = output.value;
    direction.value = direction.value === 'toJson' ? 'toYaml' : 'toJson';
    input.value = next;
}
</script>

<style scoped src="./devTool.css"></style>
