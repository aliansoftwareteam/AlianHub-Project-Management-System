import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h, reactive, ref, nextTick } from 'vue';
import { createPluginBridge, PREFIX } from '@/views/Marketplace/pluginBridge';

const apiRequest = vi.fn();
const getters = reactive({
    'plugins/taskPanels': [],
    'plugins/projectToggleTick': 0,
    'plugins/dataChange': null,
    'settings/companyUserDetail': { userId: 'u1' },
});
const router = { resolve: vi.fn(() => ({ matched: [{}], name: 'Task', params: { cid: 'c1' }, fullPath: '/c1/task' })), push: vi.fn() };

vi.mock('@/services', () => ({ apiRequest: (...args) => apiRequest(...args) }));
vi.mock('vuex', () => ({ useStore: () => ({ getters, dispatch: vi.fn(), commit: vi.fn() }) }));
vi.mock('vue-router', () => ({ useRouter: () => router }));
vi.mock('@/composable/useAppVersion', () => ({ useAppVersion: () => ({ version: ref('15.0.0') }) }));

const APP = 'https://notes.example.test';
const notes = (overrides = {}) => ({
    pluginId: 'notes',
    name: 'Notes',
    status: 'active',
    permissions: ['tasks:read', 'data:read', 'data:write'],
    entryPoints: { taskPanel: { label: 'Notes', url: `${APP}/panel.html` } },
    ...overrides,
});

beforeEach(() => {
    apiRequest.mockReset();
    getters['plugins/taskPanels'] = [];
    getters['plugins/projectToggleTick'] = 0;
    getters['plugins/dataChange'] = null;
});

describe('bridge data calls', () => {
    const setup = (permissions) => {
        const frame = { postMessage: vi.fn() };
        const callApi = vi.fn().mockResolvedValue({ key: 'k', value: 1 });
        const bridge = createPluginBridge({
            plugin: { pluginId: 'notes', appUrl: `${APP}/`, permissions },
            target: () => frame,
            context: () => ({ projectId: 'p1', locale: 'en', theme: 'light', taskId: 't9' }),
            callApi,
            navigate: vi.fn(),
            resize: vi.fn(),
        });
        const send = (type, payload) => bridge.handleMessage({ origin: APP, source: frame, data: { type: PREFIX + type, payload } });
        const posted = () => frame.postMessage.mock.calls.map(([m]) => m);
        return { bridge, callApi, send, posted };
    };

    it('needs data:write to save and data:read to read', async () => {
        const { send, callApi, posted } = setup(['data:read']);
        send('api', { requestId: 1, method: 'getData', args: { key: 'k' } });
        send('api', { requestId: 2, method: 'setData', args: { key: 'k', value: 2 } });
        await flushPromises();
        expect(callApi).toHaveBeenCalledTimes(1);
        expect(callApi).toHaveBeenCalledWith('getData', { key: 'k' });
        const reply = (id) => posted().find((m) => m.payload.requestId === id).payload;
        expect(reply(1)).toEqual({ requestId: 1, result: { key: 'k', value: 1 } });
        expect(reply(2).error.code).toBe('permission_denied');
    });

    it('tells the app which company key changed, and which task is open now', () => {
        const { bridge, posted } = setup([]);
        bridge.sendDataChanged('board');
        bridge.sendContextChanged();
        expect(posted()).toEqual([
            { type: 'alianhub:v1:data-changed', payload: { key: 'board' } },
            { type: 'alianhub:v1:context-changed', payload: { projectId: 'p1', locale: 'en', theme: 'light', taskId: 't9' } },
        ]);
    });
});

