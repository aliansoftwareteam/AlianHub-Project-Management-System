import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive, ref } from 'vue';
import { CARD_META_KEY } from '@/components/organisms/DashboardCard/useCardMeta';
import { pluginWidgetEntries, parseWidgetCardKey, widgetCardKey, isWidgetCardKey } from '@/plugins/dashboard/pluginWidgets';
import { cardComponent } from '@/plugins/dashboard/cardRegistry';

const apiRequest = vi.fn();
const plugins = { list: [] };

vi.mock('@/services', () => ({ apiRequest: (...args) => apiRequest(...args) }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'plugins/pluginById': (id) => plugins.list.find((p) => p.pluginId === id) || null, 'settings/companyUserDetail': {} } }) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ resolve: () => ({ matched: [] }), push: vi.fn() }) }));
vi.mock('@/composable/useAppVersion', () => ({ useAppVersion: () => ({ version: ref('15.0.0') }) }));

const counter = { key: 'open-bugs', label: 'Open bugs', type: 'counter', dataUrl: 'https://p.example/a', description: 'Bugs still open' };
const chart = { key: 'weekly', label: 'Weekly', type: 'chart', dataUrl: 'https://p.example/b', size: { w: 6, h: 10 } };
const frame = { key: 'board', label: 'Board', type: 'iframe', url: 'https://p.example/board' };
const bugBoard = (overrides = {}) => ({ pluginId: 'bug-board', name: 'Bug Board', status: 'active', permissions: ['tasks:read'], widgets: [counter, chart, frame], ...overrides });

describe('plugin widget catalogue entries', () => {
    it('turns each active plugin widget into a card the picker can add', () => {
        const entries = pluginWidgetEntries([bugBoard(), bugBoard({ pluginId: 'off', status: 'inactive' })]);
        expect(entries.map((e) => e.key)).toEqual(['plugin:bug-board:open-bugs', 'plugin:bug-board:weekly', 'plugin:bug-board:board']);
        expect(entries[0]).toMatchObject({ family: 'plugins', built: true, title: 'Open bugs', answer: 'Bugs still open', scope: 'Bug Board', period: null, size: { w: 4, h: 8 } });
        expect(entries[1].size).toMatchObject({ w: 6, h: 10, minW: 3, maxW: 12 });
    });

    it('reads a card key back, and renders it with the widget card', () => {
        expect(parseWidgetCardKey(widgetCardKey('bug-board', 'open-bugs'))).toEqual({ pluginId: 'bug-board', widgetKey: 'open-bugs' });
        expect(parseWidgetCardKey('DueSoonCard')).toBeNull();
        expect(isWidgetCardKey('plugin:bug-board:')).toBe(false);
        expect(cardComponent('plugin:bug-board:open-bugs')).toBeTruthy();
        expect(cardComponent('plugin:broken')).toBeNull();
    });
});

describe('PluginWidgetCard', () => {
    let PluginWidgetCard;
    let meta;

    const mountCard = (componentId) => mount(PluginWidgetCard, {
        props: { componentId, cardUID: 'c1' },
        global: {
            provide: { [CARD_META_KEY]: meta, $companyId: ref('company-1') },
            stubs: { ApexChart: { props: ['type', 'series', 'options'], template: '<div class="apex" :data-type="type">{{ JSON.stringify(series) }}</div>' } },
        },
    });

    beforeEach(async () => {
        apiRequest.mockReset();
        plugins.list = [bugBoard()];
        meta = reactive({ state: '', note: '', updatedAt: null, emptyText: '', emptyAction: '', error: '' });
        PluginWidgetCard = (await import('@/components/organisms/PluginWidgetCard/PluginWidgetCard.vue')).default;
    });

    it('shows a counter from the data route', async () => {
        apiRequest.mockResolvedValue({ data: { data: { type: 'counter', value: 1234, label: 'open', unit: '', trend: -2, fetchedAt: '2026-12-16T10:00:00Z' } } });
        const wrapper = mountCard('plugin:bug-board:open-bugs');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('get', '/api/v2/plugins/bug-board/widgets/open-bugs/data');
        expect(wrapper.find('[data-test="plugin-widget-counter"]').text()).toContain('1,234');
        expect(wrapper.find('.pwc__trend--down').exists()).toBe(true);
        expect(meta.state).toBe('ready');
        expect(meta.updatedAt).toBe(Date.parse('2026-12-16T10:00:00Z'));
    });

    it('draws a chart series per label set', async () => {
        apiRequest.mockResolvedValue({ data: { data: { type: 'chart', chartType: 'bar', labels: ['Mon', 'Tue'], series: [{ name: 'Opened', values: [3, 4] }] } } });
        const wrapper = mountCard('plugin:bug-board:weekly');
        await flushPromises();
        const apex = wrapper.find('.apex');
        expect(apex.attributes('data-type')).toBe('bar');
        expect(JSON.parse(apex.text())).toEqual([{ name: 'Opened', data: [3, 4] }]);
    });

    it('reports the server\'s reason when the plugin does not answer', async () => {
        apiRequest.mockRejectedValue({ response: { data: { statusText: 'The plugin did not answer' } } });
        mountCard('plugin:bug-board:open-bugs');
        await flushPromises();
        expect(meta).toMatchObject({ state: 'error', error: 'The plugin did not answer' });
    });

    it('loads an iframe widget at its URL without calling the data route', async () => {
        const wrapper = mountCard('plugin:bug-board:board');
        await flushPromises();
        expect(wrapper.find('iframe').attributes('src')).toBe('https://p.example/board');
        expect(wrapper.find('iframe').attributes('sandbox')).not.toContain('allow-top-navigation');
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('says so when the plugin is gone', async () => {
        plugins.list = [bugBoard({ status: 'inactive' })];
        mountCard('plugin:bug-board:open-bugs');
        await flushPromises();
        expect(meta).toMatchObject({ state: 'error', error: 'Dash.plugin_widget_missing' });
        expect(apiRequest).not.toHaveBeenCalled();
    });
});
