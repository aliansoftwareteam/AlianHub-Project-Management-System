const { myCache } = require('../../../Config/config');
const logger = require('../../../Config/loggerConfig');
const { safeFetch } = require('../../Agents/engine/safeFetch');
const { webhookAllowlist } = require('../../Webhooks/helpers/privateHostAllowlist');
const { signPayload } = require('../../Webhooks/helpers/webhookRules');
const { WIDGET_TYPES, CHART_TYPES, isText, validateWidgets } = require('./widgetRules');

const MAX_POINTS = 50;
const MAX_SERIES = 5;
const MAX_TEXT = 60;
const DEFAULT_SIZE = { w: 4, h: 8 };
const DATA_TTL_SECONDS = 60;
const DATA_TIMEOUT_MS = 5000;
const DATA_CAP_BYTES = 64 * 1024;

const failure = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });

const widgetOf = (plugin, key) => ((plugin && plugin.widgets) || []).find((w) => w && w.key === key) || null;
const sizeOf = (widget) => ({ ...DEFAULT_SIZE, ...((widget && widget.size) || {}) });

function checkCounter(data) {
    const value = Number(data && data.value);
    if (!data || typeof data.value !== 'number' || !Number.isFinite(value)) throw failure('A counter needs a numeric value', 502, 'widget_invalid');
    return {
        value,
        label: isText(data.label, MAX_TEXT) ? data.label : '',
        unit: isText(data.unit, 12) ? data.unit : '',
        trend: typeof data.trend === 'number' && Number.isFinite(data.trend) ? data.trend : null,
    };
}

function checkChart(data, declared) {
    const chartType = CHART_TYPES.includes(data && data.chartType) ? data.chartType : (CHART_TYPES.includes(declared) ? declared : 'bar');
    const labels = data && data.labels;
    const series = data && data.series;
    if (!Array.isArray(labels) || !labels.length || labels.length > MAX_POINTS || !labels.every((l) => isText(String(l), MAX_TEXT))) {
        throw failure(`A chart needs 1 to ${MAX_POINTS} labels`, 502, 'widget_invalid');
    }
    if (!Array.isArray(series) || !series.length || series.length > MAX_SERIES) throw failure(`A chart needs 1 to ${MAX_SERIES} series`, 502, 'widget_invalid');
    const clean = series.map((s) => {
        const values = s && s.values;
        if (!Array.isArray(values) || values.length !== labels.length || !values.every((v) => typeof v === 'number' && Number.isFinite(v))) {
            throw failure('Each series needs one number per label', 502, 'widget_invalid');
        }
        return { name: isText(s.name, MAX_TEXT) ? s.name : '', values };
    });
    if ((chartType === 'pie' || chartType === 'donut') && clean.length !== 1) throw failure('A pie chart takes one series', 502, 'widget_invalid');
    return { chartType, labels: labels.map(String), series: clean };
}

const cacheKey = (companyId, pluginId, key) => `pluginWidget:${companyId}:${pluginId}:${key}`;

/* The plugin's server answers for the whole workspace, so one answer is shared by everyone who views the card. */
async function widgetData({ companyId, plugin, key, signingSecret }) {
    if (!plugin || plugin.status === 'uninstalled') throw failure('Plugin not found', 404, 'not_found');
    if (plugin.status !== 'active') throw failure('The plugin is not active', 409, 'plugin_inactive');
    const widget = widgetOf(plugin, key);
    if (!widget) throw failure('Widget not found', 404, 'not_found');
    if (widget.type === 'iframe') throw failure('An iframe widget loads its own data', 400, 'not_a_data_widget');

    const cached = myCache.get(cacheKey(companyId, plugin.pluginId, key));
    if (cached) return cached;

    const secret = await signingSecret(companyId, plugin.pluginId);
    if (!secret) throw failure('The signing secret is unavailable', 502, 'widget_unavailable');
    const bodyString = JSON.stringify({ event: 'widget.data', pluginId: plugin.pluginId, companyId: String(companyId), widgetKey: key, requestedAt: new Date().toISOString() });
    let response;
    try {
        response = await safeFetch(widget.dataUrl, {
            allowlist: webhookAllowlist(),
            method: 'post',
            data: bodyString,
            timeoutMs: DATA_TIMEOUT_MS,
            maxBytes: DATA_CAP_BYTES,
            maxRedirects: 0,
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'User-Agent': 'AlianHub-Plugins/1.0',
                'X-AlianHub-Event': 'widget.data',
                'X-AlianHub-Plugin': plugin.pluginId,
                'X-AlianHub-Widget': key,
                'X-AlianHub-Signature': signPayload(secret, bodyString),
            },
        });
    } catch (error) {
        logger.warn(`[plugin-widgets] ${plugin.pluginId}/${key}: ${error.message}`);
        throw failure('The plugin did not answer', 502, 'widget_unavailable');
    }
    if (response.status < 200 || response.status >= 300) throw failure(`The plugin answered ${response.status}`, 502, 'widget_unavailable');
    let parsed;
    try { parsed = JSON.parse(response.body); } catch { throw failure('The plugin did not answer with JSON', 502, 'widget_invalid'); }

    const data = widget.type === 'counter'
        ? { type: 'counter', ...checkCounter(parsed) }
        : { type: 'chart', ...checkChart(parsed, widget.chartType) };
    const answer = { ...data, fetchedAt: new Date().toISOString() };
    myCache.set(cacheKey(companyId, plugin.pluginId, key), answer, DATA_TTL_SECONDS);
    return answer;
}

module.exports = {
    WIDGET_TYPES,
    CHART_TYPES,
    DEFAULT_SIZE,
    validateWidgets,
    widgetOf,
    sizeOf,
    checkCounter,
    checkChart,
    widgetData,
    cacheKey,
};
