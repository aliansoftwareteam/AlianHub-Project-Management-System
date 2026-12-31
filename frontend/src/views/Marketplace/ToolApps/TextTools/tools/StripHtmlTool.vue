<template>
    <div class="tt-body">
        <TextInput v-model="source" :label="$t('TextTools.html_source')" :placeholder="$t('TextTools.html_placeholder')" :rows="10" test-id="strip-input" />
        <OutputBox :value="plain" :label="$t('TextTools.plain_text')" filename="plain.txt" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { htmlToText } from '../lib/markdown';

const source = ref('');
const plain = computed(() => (source.value ? htmlToText(source.value) : ''));
</script>
