<template>
    <div class="tt-body">
        <TextInput v-model="text" />
        <div class="tt-grid-2">
            <div class="tt-field">
                <span class="tt-label">{{ $t('TextTools.redact_what') }}</span>
                <label class="tt-check"><input v-model="emails" type="checkbox" class="ah-check" data-test="redact-emails" />{{ $t('TextTools.redact_emails') }}</label>
                <label class="tt-check"><input v-model="phones" type="checkbox" class="ah-check" data-test="redact-phones" />{{ $t('TextTools.redact_phones') }}</label>
                <label class="tt-field">
                    <span class="tt-label">{{ $t('TextTools.mask_style') }}</span>
                    <select v-model="style" class="ah-input tt-select" data-test="redact-style">
                        <option v-for="entry in MASK_STYLES" :key="entry" :value="entry">{{ $t(`TextTools.mask_${entry}`) }}</option>
                    </select>
                </label>
            </div>
            <label class="tt-field">
                <span class="tt-label">{{ $t('TextTools.redact_words') }}</span>
                <textarea v-model="words" class="ah-input tt-textarea" rows="4" data-test="redact-words" :placeholder="$t('TextTools.redact_words_placeholder')"></textarea>
            </label>
        </div>
        <p class="tt-note" data-test="redact-counts">{{ $t('TextTools.redact_counts', outcome.counts) }}</p>
        <OutputBox :value="outcome.result" :label="$t('TextTools.result')" filename="redacted.txt" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import TextInput from '../TextInput.vue';
import { redact, parseWordList, MASK_STYLES } from '../lib/redact';

const { t } = useI18n();
const text = ref('');
const emails = ref(true);
const phones = ref(true);
const words = ref('');
const style = ref('block');

const outcome = computed(() => redact(text.value, {
    emails: emails.value,
    phones: phones.value,
    words: parseWordList(words.value),
    style: style.value,
    labels: { email: t('TextTools.label_email'), phone: t('TextTools.label_phone'), word: t('TextTools.label_word') },
}));
</script>
