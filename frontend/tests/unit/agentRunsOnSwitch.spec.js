import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createStore } from 'vuex';
import { ref } from 'vue';

const { apiRequest, route, router, toast } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    route: { params: { id: 'a1' }, query: { tab: 'limits' } },
    router: { replace: vi.fn(), push: vi.fn() },
    toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() }
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/locales/main', () => ({ i18n: { global: { t: (key) => key } } }));
vi.mock('@/components/organisms/Shell/shellState', () => ({ shellState: { agentsRunning: 0 } }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));

import AgentSettings from '@/views/Ai/AgentSettings.vue';

const OWNER = 1;
const MEMBER = 3;
const mine = { _id: 'a1', name: 'Writer', ownerId: 'u1', autonomy: 1, spendCapUsd: 30, projectIds: [], skills: [] };

const ok = (data) => Promise.resolve({ data: { status: true, data } });
const serve = (agent) => apiRequest.mockImplementation((type, url) => {
    if (type !== 'get') return ok({});
    if (url === '/api/v2/agents') return ok([agent]);
    if (url === '/api/v2/agents/registry') return ok({ actions: [], never: [], autonomy: [{ level: 0 }, { level: 1 }, { level: 2 }] });
    return ok([]);
});
const puts = () => apiRequest.mock.calls.filter(([type]) => type === 'put');

const mounted = [];
const mountSettings = async (agent, roleType = OWNER) => {
    serve(agent);
    const wrapper = mount(AgentSettings, {
        global: {
            plugins: [createStore({ modules: { settings: { namespaced: true, getters: { companyUserDetail: () => ({ roleType }) } } } })],
            provide: { $userId: ref('u1'), $companyId: ref('company-1') },
            stubs: { RouterLink: RouterLinkStub, ShellIcon: true, AgentRevisionHistory: true, AgentSchedules: true, AiSidebar: true }
        }
    });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
};

beforeEach(() => {
    apiRequest.mockReset();
    Object.values(toast).forEach((fn) => fn.mockReset());
});

afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount());
});

describe('"Runs on my computer"', () => {
    it('shows the agent\'s place to its owner and saves the change as runsOn', async () => {
        const wrapper = await mountSettings(mine);
        const toggle = wrapper.find('[data-test="runs-on-switch"]');
        expect(toggle.attributes('aria-checked')).toBe('false');
        expect(toggle.attributes('aria-label')).toBe('Ai.runs_on_computer');
        await toggle.trigger('click');
        expect(wrapper.find('[data-test="runs-on-switch"]').attributes('aria-checked')).toBe('true');
        await wrapper.find('[data-test="save"]').trigger('click');
        await flushPromises();
        expect(puts()[0][2]).toEqual({ _id: 'a1', runsOn: 'computer' });
    });

    it('starts on for an agent already on the computer, and turning it off sends the server back', async () => {
        const wrapper = await mountSettings({ ...mine, runsOn: 'computer' });
        expect(wrapper.find('[data-test="runs-on-switch"]').attributes('aria-checked')).toBe('true');
        await wrapper.find('[data-test="runs-on-switch"]').trigger('click');
        await wrapper.find('[data-test="save"]').trigger('click');
        await flushPromises();
        expect(puts()[0][2]).toEqual({ _id: 'a1', runsOn: 'server' });
    });

    it('is not shown to anyone but the owner, an admin included', async () => {
        const wrapper = await mountSettings({ ...mine, ownerId: 'someone-else' });
        expect(wrapper.find('[data-test="runs-on"]').exists()).toBe(false);
        const member = await mountSettings({ ...mine, ownerId: 'someone-else' }, MEMBER);
        expect(member.find('[data-test="runs-on"]').exists()).toBe(false);
    });
});
