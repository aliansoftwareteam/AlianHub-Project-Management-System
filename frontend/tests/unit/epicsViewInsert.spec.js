import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, ref } from 'vue';

const { apiRequest, toastError } = vi.hoisted(() => ({ apiRequest: vi.fn(), toastError: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: () => true }),
    useGetterFunctions: () => ({ getUser: () => null }),
}));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ error: toastError, success: vi.fn() }) }));
vi.mock('@/components/molecules/Epics/epicsChanged', () => ({ useEpicsChanged: () => {} }));
vi.mock('@/components/organisms/QuickCreateTask/quickCreateTask', () => ({ openQuickCreate: vi.fn() }));

import EpicsView from '@/views/Projects/EpicsView/EpicsView.vue';

const FIELDS = { name: 'New', startDate: '2026-12-22', dueDate: '2027-01-04' };
const epics = (...places) => places.map((sortIndex, i) => ({ _id: 'ABC'[i], name: 'ABC'[i], status: 'open', createdAt: `2026-01-0${i + 1}`, ...(sortIndex === undefined ? {} : { sortIndex }) }));
const Timeline = defineComponent({ name: 'EpicTimeline', emits: ['create'], template: '<div />' });

let wrapper;
let refusePut = false;
const open = async (list) => {
    apiRequest.mockImplementation((method, url, body) => {
        if (method === 'get') return Promise.resolve({ data: { status: true, data: list } });
        if (method === 'put' && refusePut) return Promise.resolve({ data: { status: false, statusText: 'This epic is archived.' } });
        return Promise.resolve({ data: { status: true, data: { _id: 'new', status: 'open', ...body } } });
    });
    wrapper = mount(EpicsView, {
        props: { projectData: { _id: 'p1' } },
        global: { provide: { $userId: ref('u1') }, stubs: { EpicTimeline: Timeline, EpicDetail: true, EpicRow: true, ShellIcon: true, AhSwitch: true, ConfirmDelete: true } },
    });
    await flushPromises();
};
const insert = async (below) => {
    wrapper.findComponent(Timeline).vm.$emit('create', FIELDS, below);
    await flushPromises();
};
const writes = () => apiRequest.mock.calls.filter(([method]) => method !== 'get').map(([method, url, body]) => [method, url, body.sortIndex]);

beforeEach(() => {
    refusePut = false;
    apiRequest.mockReset();
    toastError.mockReset();
    localStorage.setItem('epics.view.u1.p1', JSON.stringify({ mode: 'timeline' }));
});
afterEach(() => {
    wrapper?.unmount();
    localStorage.clear();
});

describe('an epic made from the "+" between two rows of the timeline', () => {
    it('takes the room between two numbered epics', async () => {
        const list = epics(1000, 2000, 3000);
        await open(list);
        await insert(list[1]);
        expect(writes()).toEqual([['post', '/api/v2/epics', 1500]]);
        expect(apiRequest).toHaveBeenCalledWith('post', '/api/v2/epics', { ...FIELDS, sortIndex: 1500, projectId: 'p1', priority: 'medium', ownerUserId: 'u1' });
    });

    it('is made after the older epics above it have a number of their own', async () => {
        const list = epics(undefined, undefined, undefined);
        await open(list);
        await insert(list[2]);
        expect(writes()).toEqual([['put', '/api/v2/epics/A', 1000], ['put', '/api/v2/epics/B', 2000], ['post', '/api/v2/epics', 3000]]);
    });

    it('is not made when that order cannot be saved', async () => {
        const list = epics(undefined, undefined, undefined);
        refusePut = true;
        await open(list);
        await insert(list[1]);
        expect(writes()).toEqual([['put', '/api/v2/epics/A', 1000]]);
        expect(toastError).toHaveBeenCalledTimes(1);
    });

    it('leaves the place of one made on top to the server', async () => {
        await open(epics(undefined, undefined));
        await insert(undefined);
        expect(writes()).toEqual([['post', '/api/v2/epics', undefined]]);
    });
});
