import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { request, toast } = vi.hoisted(() => ({ request: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/services', () => ({ apiRequestWithoutCompnay: request }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/components/molecules/Home/SetupChecklist.vue', () => ({ default: { name: 'SetupChecklist', render: () => null } }));
vi.mock('@/views/Settings/Instance/InstanceHealthHosted.vue', () => ({ default: { name: 'InstanceHealthHosted', render: () => null } }));

import InstanceHealth from '@/views/Settings/Instance/InstanceHealth.vue';

const HEALTH = {
    status: 'ok', version: '1', nodeVersion: 'v24', uptimeSeconds: 60, maintenance: false, readiness: {}, lastBackup: null,
    db: { ok: true, latencyMs: 1 }, storage: { ok: true, type: 'server' }, mail: {}, ai: {}, disk: {}, memory: {},
    migrations: { applied: 0, pending: [] }, agenda: { driver: 'memory' }, cron: { enabled: true, jobs: {} },
};

const open = async (cache) => {
    request.mockImplementation((type, url) => Promise.resolve({ data: { status: true, data: url.endsWith('/health') ? { ...HEALTH, cache } : {} } }));
    const wrapper = mount(InstanceHealth, { global: { stubs: { 'router-link': true } } });
    await flushPromises();
    return wrapper.findAll('section').find((section) => section.text().includes('Instance.card_cache'));
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('the saved copies card of the Instance page', () => {
    it('names the server memory when Redis is not set', async () => {
        const card = await open({ configured: false });
        expect(card.text()).toContain('Instance.cache_memory');
        expect(card.text()).not.toContain('Instance.cache_used');
    });

    it('shows the memory used and how often a copy answered', async () => {
        const card = await open({ configured: true, connected: true, usedBytes: 1048576, maxBytes: 0, hitRate: 0.75, nearlyFull: false });
        expect(card.text()).toContain('1.0 MB');
        expect(card.text()).toContain('75%');
        expect(card.find('.in-banner').exists()).toBe(false);
    });

    it.each([
        ['Redis is not reachable', { configured: true, connected: false }, 'cache_unreachable_note'],
        ['its memory is almost full', { configured: true, connected: true, usedBytes: 95, maxBytes: 100, nearlyFull: true }, 'cache_nearly_full'],
    ])('warns when %s', async (_name, cache, key) => {
        expect((await open(cache)).find('.in-banner').text()).toBe(`Instance.${key}`);
    });

    it('clears only after the owner confirms', async () => {
        const card = await open({ configured: false });
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        const cleared = () => request.mock.calls.filter(([, url]) => url.includes('cache/clear')).length;
        await card.find('button').trigger('click');
        expect(cleared()).toBe(0);
        await card.find('button').trigger('click');
        await flushPromises();
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(cleared()).toBe(1);
        expect(toast.success).toHaveBeenCalled();
    });
});
