<template>
    <div class="pwc" :data-widget-type="widget ? widget.type : ''" data-test="plugin-widget">
        <iframe
            v-if="widget && widget.type === 'iframe'"
            ref="frame"
            class="pwc__frame"
            :src="widget.url"
            sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
            :title="widget.label"
            @load="onFrameLoad"
        ></iframe>

        <div v-else-if="data && data.type === 'counter'" class="pwc__counter" data-test="plugin-widget-counter">
            <div class="pwc__value">
                <span>{{ formatted(data.value) }}</span><span v-if="data.unit" class="pwc__unit">{{ data.unit }}</span>
            </div>
            <div v-if="data.label" class="pwc__label">{{ data.label }}</div>
            <div v-if="data.trend !== null" class="pwc__trend" :class="data.trend >= 0 ? 'pwc__trend--up' : 'pwc__trend--down'">
                {{ data.trend >= 0 ? '▲' : '▼' }} {{ formatted(Math.abs(data.trend)) }}
            </div>
        </div>

        <div v-else-if="data && data.type === 'chart'" class="pwc__chart" data-test="plugin-widget-chart">
            <ApexChart :type="data.chartType" height="100%" :options="chartOptions" :series="chartSeries" />
        </div>
    </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, inject } from 'vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { apiRequest } from '@/services';
import { useCardMeta } from '@/components/organisms/DashboardCard/useCardMeta';
import { useChartTokens } from '@/utils/chartTokens';
import { useAppVersion } from '@/composable/useAppVersion';
import { parseWidgetCardKey } from '@/plugins/dashboard/pluginWidgets';
import { createPluginBridge } from '@/views/Marketplace/pluginBridge';
import { reportAppError } from '@/views/Marketplace/reportAppError';
import { languageTagOf } from '@/views/Settings/Language/localePrefs';

defineOptions({ name: 'PluginWidgetCard' });

const props = defineProps({
    cardUID: { type: [String, Number], default: '' },
    componentId: { type: String, default: '' },
    cardData: { type: Object, default: () => ({}) },
    filterData: { type: [Array, Object], default: () => [] },
    refreshTrigger: { type: [Number, String], default: 0 },
    companyUserDetail: { type: Object, default: () => ({}) },
    allProjectsArrayFilter: { type: Array, default: () => [] },
    taskStatusArray: { type: [Array, Object], default: () => ({}) },
});

const store = useStore();
const router = useRouter();
const { t, locale } = useI18n();
const meta = useCardMeta();
const chartTokens = useChartTokens();
const { version: appVersion } = useAppVersion();
const companyId = inject('$companyId', ref(''));

const frame = ref(null);
const data = ref(null);

const parsed = computed(() => parseWidgetCardKey(props.componentId));
const plugin = computed(() => (parsed.value ? store.getters['plugins/pluginById'](parsed.value.pluginId) : null));
const widget = computed(() => {
    const list = (plugin.value && plugin.value.status === 'active' && plugin.value.widgets) || [];
    return list.find((w) => w && w.key === parsed.value?.widgetKey) || null;
});

const numberFormat = computed(() => new Intl.NumberFormat(languageTagOf(locale.value)));
const formatted = (value) => numberFormat.value.format(value);

const currentTheme = () => document.documentElement.getAttribute('data-theme') || 'light';

const bridge = computed(() => (widget.value && widget.value.type === 'iframe' ? createPluginBridge({
    plugin: { ...plugin.value, appUrl: widget.value.url },
    target: () => frame.value?.contentWindow || null,
    context: () => ({
        companyId: companyId.value,
        projectId: null,
        userId: props.companyUserDetail?.userId || store.getters['settings/companyUserDetail']?.userId || null,
        locale: locale.value,
        theme: currentTheme(),
        pluginId: plugin.value.pluginId,
        permissions: [...(plugin.value.permissions || [])],
        appVersion: appVersion.value,
        widgetKey: widget.value.key,
    }),
    callApi: (method, args) => apiRequest('post', `/api/v2/plugins/${encodeURIComponent(plugin.value.pluginId)}/bridge`, { method, args }).then((res) => res.data.data),
    navigate: (path) => {
        const target = router.resolve(path);
        if (!target.matched.length || target.params.cid !== companyId.value) return false;
        router.push(target.fullPath);
        return true;
    },
    resize: () => {},
    onError: () => { meta.state = 'error'; },
    reportError: (error) => reportAppError(plugin.value.pluginId, error),
}) : null));

