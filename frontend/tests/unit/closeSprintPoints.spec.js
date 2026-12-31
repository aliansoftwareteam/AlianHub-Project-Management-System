import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-i18n', async (original) => ({ ...(await original()), useI18n: () => ({ t: (...args) => enText(...args) }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ success: vi.fn() }) }));

import { enText } from '../helpers/enText';
import CloseSprintStep from '@/components/organisms/SprinstList/CloseSprintStep.vue';

const lead = async (preview) => {
    apiRequest.mockResolvedValue({ data: { status: true, data: preview } });
    const wrapper = mount(CloseSprintStep, { props: { sprint: { id: 's9', name: 'Sprint 9' } }, global: { mocks: { $t: enText }, stubs: { teleport: true } } });
    await flushPromises();
    return wrapper.find('.css__lead').text();
};

describe('the points in the close dialog', () => {
    it('are out of all the sprint holds, work added after the start included', async () => {
        const text = await lead({ commitment: { points: 11 }, done: { points: 10 }, notDone: { points: 6, list: [{ _id: 't1' }, { _id: 't2' }] } });
        expect(text).toContain('10 of 16 points done');
    });

    it('never show more done than there is', async () => {
        expect(await lead({ commitment: { points: 11 }, done: { points: 16 }, notDone: { points: 0, list: [] } })).toContain('16 of 16 points done');
    });
});
