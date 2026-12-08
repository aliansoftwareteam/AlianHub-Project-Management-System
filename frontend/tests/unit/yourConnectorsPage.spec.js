import { afterEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';

const { apiRequest, route, router } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    route: { query: {}, params: { cid: 'c1' } },
    router: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Ai/AiSidebar.vue', () => ({ default: { name: 'AiSidebar', render: () => null } }));

import YourConnectorsPage from '@/views/Integrations/YourConnectorsPage.vue';
import { keepSeen } from '@/views/Integrations/connectorApi';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);

const LIST = {
    providers: [{ provider: 'slack', products: ['messages'], signIn: ['oauth'] }],
    connections: [{ provider: 'slack', connectionId: 'conn-slack', connected: true, status: 'connected', account: { label: 'Acme' } }],
};

const mounted = [];
const open = () => {
    const wrapper = mount(YourConnectorsPage, {
        global: { mocks: { $t: i18n.global.t }, provide: { $userId: 'u1' }, stubs: { RouterLink: { template: '<a><slot /></a>' }, AddCustomConnector: true } },
    });
    mounted.push(wrapper);
    return wrapper;
};

afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    apiRequest.mockReset();
});

describe('the Your connectors page', () => {
    it('shows the list the Connectors tab just read at once, and asks the server for nothing', async () => {
        keepSeen('list', 'c1:u1', LIST);
        keepSeen('servers', 'c1:u1', { servers: [], mayAdd: false });
        apiRequest.mockImplementation(() => new Promise(() => {}));
        const wrapper = open();
        await flushPromises();
        expect(wrapper.find('[data-test="yc-loading"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="cx-mine-slack"]').exists()).toBe(true);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('shows an older kept list at once and reads a fresh one behind it', async () => {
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
});
