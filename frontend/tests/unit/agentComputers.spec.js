import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { ref } from 'vue';
import en from '@/locales/en';

const { apiRequest, toast } = vi.hoisted(() => ({ apiRequest: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));

import AgentComputers from '@/views/Ai/AgentComputers.vue';

const URL = '/api/v2/agents/computers';
const desk = { _id: 'pc1', name: 'DESK-A', appVersion: '0.3.1', lastSeenAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), online: false };
const laptop = { _id: 'pc2', name: 'LAPTOP-B', appVersion: '', lastSeenAt: new Date().toISOString(), online: true };
const ok = (data) => Promise.resolve({ data: { status: true, data } });

let listed;
let wrapper;
let handlers;
const mountIt = async () => {
    handlers = {};
    const socket = ref({ on: (event, fn) => { handlers[event] = fn; }, off: vi.fn() });
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
    wrapper = mount(AgentComputers, { global: { plugins: [i18n], mocks: { $t: i18n.global.t }, provide: { $socket: socket } } });
    await flushPromises();
    return wrapper;
};
const rows = () => wrapper.findAll('[data-test="computer-row"]');
const gets = () => apiRequest.mock.calls.filter(([type, url]) => type === 'get' && url === URL).length;

beforeEach(() => {
    listed = [desk, laptop];
    apiRequest.mockReset();
    Object.values(toast).forEach((fn) => fn.mockReset());
    apiRequest.mockImplementation((type, url) => {
        if (type === 'get' && url === URL) return ok({ computers: listed });
        if (type === 'delete') { listed = listed.filter((pc) => `${URL}/${pc._id}` !== url); return ok({ computer: { _id: 'pc1' } }); }
        return ok({});
    });
});
afterEach(() => { wrapper?.unmount(); wrapper = null; vi.restoreAllMocks(); });

describe('the person\'s computers in agent settings', () => {
    it('lists each computer with its name, when it was last seen and its app version', async () => {
        await mountIt();
        expect(rows().map((r) => r.find('[data-test="computer-name"]').text())).toEqual(['DESK-A', 'LAPTOP-B']);
        expect(rows()[0].find('[data-test="computer-meta"]').text()).toBe('Last seen 3 hours ago · app 0.3.1');
        expect(rows()[1].find('[data-test="computer-meta"]').text()).toBe(en.Ai.computers_online);
    });

    it('says so when there is no computer', async () => {
        listed = [];
        await mountIt();
        expect(wrapper.find('[data-test="computers-empty"]').text()).toBe(en.Ai.computers_empty);
    });

    it('says when they could not be loaded, never that there is none, and loads them on Try again', async () => {
        apiRequest.mockImplementationOnce(() => Promise.reject(new Error('Network Error')));
        await mountIt();
        expect(wrapper.find('[data-test="computers-failed"]').text()).toContain(en.Ai.computers_load_failed);
        expect(wrapper.find('[data-test="computers-empty"]').exists()).toBe(false);
        await wrapper.find('[data-test="computers-retry"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="computers-failed"]').exists()).toBe(false);
        expect(rows()).toHaveLength(2);
    });

    it('asks first, saying what happens to its jobs, then removes it and lists the rest', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
        await mountIt();
        await rows()[0].find('[data-test="computer-remove"]').trigger('click');
        await flushPromises();
        expect(confirm.mock.calls[0][0]).toContain('stay queued for your other computers');
        expect(confirm.mock.calls[0][0]).toContain('DESK-A');
        expect(confirm.mock.calls[0][0]).toContain('"Change it" job waiting for DESK-A, which ends');
        expect(apiRequest).toHaveBeenCalledWith('delete', `${URL}/pc1`);
        expect(rows().map((r) => r.find('[data-test="computer-name"]').text())).toEqual(['LAPTOP-B']);
        expect(toast.success).toHaveBeenCalled();
    });

    it('removes nothing when the person says no', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(false);
        await mountIt();
        await rows()[0].find('[data-test="computer-remove"]').trigger('click');
        await flushPromises();
        expect(apiRequest.mock.calls.some(([type]) => type === 'delete')).toBe(false);
        expect(rows()).toHaveLength(2);
    });

    it('shows the server\'s refusal', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        await mountIt();
        apiRequest.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { status: false, statusText: 'Computer not found.' } } })));
        await rows()[0].find('[data-test="computer-remove"]').trigger('click');
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith('Computer not found.', expect.anything());
    });

    it('reads the list again when a computer is added, comes online or is removed elsewhere', async () => {
        await mountIt();
        const before = gets();
        handlers.agentsChanged({ kind: 'computer.removed', computerId: 'pc2' });
        handlers.agentsChanged({ kind: 'teams.changed' });
        await flushPromises();
        expect(gets()).toBe(before + 1);
    });
});
