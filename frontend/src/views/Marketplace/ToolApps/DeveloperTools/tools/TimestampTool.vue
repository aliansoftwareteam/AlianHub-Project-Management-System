<template>
    <div class="dvt">
        <div class="dvt-row">
            <label class="dvt-field dvt-field--grow">
                {{ $t('DevTools.ts_input') }}
                <input v-model="input" type="text" class="ah-input dvt-mono" spellcheck="false" data-test="dev-ts-input" :placeholder="$t('DevTools.ts_placeholder')" />
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.time_zone') }}
                <select v-model="timeZone" class="ah-input dvt-select" data-test="dev-ts-zone">
                    <option v-for="zone in zones" :key="zone" :value="zone">{{ zone }}</option>
                </select>
            </label>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-ts-now" @click="now">{{ $t('DevTools.now') }}</button>
        </div>
        <p class="dvt-note">{{ $t('DevTools.ts_help') }}</p>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <table v-else-if="info" class="dvt-table" data-test="dev-ts-result">
            <tbody>
                <tr v-for="row in rows" :key="row.label">
                    <th>{{ row.label }}</th>
                    <td class="dvt-mono">{{ row.value }}</td>
                    <td class="dvt-actions">
                        <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="copy(row)">{{ copied === row.label ? $t('ToolApps.copied') : $t('ToolApps.copy') }}</button>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { languageTagOf } from '@/views/Settings/Language/localePrefs';
import { copyText } from '../../shared';
import { parseTimestamp, describeTimestamp, errorText } from '../lib/shared';
import { localTimeZone, timeZoneList } from '../lib/options';

const { t, locale } = useI18n();
const zones = timeZoneList();
const timeZone = ref(localTimeZone());
const input = ref(String(Math.floor(Date.now() / 1000)));
const copied = ref('');

const state = computed(() => {
    if (!input.value.trim()) return { info: null, error: '' };
    try {
        const parsed = parseTimestamp(input.value, { timeZone: timeZone.value });
        return { info: { ...describeTimestamp(parsed.ms, timeZone.value), unit: parsed.unit }, error: '' };
    } catch (e) {
        return { info: null, error: errorText(t, e) };
    }
});
const info = computed(() => state.value.info);
const error = computed(() => state.value.error);

function relative(ms) {
    const seconds = Math.round((ms - Date.now()) / 1000);
    const steps = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
    const [unit, size] = steps.find(([, s]) => Math.abs(seconds) >= s) || steps[steps.length - 1];
    return new Intl.RelativeTimeFormat(languageTagOf(locale.value), { numeric: 'auto' }).format(Math.round(seconds / size), unit);
}

const rows = computed(() => {
    const i = info.value;
    return [
        { label: t('DevTools.ts_read_as'), value: t(`DevTools.ts_unit_${i.unit}`) },
        { label: t('DevTools.ts_seconds'), value: String(i.unixSeconds) },
        { label: t('DevTools.ts_millis'), value: String(i.unixMillis) },
        { label: t('DevTools.ts_iso'), value: i.iso },
        { label: t('DevTools.ts_in_zone', { zone: i.timeZone }), value: `${i.local} (${i.offset})` },
        { label: t('DevTools.ts_local'), value: new Date(i.unixMillis).toLocaleString(locale.value, { dateStyle: 'full', timeStyle: 'long' }) },
        { label: t('DevTools.ts_relative'), value: relative(i.unixMillis) },
    ];
});

function now() { input.value = String(Math.floor(Date.now() / 1000)); }

async function copy(row) {
    if (await copyText(row.value)) copied.value = row.label;
    setTimeout(() => { if (copied.value === row.label) copied.value = ''; }, 1500);
}
</script>

<style scoped src="./devTool.css"></style>
