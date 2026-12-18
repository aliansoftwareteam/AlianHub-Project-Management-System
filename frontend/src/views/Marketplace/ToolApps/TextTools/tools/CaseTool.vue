<template>
    <div class="tt-body">
        <TextInput v-model="text" />
        <div class="tt-chips" role="radiogroup" :aria-label="$t('TextTools.case_choose')">
            <button
                v-for="mode in CASES"
                :key="mode"
                type="button"
                role="radio"
                class="tt-chip"
                :class="{ 'is-active': mode === selected }"
                :aria-checked="mode === selected"
                :data-test="`case-${mode}`"
                @click="selected = mode"
            >{{ $t(`TextTools.case_${mode}`) }}</button>
        </div>
        <OutputBox :value="result" :label="$t('TextTools.result')" filename="converted.txt" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { CASES, convertCase } from '../lib/caseConvert';

const text = ref('');
const selected = ref('title');
const result = computed(() => convertCase(text.value, selected.value));
</script>
