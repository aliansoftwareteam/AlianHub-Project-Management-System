<template>
    <div class="tt-body">
        <TextInput v-model="text" />
        <div class="tt-grid-2">
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.find_label') }}</span>
                <input v-model="find" class="ah-input tt-input" data-test="replace-find" :placeholder="$t('TextTools.find_placeholder')" />
            </label>
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.replace_label') }}</span>
                <input v-model="replacement" class="ah-input tt-input" data-test="replace-with" :placeholder="regex ? $t('TextTools.replace_placeholder_regex') : $t('TextTools.replace_placeholder')" />
            </label>
        </div>
        <div class="tt-row">
            <label class="tt-check"><input v-model="regex" type="checkbox" class="ah-check" data-test="replace-regex" />{{ $t('TextTools.opt_regex') }}</label>
            <label class="tt-check"><input v-model="caseSensitive" type="checkbox" class="ah-check" />{{ $t('TextTools.opt_case') }}</label>
            <label class="tt-check"><input v-model="wholeWord" type="checkbox" class="ah-check" />{{ $t('TextTools.opt_whole_word') }}</label>
        </div>
        <p v-if="outcome.error" class="tt-error" role="alert">{{ $t('TextTools.bad_pattern', { message: outcome.error }) }}</p>
        <p v-else-if="find" class="tt-note" data-test="replace-count">{{ $t('TextTools.replaced_count', { count: outcome.count }) }}</p>
        <OutputBox :value="outcome.result" :label="$t('TextTools.result')" filename="replaced.txt" :error="Boolean(outcome.error)" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { findReplace } from '../lib/replace';

const text = ref('');
const find = ref('');
const replacement = ref('');
const regex = ref(false);
const caseSensitive = ref(false);
const wholeWord = ref(false);

const outcome = computed(() => findReplace(text.value, find.value, replacement.value, {
    regex: regex.value, caseSensitive: caseSensitive.value, wholeWord: wholeWord.value,
}));
</script>
