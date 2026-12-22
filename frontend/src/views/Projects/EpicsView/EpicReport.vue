<template>
    <section class="er" :aria-label="$t('Epics.detail_report')">
        <div class="er__head">
            <p class="er__note ah-small">{{ $t('Epics.report_scope_note') }}</p>
            <div v-if="report && report.hasPoints" class="ah-tabs" role="group" :aria-label="$t('Epics.report_unit')">
                <button
                    v-for="choice in units"
                    :key="choice.id"
                    type="button"
                    class="ah-tab"
                    :class="{ 'is-active': unit === choice.id }"
                    :aria-pressed="unit === choice.id"
                    :data-unit="choice.id"
                    @click="unit = choice.id"
                >{{ $t(choice.label) }}</button>
            </div>
        </div>

        <p v-if="loading && !report" class="er__msg" role="status">{{ $t('Epics.report_loading') }}</p>
        <div v-else-if="failed" class="er__msg" role="alert">
            {{ $t('Epics.report_failed') }}
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="load">{{ $t('Epics.report_retry') }}</button>
        </div>
        <p v-else-if="report && !report.days.length" class="er__msg" data-report="no-access">{{ $t('Epics.report_no_access') }}</p>
        <p v-else-if="report && !lastScope" class="er__msg" data-report="empty">{{ $t('Epics.report_empty') }}</p>
        <template v-else-if="report">
            <p class="er__forecast" data-report="forecast">
                <strong v-if="note">{{ note.day ? $t(note.key, { date: dayWords(note.day, locale, report.today) }) : $t(note.key) }}</strong>
                <span v-if="gap" class="er__late" data-report="late">{{ $t('Epics.report_due_before', { count: gap }, gap) }}</span>
            </p>
            <div class="er__chart" role="img" :aria-label="$t('Epics.report_chart', { name: epicName })">
                <ApexChart type="line" height="320" :options="chartOptions" :series="series" />
            </div>
        </template>
    </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiRequest } from '@/services';
import { useChartTokens } from '@/utils/chartTokens';
import { UNIT_POINTS, UNIT_TASKS, chartEnd, dayTime, dayWords, dueGapDays, forecastNote, lastReached, reportSeries } from './epicReport';

const props = defineProps({
    epicId: { type: String, required: true },
    epicName: { type: String, default: '' },
    version: { type: Number, default: 0 }
});

const { t, locale } = useI18n();
const tokens = useChartTokens();
const report = ref(null);
const loading = ref(false);
const failed = ref(false);
const unit = ref(UNIT_TASKS);
const units = [
    { id: UNIT_TASKS, label: 'Epics.report_unit_tasks' },
    { id: UNIT_POINTS, label: 'Epics.report_unit_points' }
];

let asked = 0;
async function load() {
    const ask = ++asked;
    loading.value = true;
    failed.value = false;
    try {
        const response = await apiRequest('get', `/api/v2/epics/${props.epicId}/report`);
        if (ask !== asked) return;
        if (response.data?.status) report.value = response.data.data;
        else failed.value = true;
    } catch (error) {
        if (ask === asked) failed.value = true;
    } finally {
        if (ask === asked) loading.value = false;
    }
}

watch(() => [props.epicId, props.version], load, { immediate: true });

const lastScope = computed(() => lastReached(report.value)?.scope || 0);
const note = computed(() => forecastNote(report.value));
const gap = computed(() => dueGapDays(report.value));
const lines = computed(() => reportSeries(report.value, unit.value));

const series = computed(() => [
    { name: t('Epics.report_remaining'), data: lines.value.remaining },
    { name: t('Epics.report_scope'), data: lines.value.scope },
    { name: t('Epics.report_done'), data: lines.value.done },
    ...(lines.value.forecast.length ? [{ name: t('Epics.report_forecast'), data: lines.value.forecast }] : [])
]);

const chartOptions = computed(() => {
    const { series: colours, ink2, grid, surface } = tokens.value;
    const due = report.value?.due;
    return {
        chart: { id: 'epic-report', toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: false }, background: 'transparent', foreColor: ink2 },
        colors: [colours[0], colours[5], colours[1], colours[0]],
        stroke: { width: [3, 2, 2, 2], curve: 'straight', dashArray: [0, 0, 0, 6] },
        markers: { size: 0 },
        grid: { borderColor: grid },
        legend: { position: 'top', horizontalAlign: 'left' },
        xaxis: { type: 'datetime', max: chartEnd(report.value) || undefined, labels: { datetimeUTC: false } },
        yaxis: { min: 0, forceNiceScale: true, labels: { formatter: (value) => (Number.isFinite(value) ? Math.round(value) : value) } },
        tooltip: { x: { format: 'dd MMM yyyy' }, theme: 'light' },
        annotations: due ? {
            xaxis: [{ x: dayTime(due), borderColor: colours[4], strokeDashArray: 4, label: { text: t('Epics.report_due'), borderColor: colours[4], style: { color: surface, background: colours[4] } } }]
        } : {}
    };
});

defineExpose({ load });
</script>

<style scoped>
.er { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
.er__head { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); flex-wrap: wrap; }
.er__note { margin: 0; color: var(--ink-2); }
.er__msg { margin: 0; padding: var(--sp-6) var(--sp-4); text-align: center; color: var(--ink-2); }
.er__forecast { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--sp-3); margin: 0; color: var(--ink); }
.er__late { color: var(--warn-ink); }
.er__chart { min-height: 320px; }
.er__chart :deep(.apexcharts-tooltip.apexcharts-theme-light) { border-color: var(--border); background: var(--surface); color: var(--ink); }
.er__chart :deep(.apexcharts-tooltip.apexcharts-theme-light .apexcharts-tooltip-title) { border-bottom-color: var(--hairline); background: var(--surface-2); }
.er__chart :deep(.apexcharts-xaxistooltip) { border-color: var(--border); background: var(--surface-2); color: var(--ink); }
.er__chart :deep(.apexcharts-xaxistooltip-bottom::before) { border-bottom-color: var(--border); }
.er__chart :deep(.apexcharts-xaxistooltip-bottom::after) { border-bottom-color: var(--surface-2); }
</style>
