<template>
    <div class="tt-body">
        <TextInput v-model="text" />
        <div class="tt-chips" role="radiogroup" :aria-label="$t('TextTools.extract_choose')">
            <button
                v-for="entry in kinds"
                :key="entry.kind"
                type="button"
                role="radio"
                class="tt-chip"
                :class="{ 'is-active': entry.kind === kind }"
                :aria-checked="entry.kind === kind"
                :data-test="`extract-${entry.kind}`"
                @click="kind = entry.kind"
            >{{ $t(`TextTools.kind_${entry.kind}`) }} · {{ entry.count }}</button>
        </div>
        <div class="tt-row">
            <label class="tt-check"><input v-model="unique" type="checkbox" class="ah-check" />{{ $t('TextTools.opt_unique') }}</label>
            <label class="tt-check"><input v-model="sort" type="checkbox" class="ah-check" />{{ $t('TextTools.opt_sort') }}</label>
        </div>
        <OutputBox :value="found.join('\n')" :label="$t('TextTools.found_count', { count: found.length })" :filename="`${kind}.txt`" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { EXTRACT_KINDS, extractAll } from '../lib/extract';

const text = ref('');
const kind = ref('emails');
const unique = ref(true);
const sort = ref(false);

const all = computed(() => extractAll(text.value, EXTRACT_KINDS, { unique: unique.value, sort: sort.value }));
const kinds = computed(() => EXTRACT_KINDS.map((entry) => ({ kind: entry, count: all.value[entry].length })));
const found = computed(() => all.value[kind.value]);
</script>
