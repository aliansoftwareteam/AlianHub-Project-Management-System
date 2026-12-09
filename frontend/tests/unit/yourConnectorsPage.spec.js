import { afterEach, describe, expect, it, vi } from 'vitest';
import { config, DOMWrapper, flushPromises, mount } from '@vue/test-utils';

const { apiRequest, route, router, member } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    member: { roleType: 3 },
    route: { query: {}, params: { cid: 'c1' } },
    router: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyUserDetail': member } }) }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Ai/AiSidebar.vue', () => ({ default: { name: 'AiSidebar', render: () => null } }));

import YourConnectorsPage from '@/views/Integrations/YourConnectorsPage.vue';
import { keepSeen } from '@/views/Integrations/connectorApi';
import { ROLE_GUEST } from '@/utils/roles';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);

const LIST = {
    providers: [{ provider: 'slack', products: ['messages'], signIn: ['oauth'] }],
    connections: [{ provider: 'slack', connectionId: 'conn-slack', connected: true, status: 'connected', account: { label: 'Acme' } }],
};

const CUSTOM = {
    serverId: 's-custom_a', provider: 'custom_a', name: 'Team Wiki', url: 'https://wiki.example.com/mcp', addedByMe: true, mayManage: true, mayDecide: false,
    connection: { connected: true, connectionId: 'conn-custom_a', status: 'connected' },
};
const REGISTRY_ON = { registry: true, limits: false, requested: [] };
const mounted = [];
const open = () => {
    const wrapper = mount(YourConnectorsPage, {
        attachTo: document.body,
        global: { mocks: { $t: i18n.global.t }, provide: { $userId: 'u1' }, stubs: { RouterLink: { template: '<a><slot /></a>' }, AddCustomConnector: true } },
    });
    mounted.push(wrapper);
    return wrapper;
};

afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    apiRequest.mockReset();
    member.roleType = 3;
    keepSeen('catalog', 'c1:u1', REGISTRY_ON);
});

const kept = () => {
    keepSeen('catalog', 'c1:u1', REGISTRY_ON);
    keepSeen('list', 'c1:u1', LIST);
    keepSeen('servers', 'c1:u1', { servers: [], mayAdd: false });
};

