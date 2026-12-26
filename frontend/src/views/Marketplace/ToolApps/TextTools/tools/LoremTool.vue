<template>
    <div class="tt-body">
        <div class="tt-row">
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.lorem_count') }}</span>
                <input v-model.number="count" type="number" min="1" :max="MAX_LOREM[unit]" class="ah-input tt-input tt-input--narrow" data-test="lorem-count" />
            </label>
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.lorem_unit') }}</span>
                <select v-model="unit" class="ah-input tt-select" data-test="lorem-unit">
                    <option v-for="entry in LOREM_UNITS" :key="entry" :value="entry">{{ $t(`TextTools.unit_${entry}`) }}</option>
                </select>
            </label>
            <label class="tt-check"><input v-model="startWithLorem" type="checkbox" class="ah-check" />{{ $t('TextTools.lorem_start') }}</label>
            <button type="button" class="ah-btn ah-btn--primary" data-test="lorem-run" @click="generate">{{ $t('TextTools.lorem_generate') }}</button>
        </div>
        <OutputBox :value="result" :label="$t('TextTools.result')" filename="lorem-ipsum.txt" :rows="14" />
    </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { OutputBox } from '../../shared';
import { lorem, LOREM_UNITS, MAX_LOREM } from '../lib/lorem';

const count = ref(3);
const unit = ref('paragraphs');
const startWithLorem = ref(true);
const result = ref('');

function generate() {
    result.value = lorem(unit.value, count.value, { startWithLorem: startWithLorem.value });
}

watch([count, unit, startWithLorem], generate, { immediate: true });
</script>
