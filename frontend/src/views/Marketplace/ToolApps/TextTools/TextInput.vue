<template>
    <div class="tt-field">
        <div class="tt-field-bar">
            <label :for="id" class="tt-label">{{ label || $t('TextTools.input_label') }}</label>
            <span class="tt-field-actions">
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" data-test="text-open-file" @click="picker?.click()">{{ $t('TextTools.open_file') }}</button>
                <button v-if="modelValue" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" data-test="text-clear" @click="emit('update:modelValue', '')">{{ $t('ToolApps.clear') }}</button>
            </span>
            <input ref="picker" type="file" class="tt-hidden" :accept="accept" @change="onPick" />
        </div>
        <textarea
            :id="id"
            class="ah-input tt-textarea"
            :rows="rows"
            :value="modelValue"
            :placeholder="placeholder || $t('TextTools.input_placeholder')"
            :data-test="testId"
            spellcheck="false"
            @input="emit('update:modelValue', $event.target.value)"
            @drop="onDrop"
        ></textarea>
        <p v-if="error" class="tt-error" role="alert">{{ error }}</p>
    </div>
</template>

<script setup>
import { ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { acceptsFile } from '../shared';
import { readTextFile } from './lib/files';

const props = defineProps({
    modelValue: { type: String, default: '' },
    label: { type: String, default: '' },
    placeholder: { type: String, default: '' },
    rows: { type: Number, default: 8 },
    testId: { type: String, default: 'text-input' },
    accept: { type: String, default: '.txt,.md,.markdown,.csv,.tsv,.json,.html,.htm,.xml,.log,.yml,.yaml,text/*' },
});

const emit = defineEmits(['update:modelValue']);
const { t } = useI18n();
const id = useId();
const picker = ref(null);
const error = ref('');

async function load(file) {
    error.value = '';
    if (!file) return;
    try {
        emit('update:modelValue', await readTextFile(file));
    } catch (e) {
        error.value = e.code === 'too_large' ? t('TextTools.file_too_large', { max: e.max }) : t('ToolApps.error_prefix', { message: e.message });
    }
}

function onPick(event) {
    load(event.target.files?.[0]);
    event.target.value = '';
}

function onDrop(event) {
    const files = Array.from(event.dataTransfer?.files || []);
    if (!files.length) return;
    event.preventDefault();
    const file = files.find((entry) => acceptsFile(props.accept, entry));
    if (file) load(file);
    else error.value = t('TextTools.file_not_text');
}
</script>
