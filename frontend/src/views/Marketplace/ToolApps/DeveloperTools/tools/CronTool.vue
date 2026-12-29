<template>
    <div class="dvt">
        <div class="dvt-row">
            <label class="dvt-field dvt-field--grow">
                {{ $t('DevTools.cron_expression') }}
                <input v-model="expression" type="text" class="ah-input dvt-mono" spellcheck="false" data-test="dev-cron-input" />
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.time_zone') }}
                <select v-model="timeZone" class="ah-input dvt-select">
                    <option v-for="zone in zones" :key="zone" :value="zone">{{ zone }}</option>
                </select>
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.cron_runs') }}
                <select v-model.number="count" class="ah-input dvt-select">
                    <option v-for="n in [5, 10, 20]" :key="n" :value="n">{{ n }}</option>
                </select>
            </label>
        </div>
        <div class="dvt-row">
            <button v-for="preset in PRESETS" :key="preset.value" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="expression = preset.value">{{ $t(preset.label) }}</button>
        </div>
        <p class="dvt-note">{{ $t('DevTools.cron_fields_help', { daily: '@daily', hourly: '@hourly' }) }}</p>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <template v-else-if="explained">
            <p class="dvt-lead" data-test="dev-cron-description">{{ explained.description }}</p>
            <h3 class="dvt-section-title">{{ $t('DevTools.cron_next', { zone: timeZone }) }}</h3>
            <p v-if="!runs.length" class="dvt-note">{{ $t('DevTools.cron_never') }}</p>
            <ol v-else class="dvt-list" data-test="dev-cron-runs">
                <li v-for="run in runs" :key="run" class="dvt-mono">{{ formatRun(run) }}</li>
            </ol>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { languageTagOf } from '@/views/Settings/Language/localePrefs';
import { explainCron, nextRuns, errorText } from '../lib/shared';
import { localTimeZone, timeZoneList } from '../lib/options';

const PRESETS = [
    { value: '* * * * *', label: 'DevTools.cron_preset_minute' },
    { value: '0 * * * *', label: 'DevTools.cron_preset_hourly' },
    { value: '0 0 * * *', label: 'DevTools.cron_preset_daily' },
    { value: '0 9 * * 1-5', label: 'DevTools.cron_preset_weekdays' },
    { value: '0 0 1 * *', label: 'DevTools.cron_preset_monthly' },
];

const { t, locale } = useI18n();
const zones = timeZoneList();
const timeZone = ref(localTimeZone());
const expression = ref('*/15 9-17 * * 1-5');
const count = ref(5);

const monthName = (n) => new Intl.DateTimeFormat(languageTagOf(locale.value), { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, n - 1, 1));
const weekdayName = (n) => new Intl.DateTimeFormat(languageTagOf(locale.value), { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, 0, 2 + (n % 7)));
const phrase = (key, params) => t(`DevTools.cron_${key}`, params || {});

const state = computed(() => {
    try {
        return {
            explained: explainCron(expression.value, { t: phrase, monthName, weekdayName }),
            runs: nextRuns(expression.value, { count: count.value, timeZone: timeZone.value }),
            error: '',
        };
    } catch (e) {
        return { explained: null, runs: [], error: errorText(t, e) };
    }
});
const explained = computed(() => state.value.explained);
const runs = computed(() => state.value.runs);
const error = computed(() => state.value.error);

const formatRun = (iso) => new Date(iso).toLocaleString(locale.value, { timeZone: timeZone.value, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<style scoped src="./devTool.css"></style>
