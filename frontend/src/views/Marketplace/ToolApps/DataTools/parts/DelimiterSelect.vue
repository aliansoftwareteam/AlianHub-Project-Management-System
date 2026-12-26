<template>
    <label class="ah-field">
        <span class="ah-field__label">{{ $t(label) }}</span>
        <select v-model="value" class="ah-input" data-test="data-out-delimiter">
            <option v-for="option in DELIMITER_OPTIONS" :key="option.label" :value="option.value">{{ $t(option.label) }}</option>
        </select>
    </label>
</template>

<script setup>
import { DELIMITER_OPTIONS } from '../lib/io';

defineProps({ label: { type: String, default: 'DataTools.output_delimiter' } });
const value = defineModel({ type: String, default: ',' });
</script>
