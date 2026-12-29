jest.mock('../Modules/Agents/engine/safeFetch', () => ({ safeFetch: jest.fn() }));

const crypto = require('crypto');
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const { myCache } = require('../Config/config');
const { validateManifest } = require('../Modules/Plugins/helpers/manifest');
const widgets = require('../Modules/Plugins/helpers/widgets');

const C = '6f0000000000000000000c01';
const SECRET = 'widget-secret';
const signingSecret = jest.fn(async () => SECRET);

const counter = { key: 'open-bugs', label: 'Open bugs', type: 'counter', dataUrl: 'https://plugin.example/data/open-bugs' };
const chart = { key: 'weekly', label: 'Weekly', type: 'chart', chartType: 'line', dataUrl: 'https://plugin.example/data/weekly' };
const frame = { key: 'board', label: 'Board', type: 'iframe', url: 'https://plugin.example/board' };
const plugin = (overrides = {}) => ({ pluginId: 'bug-board', status: 'active', widgets: [counter, chart, frame], ...overrides });
const answer = (body, status = 200) => ({ status, body: JSON.stringify(body) });

beforeEach(() => {
    jest.clearAllMocks();
    myCache.flushAll();
});

describe('widgets in the manifest', () => {
    const manifest = (list) => ({ id: 'x', name: 'X', version: '1.0.0', widgets: list });

    it('accepts the three widget types', () => {
        expect(validateManifest(manifest([counter, chart, { ...frame, size: { w: 6, h: 10 } }]))).toEqual({ valid: true, errors: [] });
    });

    it('refuses a bad key, a repeated key, an unknown type and a missing URL', () => {
        const { errors } = validateManifest(manifest([
            { ...counter, key: 'Open Bugs' },
            counter,
            { ...counter, key: 'other' },
            { key: 'x2', label: 'X', type: 'gauge' },
            { key: 'x3', label: 'X', type: 'iframe' },
            { key: 'x4', label: 'X', type: 'counter', dataUrl: 'http://plugin.example' },
        ]));
        const all = errors.join('\n');
        expect(all).toMatch(/widgets\[0\]\.key must be lowercase/);
        expect(all).not.toMatch(/widgets\[1\]\.key is used twice/);
        expect(all).toMatch(/widgets\[3\]\.type must be one of/);
        expect(all).toMatch(/widgets\[4\]\.url must be an https URL/);
        expect(all).toMatch(/widgets\[5\]\.dataUrl must be an https URL/);
        expect(validateManifest(manifest([counter, counter])).errors.join()).toMatch(/widgets\[1\]\.key is used twice/);
    });

    it('refuses a size off the grid and more than ten widgets', () => {
        expect(validateManifest(manifest([{ ...counter, size: { w: 13, h: 8 } }])).errors.join()).toMatch(/size/);
        const many = Array.from({ length: 11 }, (_, i) => ({ ...counter, key: `w${i}` }));
        expect(validateManifest(manifest(many)).errors.join()).toMatch(/at most 10 widgets/);
    });
});

describe('checking what a plugin answers', () => {
    it('keeps a counter value with an optional label, unit and trend', () => {
        expect(widgets.checkCounter({ value: 12, label: 'bugs', unit: '%', trend: -3, extra: 'x' }))
            .toEqual({ value: 12, label: 'bugs', unit: '%', trend: -3 });
        expect(() => widgets.checkCounter({ value: '12' })).toThrow(/numeric value/);
    });

    it('keeps a chart with one number per label per series', () => {
        expect(widgets.checkChart({ labels: ['Mon', 'Tue'], series: [{ name: 'Opened', values: [3, 4] }] }, 'line'))
            .toEqual({ chartType: 'line', labels: ['Mon', 'Tue'], series: [{ name: 'Opened', values: [3, 4] }] });
        expect(() => widgets.checkChart({ labels: ['Mon', 'Tue'], series: [{ values: [3] }] })).toThrow(/one number per label/);
        expect(() => widgets.checkChart({ chartType: 'pie', labels: ['a'], series: [{ values: [1] }, { values: [2] }] })).toThrow(/one series/);
        expect(() => widgets.checkChart({ labels: [], series: [] })).toThrow(/labels/);
    });
});

describe('fetching widget data', () => {
    it('asks the plugin with a signed request and caches the answer for a minute', async () => {
        safeFetch.mockResolvedValue(answer({ value: 7, label: 'open' }));
        const data = await widgets.widgetData({ companyId: C, plugin: plugin(), key: 'open-bugs', signingSecret });
        expect(data).toMatchObject({ type: 'counter', value: 7, label: 'open', fetchedAt: expect.any(String) });

        const [url, opts] = safeFetch.mock.calls[0];
        expect(url).toBe(counter.dataUrl);
        expect(JSON.parse(opts.data)).toMatchObject({ event: 'widget.data', pluginId: 'bug-board', companyId: C, widgetKey: 'open-bugs' });
        expect(opts.headers['X-AlianHub-Signature']).toBe('sha256=' + crypto.createHmac('sha256', SECRET).update(opts.data).digest('hex'));
        expect(opts.maxRedirects).toBe(0);

        await widgets.widgetData({ companyId: C, plugin: plugin(), key: 'open-bugs', signingSecret });
        expect(safeFetch).toHaveBeenCalledTimes(1);
    });

    it('takes the declared chart type when the answer names none', async () => {
        safeFetch.mockResolvedValue(answer({ labels: ['a', 'b'], series: [{ name: 's', values: [1, 2] }] }));
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'weekly', signingSecret }))
            .resolves.toMatchObject({ type: 'chart', chartType: 'line', labels: ['a', 'b'] });
    });

    it('refuses an unknown widget, an iframe widget and an inactive plugin without asking', async () => {
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'nope', signingSecret })).rejects.toMatchObject({ statusCode: 404 });
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'board', signingSecret })).rejects.toMatchObject({ code: 'not_a_data_widget' });
        await expect(widgets.widgetData({ companyId: C, plugin: plugin({ status: 'inactive' }), key: 'open-bugs', signingSecret })).rejects.toMatchObject({ statusCode: 409 });
        await expect(widgets.widgetData({ companyId: C, plugin: null, key: 'open-bugs', signingSecret })).rejects.toMatchObject({ statusCode: 404 });
        expect(safeFetch).not.toHaveBeenCalled();
    });

    it('reports a plugin that fails, answers badly or is unreachable, and caches none of it', async () => {
        safeFetch.mockResolvedValueOnce(answer({}, 500));
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'open-bugs', signingSecret })).rejects.toMatchObject({ statusCode: 502, code: 'widget_unavailable' });
        safeFetch.mockResolvedValueOnce({ status: 200, body: 'not json' });
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'open-bugs', signingSecret })).rejects.toMatchObject({ code: 'widget_invalid' });
        safeFetch.mockResolvedValueOnce(answer({ value: 'many' }));
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'open-bugs', signingSecret })).rejects.toMatchObject({ code: 'widget_invalid' });
        safeFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));
        await expect(widgets.widgetData({ companyId: C, plugin: plugin(), key: 'open-bugs', signingSecret })).rejects.toMatchObject({ code: 'widget_unavailable' });
        expect(myCache.get(widgets.cacheKey(C, 'bug-board', 'open-bugs'))).toBeUndefined();
    });
});