describe('plugins store', () => {
    it('turns a data change into a notice without fetching the plugins again', async () => {
        const { default: plugins } = await import('@/store/Plugins/index.js');
        const commit = vi.fn();
        const dispatch = vi.fn();
        plugins.actions.handlePluginEvent({ commit, dispatch }, { action: 'data_changed', pluginId: 'notes', key: 'board' });
        expect(commit).toHaveBeenCalledWith('DATA_CHANGED', { pluginId: 'notes', key: 'board' });
        expect(dispatch).not.toHaveBeenCalled();

        const state = plugins.state();
        plugins.mutations.DATA_CHANGED(state, { pluginId: 'notes', key: 'a' });
        plugins.mutations.DATA_CHANGED(state, { pluginId: 'notes', key: 'a' });
        expect(state.dataChange).toEqual({ pluginId: 'notes', key: 'a', tick: 2 });
    });

    it('lists the active apps that declare a task panel', async () => {
        const { default: plugins } = await import('@/store/Plugins/index.js');
        const state = { ...plugins.state(), list: [notes(), notes({ pluginId: 'off', status: 'inactive' }), notes({ pluginId: 'bare', entryPoints: {} })] };
        expect(plugins.getters.taskPanels(state).map((p) => p.pluginId)).toEqual(['notes']);
    });
});

