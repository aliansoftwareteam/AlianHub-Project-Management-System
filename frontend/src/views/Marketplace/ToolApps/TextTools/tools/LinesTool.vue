<template>
    <div class="tt-body">
        <TextInput v-model="text" />
        <div class="tt-row">
            <label v-for="op in TOGGLES" :key="op" class="tt-check">
                <input v-model="picked[op]" type="checkbox" class="ah-check" :data-test="`lines-${op}`" />{{ $t(`TextTools.op_${op}`) }}
            </label>
        </div>
        <div class="tt-row">
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.sort_label') }}</span>
                <select v-model="sort" class="ah-input tt-select" data-test="lines-sort">
                    <option value="">{{ $t('TextTools.sort_none') }}</option>
                    <option v-for="op in SORTS" :key="op" :value="op">{{ $t(`TextTools.op_${op}`) }}</option>
                </select>
            </label>
            <label v-if="picked.dedupe" class="tt-check"><input v-model="caseSensitive" type="checkbox" class="ah-check" />{{ $t('TextTools.dedupe_case') }}</label>
            <button v-if="picked.shuffle" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="seed++">{{ $t('TextTools.shuffle_again') }}</button>
        </div>
        <p class="tt-note" data-test="lines-count">{{ $t('TextTools.lines_count', { before: before, after: after }) }}</p>
        <OutputBox :value="result" :label="$t('TextTools.result')" filename="lines.txt" />
    </div>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { applyLineOps, splitLines, seededRandom } from '../lib/lines';

const TOGGLES = ['trim', 'remove_empty', 'dedupe', 'reverse', 'shuffle', 'number'];
const SORTS = ['sort_asc', 'sort_desc', 'sort_natural', 'sort_length'];
const ORDER = ['trim', 'remove_empty', 'dedupe', 'sort', 'reverse', 'shuffle', 'number'];

const text = ref('');
const picked = reactive(Object.fromEntries(TOGGLES.map((op) => [op, false])));
const sort = ref('');
const caseSensitive = ref(false);
const seed = ref(Math.floor(Math.random() * 2 ** 31));

const ops = computed(() => ORDER.flatMap((op) => {
    if (op === 'sort') return sort.value ? [sort.value] : [];
    return picked[op] ? [op] : [];
}));

const result = computed(() => (text.value
    ? applyLineOps(text.value, ops.value, { caseSensitive: caseSensitive.value, random: seededRandom(seed.value) })
    : ''));
const before = computed(() => (text.value ? splitLines(text.value).length : 0));
const after = computed(() => (result.value ? splitLines(result.value).length : 0));
</script>
