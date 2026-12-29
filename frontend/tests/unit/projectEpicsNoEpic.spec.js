import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Epics/epicsChanged', () => ({ useEpicsChanged: () => {} }));

import { provideProjectEpics, useProjectEpics } from '@/components/molecules/Epics/projectEpics';

describe('the project epics read', () => {
    it('brings the count of tasks in no epic on the live read, with no request of its own', async () => {
        apiRequest.mockImplementation((method, url) => Promise.resolve({
            data: { status: true, data: [{ _id: url.includes('archived=1') ? 'old' : 'e1' }], ...(url.includes('noEpic=1') ? { noEpic: { taskCount: 4 } } : {}) },
        }));
        let shared;
        const Consumer = defineComponent({ setup() { shared = useProjectEpics(); return () => null; } });
        const wrapper = mount(defineComponent({
            setup() {
                provideProjectEpics(() => 'p1');
                return () => h(Consumer);
            },
        }));
        await flushPromises();

        expect(apiRequest.mock.calls.map(([, url]) => url)).toEqual(['/api/v2/epics?projectId=p1&noEpic=1', '/api/v2/epics?projectId=p1&archived=1']);
        expect(shared.live.value.map((epic) => epic._id)).toEqual(['e1']);
        expect(shared.archived.value.map((epic) => epic._id)).toEqual(['old']);
        expect(shared.noEpicCount.value).toBe(4);
        wrapper.unmount();
    });
});
