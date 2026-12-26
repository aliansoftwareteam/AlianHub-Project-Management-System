<template>
    <div class="dvt">
        <div class="dvt-row">
            <label class="dvt-field">
                {{ $t('DevTools.id_kind') }}
                <select v-model="kind" class="ah-input dvt-select" data-test="dev-uuid-kind">
                    <option v-for="option in KINDS" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.count') }}
                <input v-model.number="count" type="number" min="1" :max="MAX_COUNT" class="ah-input dvt-num" data-test="dev-uuid-count" />
            </label>
            <label v-if="kind === 'nanoid'" class="dvt-field">
                {{ $t('DevTools.length') }}
                <input v-model.number="size" type="number" min="2" max="256" class="ah-input dvt-num" />
            </label>
            <label v-else class="dvt-check"><input v-model="uppercase" type="checkbox" class="ah-check" />{{ $t('DevTools.uppercase') }}</label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-uuid-generate" @click="generate">{{ $t('DevTools.generate') }}</button>
        </div>
        <p class="dvt-note">{{ $t(`DevTools.id_about_${kind}`) }}</p>
        <OutputBox :value="output" :label="$t('ToolApps.output')" filename="ids.txt" :rows="12" />
    </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { OutputBox } from '../../shared';
import { generateIds, MAX_COUNT } from '../lib/shared';

const KINDS = [
    { value: 'uuid4', label: 'UUID v4' },
    { value: 'uuid7', label: 'UUID v7' },
    { value: 'nanoid', label: 'Nano ID' },
];

const kind = ref('uuid4');
const count = ref(5);
const size = ref(21);
const uppercase = ref(false);
const output = ref('');

function generate() {
    output.value = generateIds({ kind: kind.value, count: count.value, size: size.value, uppercase: uppercase.value }).join('\n');
}

watch(kind, generate);
generate();
</script>

<style scoped src="./devTool.css"></style>
