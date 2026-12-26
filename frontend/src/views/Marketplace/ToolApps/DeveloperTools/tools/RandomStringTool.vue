<template>
    <div class="dvt">
        <div class="dvt-row">
            <label class="dvt-field">
                {{ $t('DevTools.length') }}
                <input v-model.number="length" type="number" min="4" :max="MAX_LENGTH" class="ah-input dvt-num" data-test="dev-secret-length" />
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.count') }}
                <input v-model.number="count" type="number" min="1" :max="MAX_SECRETS" class="ah-input dvt-num" />
            </label>
        </div>
        <div class="dvt-row">
            <label v-for="set in SETS" :key="set.key" class="dvt-check">
                <input v-model="sets" type="checkbox" class="ah-check" :value="set.key" />{{ $t(set.label) }}
            </label>
            <label class="dvt-check"><input v-model="excludeAmbiguous" type="checkbox" class="ah-check" />{{ $t('DevTools.secret_no_ambiguous') }}</label>
        </div>
        <div class="dvt-row">
            <label class="dvt-field dvt-field--grow">
                {{ $t('DevTools.secret_extra') }}
                <input v-model="extra" type="text" class="ah-input dvt-mono" spellcheck="false" />
            </label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-secret-generate" @click="generate">{{ $t('DevTools.generate') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <p v-else-if="bits" class="dvt-note" data-test="dev-secret-strength">{{ $t('DevTools.secret_strength', { bits, strength: $t(`DevTools.strength_${strength}`) }) }}</p>
        <OutputBox :value="output" :label="$t('ToolApps.output')" filename="secrets.txt" :rows="8" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { generateSecrets, MAX_LENGTH, MAX_SECRETS } from '../lib/secrets';
import { errorText } from '../lib/shared';

const SETS = [
    { key: 'lower', label: 'DevTools.secret_lower' },
    { key: 'upper', label: 'DevTools.secret_upper' },
    { key: 'digits', label: 'DevTools.secret_digits' },
    { key: 'symbols', label: 'DevTools.secret_symbols' },
];

const { t } = useI18n();
const length = ref(32);
const count = ref(1);
const sets = ref(['lower', 'upper', 'digits', 'symbols']);
const excludeAmbiguous = ref(false);
const extra = ref('');
const output = ref('');
const bits = ref(0);
const error = ref('');

const strength = computed(() => (bits.value >= 128 ? 'strong' : bits.value >= 64 ? 'fair' : 'weak'));

function generate() {
    try {
        const result = generateSecrets({ length: length.value, count: count.value, sets: sets.value, extra: extra.value, excludeAmbiguous: excludeAmbiguous.value });
        output.value = result.values.join('\n');
        bits.value = result.bits;
        error.value = '';
    } catch (e) {
        output.value = '';
        bits.value = 0;
        error.value = errorText(t, e);
    }
}

generate();
</script>

<style scoped src="./devTool.css"></style>