function onFrameLoad() {
    bridge.value?.sendInit();
    meta.state = 'ready';
}

async function load() {
    if (!widget.value) {
        meta.state = 'error';
        meta.error = t('Dash.plugin_widget_missing');
        return;
    }
    if (widget.value.type === 'iframe') {
        meta.state = 'loading';
        if (frame.value) frame.value.src = widget.value.url;
        return;
    }
    meta.state = 'loading';
    meta.error = '';
    try {
        const res = await apiRequest('get', `/api/v2/plugins/${encodeURIComponent(plugin.value.pluginId)}/widgets/${encodeURIComponent(widget.value.key)}/data`);
        data.value = res?.data?.data || null;
        const fetchedAt = Date.parse(data.value?.fetchedAt || '');
        meta.updatedAt = Number.isFinite(fetchedAt) ? fetchedAt : Date.now();
        meta.state = data.value ? 'ready' : 'empty';
    } catch (error) {
        data.value = null;
        meta.error = error?.response?.data?.statusText || t('Dash.plugin_widget_failed');
        meta.state = 'error';
    }
}

const chartSeries = computed(() => {
    const d = data.value;
    if (!d || d.type !== 'chart') return [];
    if (d.chartType === 'pie' || d.chartType === 'donut') return d.series[0].values;
    return d.series.map((s, i) => ({ name: s.name || t('Dash.plugin_widget_series', { n: i + 1 }), data: s.values }));
});

const chartOptions = computed(() => {
    const d = data.value || {};
    const tokens = chartTokens.value;
    const round = d.chartType === 'pie' || d.chartType === 'donut';
    const axisLabels = { style: { colors: tokens.ink2 } };
    return {
        chart: { id: `plugin-widget-${props.cardUID}`, toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: false }, background: 'transparent', fontFamily: 'inherit' },
        colors: tokens.series,
        labels: round ? d.labels : undefined,
        legend: { show: round || (d.series || []).length > 1, labels: { colors: tokens.ink2 } },
        dataLabels: { enabled: false },
        stroke: { width: d.chartType === 'line' || d.chartType === 'area' ? 2 : (round ? 1 : 0), colors: round ? [tokens.surface] : undefined },
        grid: { borderColor: tokens.grid },
        xaxis: round ? undefined : { categories: d.labels || [], labels: axisLabels, axisBorder: { color: tokens.grid }, axisTicks: { color: tokens.grid } },
        yaxis: round ? undefined : { labels: axisLabels },
        tooltip: { theme: currentTheme() === 'dark' ? 'dark' : 'light' },
    };
});

const handleMessage = (event) => bridge.value?.handleMessage(event);
let themeObserver;

watch(() => props.refreshTrigger, load);
watch(() => store.getters['plugins/dataChange'], (change) => {
    if (change?.pluginId === plugin.value?.pluginId) bridge.value?.sendDataChanged(change.key);
});
watch(() => widget.value?.key, load);

onMounted(() => {
    window.addEventListener('message', handleMessage);
    themeObserver = new MutationObserver(() => bridge.value?.sendContextChanged());
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    load();
});

onBeforeUnmount(() => {
    window.removeEventListener('message', handleMessage);
    if (themeObserver) themeObserver.disconnect();
});
</script>

<style scoped>
.pwc { height: 100%; display: flex; flex-direction: column; }
.pwc__frame { flex: 1 1 auto; width: 100%; min-height: 0; border: 0; background: transparent; }
.pwc__counter { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center; gap: var(--sp-1); padding: var(--sp-4) 0; }
.pwc__value { font-size: calc(var(--fs-xl, 20px) * 2); font-weight: 600; line-height: 1.1; color: var(--ink); font-variant-numeric: tabular-nums; }
.pwc__unit { margin-left: 4px; font-size: calc(var(--fs-xl, 20px) - 2px); color: var(--ink-2); }
.pwc__label { font-size: var(--fs-sm, 12.5px); color: var(--ink-2); }
.pwc__trend { font-size: var(--fs-sm, 12.5px); font-weight: 600; }
.pwc__trend--up { color: var(--ok-ink); }
.pwc__trend--down { color: var(--danger-ink); }
.pwc__chart { flex: 1 1 auto; min-height: 0; }
</style>
