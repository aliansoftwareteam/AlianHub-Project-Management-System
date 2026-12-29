import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';

const APP = 'https://apps.example.test';
const apiRequest = vi.fn();
const route = reactive({ params: { cid: 'c1', pluginId: 'board' }, query: {} });
const state = { plugin: null, roleType: 1 };

vi.mock('@/services', () => ({ apiRequest: (...args) => apiRequest(...args) }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: vi.fn(), resolve: vi.fn() }) }));
vi.mock('@/composable/useAppVersion', () => ({ useAppVersion: () => ({ version: { value: '15.2.0' } }) }));
vi.mock('@/components/organisms/Shell/shellState', () => ({ isPluginPinned: () => false, togglePluginPin: vi.fn() }));
vi.mock('vuex', () => ({
    useStore: () => ({
        getters: {
            'plugins/pluginById': () => state.plugin,
            'plugins/loaded': true,
            'plugins/loadFailed': false,
            'plugins/dataChange': null,
            'settings/companyUserDetail': { roleType: state.roleType, userId: 'u1' },
        },
        dispatch: vi.fn(),
        commit: vi.fn(),
    }),
}));

const EmptyState = { props: ['title', 'message', 'actionLabel'], template: '<div class="empty">{{ title }}|{{ message }}|{{ actionLabel }}</div>' };

async function mountPage() {
    const PluginPage = (await import('@/views/Marketplace/PluginPage.vue')).default;
    const wrapper = mount(PluginPage, { global: { stubs: { EmptyState, CardSkeleton: true, PluginIcon: true, UninstallConfirm: true, PluginSettingsForm: true, PluginWebhooks: true } }, attachTo: document.body });
    await flushPromises();
    return wrapper;
}

const report = async (wrapper, payload) => {
    const source = wrapper.find('iframe').element.contentWindow;
    window.dispatchEvent(new MessageEvent('message', { origin: APP, source, data: { type: 'alianhub:v1:error', payload } }));
    await flushPromises();
};

beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue({ data: { data: {} } });
    state.roleType = 1;
    state.plugin = { pluginId: 'board', name: 'Board', status: 'active', pluginType: 'app', appUrl: `${APP}/index.html`, permissions: [] };
});

describe('an app the Marketplace stopped', () => {
    it('is not opened, says why, and can be uninstalled by an admin', async () => {
        state.plugin = { ...state.plugin, status: 'blocked', blockedReason: 'It leaks data' };
        const wrapper = await mountPage();
        expect(wrapper.find('iframe').exists()).toBe(false);
        expect(wrapper.find('[data-test="pp-blocked"]').text()).toBe('Marketplace.blocked_title|Marketplace.blocked_body|Marketplace.uninstall');
        expect(wrapper.find('.pp-topbar-actions').exists()).toBe(false);
        wrapper.unmount();
    });

    it('offers a member nothing to press', async () => {
        state.roleType = 3;
        state.plugin = { ...state.plugin, status: 'blocked' };
        const wrapper = await mountPage();
        expect(wrapper.find('[data-test="pp-blocked"]').text()).toBe('Marketplace.blocked_title|Marketplace.blocked_body|');
        wrapper.unmount();
    });
});

describe('an app that reports an error', () => {
    it('stays open when it can go on, and is replaced by the crash screen when it cannot', async () => {
        const wrapper = await mountPage();
        await report(wrapper, { message: 'Chart failed', source: 'chart.js', fatal: false });
        expect(apiRequest).toHaveBeenCalledWith('post', '/api/v2/plugins/board/errors', { message: 'Chart failed', source: 'chart.js' });
        expect(wrapper.find('iframe').exists()).toBe(true);
        apiRequest.mockRejectedValueOnce(new Error('offline'));
        await report(wrapper, { message: 'Broken' });
        expect(wrapper.find('iframe').exists()).toBe(false);
        wrapper.unmount();
    });
});
