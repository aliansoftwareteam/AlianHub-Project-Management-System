import { CHART_TYPES, isText } from '../../../rules/widgetRules.cjs';
import { refusal } from './errors.js';
import { postSigned, receiverOf } from './signed.js';

const DATA_TIMEOUT_MS = 5000;
const MAX_POINTS = 50;
const MAX_SERIES = 5;
const MAX_TEXT = 60;

const wrong = (message) => refusal('widget_invalid', message);
const unavailable = (message) => refusal('widget_unavailable', message);

export function counterOf(data) {
    if (typeof data?.value !== 'number' || !Number.isFinite(data.value)) throw wrong('A counter needs a numeric value');
    return {
        type: 'counter',
        value: data.value,
        label: isText(data.label, MAX_TEXT) ? data.label : '',
        unit: isText(data.unit, 12) ? data.unit : '',
        trend: typeof data.trend === 'number' && Number.isFinite(data.trend) ? data.trend : null,
    };
}

export function chartOf(data, declared) {
    const chartType = [data?.chartType, declared, 'bar'].find((type) => CHART_TYPES.includes(type));
    const { labels, series } = data || {};
    if (!Array.isArray(labels) || !labels.length || labels.length > MAX_POINTS || !labels.every((label) => isText(String(label), MAX_TEXT))) {
        throw wrong(`A chart needs 1 to ${MAX_POINTS} labels`);
    }
    if (!Array.isArray(series) || !series.length || series.length > MAX_SERIES) throw wrong(`A chart needs 1 to ${MAX_SERIES} series`);
    const clean = series.map((one) => {
        const values = one?.values;
        if (!Array.isArray(values) || values.length !== labels.length || !values.every((value) => typeof value === 'number' && Number.isFinite(value))) {
            throw wrong('Each series needs one number per label');
        }
        return { name: isText(one.name, MAX_TEXT) ? one.name : '', values };
    });
    if ((chartType === 'pie' || chartType === 'donut') && clean.length !== 1) throw wrong('A pie chart takes one series');
    return { type: 'chart', chartType, labels: labels.map(String), series: clean };
}

/** Asks the app's own server for a counter or a chart, as AlianHub does, but without keeping the answer for a minute. */
export async function widgetData({ key, manifest, workspace, secret, locate }) {
    const widget = (manifest.widgets || []).find((one) => one?.key === key);
    if (!widget) throw refusal('not_found', 'Widget not found');
    if (widget.type === 'iframe') throw refusal('not_a_data_widget', 'An iframe widget loads its own data');

    const { status, answer, error } = await postSigned({
        url: receiverOf(widget.dataUrl, locate),
        secret,
        timeoutMs: DATA_TIMEOUT_MS,
        headers: {
            Accept: 'application/json',
            'X-AlianHub-Event': 'widget.data',
            'X-AlianHub-Plugin': manifest.id,
            'X-AlianHub-Widget': key,
        },
        body: { event: 'widget.data', pluginId: manifest.id, companyId: workspace.companyId, widgetKey: key, requestedAt: new Date().toISOString() },
    });
    if (error) throw unavailable(`The plugin did not answer (${error})`);
    if (status < 200 || status >= 300) throw unavailable(`The plugin answered ${status}`);
    let data;
    try {
        data = JSON.parse(answer);
    } catch {
        throw wrong('The plugin did not answer with JSON');
    }
    return widget.type === 'counter' ? counterOf(data) : chartOf(data, widget.chartType);
}