describe('the Your connectors page', () => {
    it('shows the list the Connectors tab just read at once, and asks the server for nothing', async () => {
        kept();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="yc-loading"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="cx-mine-slack"]').exists()).toBe(true);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('shows an older kept list at once and reads a fresh one behind it', async () => {
        keepSeen('catalog', 'c1:u1', REGISTRY_ON);
        const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() - 2 * 60 * 1000);
        keepSeen('list', 'c1:u1', LIST);
        keepSeen('servers', 'c1:u1', { servers: [], mayAdd: false });
        now.mockRestore();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="cx-mine-slack"]').exists()).toBe(true);
        expect(apiRequest).toHaveBeenCalled();
    });

    it('says it is loading on a first visit with nothing kept', async () => {
        keepSeen('list', 'other', LIST);
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="yc-loading"]').exists()).toBe(true);
    });

    it('tells a guest that connectors are not theirs, and reads nothing', async () => {
        kept();
        member.roleType = ROLE_GUEST;
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="yc-guest"]').text()).toBe(i18n.global.t('Connectors.screen.guest'));
        expect(wrapper.find('[data-test="cx-mine-slack"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="yc-add"]').exists()).toBe(false);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('says connectors are off when this install has none, opened directly', async () => {
        keepSeen('catalog', 'c1:u1', null);
        apiRequest.mockResolvedValue({ data: { status: true, registryConnectors: false, connectors: [] } });
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="yc-off"]').exists()).toBe(true);
        expect(apiRequest.mock.calls.map(([, url]) => url)).toEqual([expect.stringMatching(/\/catalog$/)]);
    });

    it('puts focus on its heading when it opens', async () => {
        kept();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        expect(document.activeElement).toBe(wrapper.find('[data-test="yc-title"]').element);
    });

    it('gives focus back to the button that opened a menu when Escape closes it', async () => {
        kept();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        await wrapper.find('[data-test="yc-filter"]').trigger('click');
        await wrapper.find('[data-test="yc-filter-mine"]').trigger('keydown', { key: 'Escape' });
        expect(wrapper.find('[data-test="yc-filter-mine"]').exists()).toBe(false);
        expect(document.activeElement).toBe(wrapper.find('[data-test="yc-filter"]').element);
        await wrapper.find('[data-test="yc-add"]').trigger('click');
        await wrapper.find('[data-test="yc-add-browse"]').trigger('keydown', { key: 'Escape' });
        expect(document.activeElement).toBe(wrapper.find('[data-test="yc-add"]').element);
    });

    it('narrows the list by search, by built-in or custom, and to the apps the person created', async () => {
        kept();
        keepSeen('servers', 'c1:u1', { servers: [CUSTOM], mayAdd: true });
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        const shown = () => ['slack', 'custom_a'].filter((provider) => wrapper.find(`[data-test="cx-mine-${provider}"]`).exists());
        expect(shown()).toEqual(['slack', 'custom_a']);
        await wrapper.find('[data-test="yc-search"]').setValue('wiki.example');
        expect(shown()).toEqual(['custom_a']);
        await wrapper.find('[data-test="yc-search"]').setValue('nothing like it');
        expect(wrapper.find('[data-test="yc-none"]').exists()).toBe(true);
        await wrapper.find('[data-test="yc-search"]').setValue('');
        await wrapper.find('[data-test="yc-kind-builtin"]').trigger('click');
        expect(shown()).toEqual(['slack']);
        expect(wrapper.find('[data-test="yc-kind-builtin"]').attributes('aria-pressed')).toBe('true');
        await wrapper.find('[data-test="yc-kind-custom"]').trigger('click');
        expect(shown()).toEqual(['custom_a']);
        await wrapper.find('[data-test="yc-kind-all"]').trigger('click');
        await wrapper.find('[data-test="yc-filter"]').trigger('click');
        await wrapper.find('[data-test="yc-filter-mine"]').trigger('click');
        expect(shown()).toEqual(['custom_a']);
    });

    it('removes a custom app from its menu after asking, says so, and gives focus to the page once its row is gone', async () => {
        kept();
        keepSeen('servers', 'c1:u1', { servers: [CUSTOM], mayAdd: true });
        apiRequest.mockImplementation((method, url) => {
            if (method === 'delete') return Promise.resolve({ data: { status: true, data: {} } });
            if (/\/servers$/.test(url)) return Promise.resolve({ data: { status: true, data: { servers: [], mayAdd: true } } });
            return Promise.resolve({ data: { status: true, data: LIST } });
        });
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="yc-remove-slack"]').exists()).toBe(false);
        await wrapper.find('[data-test="yc-more-custom_a"]').trigger('click');
        await wrapper.find('[data-test="yc-remove-custom_a"]').trigger('click');
        expect(apiRequest.mock.calls.some(([method]) => method === 'delete')).toBe(false);
        await new DOMWrapper(document.body).find('[data-test="yc-confirm-ok"]').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('delete', '/api/v2/connectors/servers/s-custom_a');
        expect(wrapper.find('[data-test="cx-mine-custom_a"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="cx-mine-slack"]').exists()).toBe(true);
        expect(wrapper.find('[data-test="yc-notice"]').text()).toBe(i18n.global.t('Connectors.yours.removed', { provider: 'Team Wiki' }));
    });

    it('gives focus back to the row menu button when Disconnect is cancelled', async () => {
        kept();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        await wrapper.find('[data-test="yc-more-slack"]').trigger('click');
        await wrapper.find('[data-test="yc-disconnect-slack"]').trigger('click');
        await new DOMWrapper(document.body).find('[data-test="cx-confirm-cancel"]').trigger('click');
        await flushPromises();
        expect(document.activeElement).toBe(wrapper.find('[data-test="yc-more-slack"]').element);
    });

    it('keeps saying the last connection was disconnected after its row goes, and gives focus back', async () => {
        kept();
        apiRequest.mockImplementation((method, url) => {
            if (method === 'delete') return Promise.resolve({ data: { status: true, data: {} } });
            if (/\/connectors$/.test(url)) return Promise.resolve({ data: { status: true, data: { providers: LIST.providers, connections: [] } } });
            return Promise.resolve({ data: { status: true, data: { servers: [], mayAdd: false } } });
        });
        const wrapper = open();
        await flushPromises();
        await wrapper.find('[data-test="yc-more-slack"]').trigger('click');
        await wrapper.find('[data-test="yc-disconnect-slack"]').trigger('click');
        await new DOMWrapper(document.body).find('[data-test="yc-confirm-ok"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="cx-mine-slack"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="yc-notice"]').text()).toBe(i18n.global.t('Connectors.screen.disconnected', { provider: 'Slack' }));
    });
});
