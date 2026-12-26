<template>
    <div class="tt-body">
        <TextInput v-model="text" :rows="5" :placeholder="$t('TextTools.slug_placeholder')" />
        <div class="tt-row">
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.slug_separator') }}</span>
                <select v-model="separator" class="ah-input tt-select" data-test="slug-separator">
                    <option value="-">{{ $t('TextTools.sep_hyphen') }}</option>
                    <option value="_">{{ $t('TextTools.sep_underscore') }}</option>
                    <option value=".">{{ $t('TextTools.sep_dot') }}</option>
                    <option value="">{{ $t('TextTools.sep_none') }}</option>
                </select>
            </label>
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.slug_max') }}</span>
                <input v-model.number="maxLength" type="number" min="0" max="500" class="ah-input tt-input tt-input--narrow" />
            </label>
            <label class="tt-check"><input v-model="lowercase" type="checkbox" class="ah-check" />{{ $t('TextTools.slug_lowercase') }}</label>
            <label class="tt-check"><input v-model="keepUnicode" type="checkbox" class="ah-check" />{{ $t('TextTools.slug_unicode') }}</label>
        </div>
        <p class="tt-note">{{ $t('TextTools.slug_per_line') }}</p>
        <OutputBox :value="result" :label="$t('TextTools.result')" filename="slugs.txt" :rows="5" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { slugify } from '../lib/slug';

const text = ref('');
const separator = ref('-');
const maxLength = ref(0);
const lowercase = ref(true);
const keepUnicode = ref(false);

const result = computed(() => text.value
    .split(/\r?\n/)
    .map((line) => slugify(line, { separator: separator.value, lowercase: lowercase.value, maxLength: Number(maxLength.value) || 0, keepUnicode: keepUnicode.value }))
    .join('\n')
    .replace(/\n+$/, ''));
</script>