describe('task panel tabs', () => {
    const mountTabs = async (projectId = 'p1') => {
        const { useTaskPanelTabs } = await import('@/views/Marketplace/taskPanels');
        const project = ref(projectId);
        let tabs;
        mount(defineComponent({ setup() { tabs = useTaskPanelTabs(project); return () => h('div'); } }));
        await flushPromises();
        return { tabs, project };
    };

    it('gives each active panel app a tab, leaving out one without anything to draw', async () => {
        getters['plugins/taskPanels'] = [notes(), notes({ pluginId: 'label-only', entryPoints: { taskPanel: { label: 'Nothing' } } })];
        const { tabs } = await mountTabs();
        expect(tabs.value.map((t) => [t.id, t.label])).toEqual([['plugin:notes', 'Notes']]);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('hides the tab in a project where an admin switched the app off, and reads again when the switch moves', async () => {
        getters['plugins/taskPanels'] = [notes({ projectToggle: true })];
        apiRequest.mockResolvedValue({ data: { data: { enabled: false } } });
        const { tabs, project } = await mountTabs('p1');
        expect(apiRequest).toHaveBeenCalledWith('get', '/api/v2/plugins/notes/projects/p1');
        expect(tabs.value).toEqual([]);

        apiRequest.mockResolvedValue({ data: { data: { enabled: true } } });
        getters['plugins/projectToggleTick'] += 1;
        await flushPromises();
        expect(tabs.value.map((t) => t.id)).toEqual(['plugin:notes']);

        project.value = 'p2';
        await flushPromises();
        expect(apiRequest).toHaveBeenLastCalledWith('get', '/api/v2/plugins/notes/projects/p2');
    });

    it('keeps the tab hidden when its project setting cannot be read', async () => {
        getters['plugins/taskPanels'] = [notes({ projectToggle: true })];
        apiRequest.mockRejectedValue(new Error('offline'));
        const { tabs } = await mountTabs();
        expect(tabs.value).toEqual([]);
    });
});

describe('PluginTaskPanel', () => {
    const mountPanel = async (props = {}) => {
        const PluginTaskPanel = (await import('@/views/Marketplace/PluginTaskPanel.vue')).default;
        return mount(PluginTaskPanel, {
            props: { plugin: notes(), task: { _id: 't1', TaskName: 'Write docs' }, projectId: 'p1', companyId: 'c1', ...props },
            attachTo: document.body,
        });
    };
    const frameWindow = (wrapper) => {
        const win = { postMessage: vi.fn() };
        Object.defineProperty(wrapper.find('iframe').element, 'contentWindow', { value: win, configurable: true });
        return win;
    };

    it('frames the panel URL in the app sandbox and sends init with the task', async () => {
        const wrapper = await mountPanel();
        const iframe = wrapper.find('iframe');
        expect(iframe.attributes('src')).toBe(`${APP}/panel.html`);
        expect(iframe.attributes('sandbox')).toBe('allow-scripts allow-forms allow-same-origin allow-popups');
        const win = frameWindow(wrapper);
        await iframe.trigger('load');
        const [message, origin] = win.postMessage.mock.calls[0];
        expect(origin).toBe(APP);
        expect(message.type).toBe('alianhub:v1:init');
        expect(message.payload).toMatchObject({ companyId: 'c1', projectId: 'p1', userId: 'u1', pluginId: 'notes', entryPoint: 'taskPanel', taskId: 't1', appVersion: '15.0.0' });
        wrapper.unmount();
    });

    it('tells the panel when another task opens, and passes on company data changes for its own app only', async () => {
        const wrapper = await mountPanel();
        const win = frameWindow(wrapper);
        await wrapper.setProps({ task: { _id: 't2' } });
        await nextTick();
        expect(win.postMessage.mock.calls.at(-1)[0]).toMatchObject({ type: 'alianhub:v1:context-changed', payload: { taskId: 't2', projectId: 'p1' } });

        getters['plugins/dataChange'] = { pluginId: 'other', key: 'x', tick: 1 };
        await nextTick();
        getters['plugins/dataChange'] = { pluginId: 'notes', key: 'board', tick: 2 };
        await nextTick();
        const dataMessages = win.postMessage.mock.calls.map(([m]) => m).filter((m) => m.type === 'alianhub:v1:data-changed');
        expect(dataMessages).toEqual([{ type: 'alianhub:v1:data-changed', payload: { key: 'board' } }]);
        wrapper.unmount();
    });

    it('answers the panel\'s API calls through the bridge route', async () => {
        apiRequest.mockResolvedValue({ data: { data: { key: 'note', value: 'hi' } } });
        const wrapper = await mountPanel();
        const win = frameWindow(wrapper);
        window.dispatchEvent(new MessageEvent('message', { origin: APP, source: win, data: { type: 'alianhub:v1:api', payload: { requestId: 'r1', method: 'getData', args: { key: 'note', scope: 'user' } } } }));
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('post', '/api/v2/plugins/notes/bridge', { method: 'getData', args: { key: 'note', scope: 'user' } });
        expect(win.postMessage.mock.calls.at(-1)[0]).toEqual({ type: 'alianhub:v1:api-response', payload: { requestId: 'r1', result: { key: 'note', value: 'hi' } } });
        wrapper.unmount();
    });

    it('shows a reload button after the app reports an error, and frames it again', async () => {
        const wrapper = await mountPanel();
        const win = frameWindow(wrapper);
        window.dispatchEvent(new MessageEvent('message', { origin: APP, source: win, data: { type: 'alianhub:v1:error', payload: { message: 'boom' } } }));
        await nextTick();
        expect(wrapper.find('iframe').exists()).toBe(false);
        expect(wrapper.text()).toContain('TaskPanel.plugin_tab_failed');
        await wrapper.find('[data-test="plugin-task-panel-reload"]').trigger('click');
        expect(wrapper.find('iframe').exists()).toBe(true);
        wrapper.unmount();
    });
});

describe('UninstallConfirm', () => {
    it('says how many saved items go with the app', async () => {
        apiRequest.mockResolvedValue({ data: { data: { dataItems: 4, projectSettings: 2 } } });
        const UninstallConfirm = (await import('@/views/Marketplace/UninstallConfirm.vue')).default;
        const ConfirmDelete = { props: ['title', 'description'], template: '<div class="cd">{{ description }}</div>' };
        const wrapper = mount(UninstallConfirm, {
            props: { plugin: { pluginId: 'notes', name: 'Notes', projectToggle: false } },
            global: { stubs: { ConfirmDelete } },
        });
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('get', '/api/v2/plugins/notes');
        expect(wrapper.find('.cd').text()).toContain('Marketplace.uninstall_data');
        expect(wrapper.find('.cd').text()).not.toContain('Marketplace.uninstall_projects');
    });
});
