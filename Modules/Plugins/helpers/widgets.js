const cache = require('../../../Config/cache');
const logger = require('../../../Config/loggerConfig');
const { safeFetch } = require('../../Agents/engine/safeFetch');
const { webhookAllowlist } = require('../../Webhooks/helpers/privateHostAllowlist');
const { signPayload } = require('../../Webhooks/helpers/webhookRules');

const WIDGET_TYPES = ['iframe', 'counter', 'chart'];
const CHART_TYPES = ['bar', 'line', 'area', 'pie', 'donut'];
const KEY = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const MAX_WIDGETS = 10;
const MAX_LABEL = 60;
const MAX_DESCRIPTION = 200;
const MAX_POINTS = 50;
const MAX_SERIES = 5;
const MAX_TEXT = 60;
const SIZE = { w: [3, 12], h: [4, 22] };
const DEFAULT_SIZE = { w: 4, h: 8 };
const DATA_TTL_SECONDS = 60;
const DATA_TIMEOUT_MS = 5000;
const DATA_CAP_BYTES = 64 * 1024;

const failure = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code });
const inRange = (value, [min, max]) => Number.isInteger(value) && value >= min && value <= max;
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

/* isUrl is the manifest's https rule (http only on localhost), passed in so this file needs no manifest import. */
function validateWidgets(widgets, isUrl) {
    if (!Array.isArray(widgets)) return ['widgets must be an array'];
    const errors = [];
    if (widgets.length > MAX_WIDGETS) errors.push(`at most ${MAX_WIDGETS} widgets`);
    const seen = new Set();
    widgets.forEach((w, i) => {
        const at = `widgets[${i}]`;
        if (!w || typeof w !== 'object') { errors.push(`${at} must be an object`); return; }
        if (typeof w.key !== 'string' || !KEY.test(w.key)) errors.push(`${at}.key must be lowercase letters, digits, - or _`);
        else if (seen.has(w.key)) errors.push(`${at}.key is used twice`);
        else seen.add(w.key);
        if (!isText(w.label, MAX_LABEL)) errors.push(`${at}.label is required, at most ${MAX_LABEL} characters`);
        if (w.description !== undefined && (typeof w.description !== 'string' || w.description.length > MAX_DESCRIPTION)) errors.push(`${at}.description is at most ${MAX_DESCRIPTION} characters`);
        if (!WIDGET_TYPES.includes(w.type)) errors.push(`${at}.type must be one of ${WIDGET_TYPES.join(', ')}`);
        if (w.type === 'iframe' && !isUrl(w.url)) errors.push(`${at}.url must be an https URL (http only on localhost)`);
        if ((w.type === 'counter' || w.type === 'chart') && !isUrl(w.dataUrl)) errors.push(`${at}.dataUrl must be an https URL (http only on localhost)`);
        if (w.size !== undefined && (!w.size || !inRange(w.size.w, SIZE.w) || !inRange(w.size.h, SIZE.h))) {
            errors.push(`${at}.size needs whole w ${SIZE.w.join('-')} and h ${SIZE.h.join('-')}`);
        }
    });
    return errors;
}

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

    const cached = await cache.get(cacheKey(companyId, plugin.pluginId, key));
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
    await cache.set(cacheKey(companyId, plugin.pluginId, key), answer, DATA_TTL_SECONDS);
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
