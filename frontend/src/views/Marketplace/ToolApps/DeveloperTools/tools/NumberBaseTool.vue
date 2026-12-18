<template>
    <div class="dvt">
        <div class="dvt-row">
            <label class="dvt-field dvt-field--grow">
                {{ $t('DevTools.number') }}
                <input v-model="input" type="text" class="ah-input dvt-mono" spellcheck="false" data-test="dev-base-input" />
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.base_from') }}
                <select v-model.number="from" class="ah-input dvt-select" data-test="dev-base-from">
                    <option v-for="entry in BASES" :key="entry.base" :value="entry.base">{{ $t(`DevTools.base_${entry.key}`) }}</option>
                </select>
            </label>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <table v-else-if="rows.length" class="dvt-table" data-test="dev-base-result">
            <tbody>
                <tr v-for="row in rows" :key="row.base">
                    <th>{{ $t(`DevTools.base_${row.key}`) }}</th>
                    <td class="dvt-mono" :data-test="`dev-base-${row.key}`">{{ row.value }}</td>
                    <td class="dvt-actions">
                        <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="copy(row)">{{ copied === row.base ? $t('ToolApps.copied') : $t('ToolApps.copy') }}</button>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { copyText } from '../../shared';
import { BASES, convertBase } from '../lib/numberBase';
import { errorText } from '../lib/shared';

const { t } = useI18n();
const input = ref('255');
const from = ref(10);
const copied = ref(0);

const state = computed(() => {
    if (!input.value.trim()) return { rows: [], error: '' };
    try {
        return { rows: convertBase(input.value, from.value), error: '' };
    } catch (e) {
        return { rows: [], error: errorText(t, e) };
    }
});
const rows = computed(() => state.value.rows);
const error = computed(() => state.value.error);

async function copy(row) {
    if (await copyText(row.value)) copied.value = row.base;
    setTimeout(() => { if (copied.value === row.base) copied.value = 0; }, 1500);
}
</script>

<style scoped src="./devTool.css"></style>
