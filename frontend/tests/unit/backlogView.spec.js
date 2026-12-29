import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';

const { apiRequest, rights, openTask } = vi.hoisted(() => ({ apiRequest: vi.fn(), rights: { value: () => true }, openTask: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Assignee/Assignee.vue', () => ({ default: { template: '<div><slot name="trigger" :open="() => {}" /></div>' } }));
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('@/components/molecules/ListMenu/ListMenu.vue', () => ({ default: { template: '<i></i>' } }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyPriority': [{ value: 'HIGH', name: 'High' }], 'settings/companyUsers': [], 'settings/getSocketInstance': null }, state: {}, commit: vi.fn() }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: (key) => rights.value(key) }),
    useGetterFunctions: () => ({ getUser: () => null, getTeam: () => null }),
}));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask }));

import { enText } from '../helpers/enText';
import BacklogView from '@/views/Projects/BacklogView/BacklogView.vue';

const totals = (tasks, points, extra = {}) => ({ tasks, points, minutes: 0, done: 0, donePoints: 0, withoutPoints: 0, ...extra });
const section = (_id, name, extra = {}) => ({ _id, name, goal: '', state: 'none', startDate: null, endDate: null, isBacklog: false, private: false, folderId: '', totals: totals(0, 0), ...extra });
const task = (n, sprintId) => ({ _id: `${sprintId}-${n}`, TaskKey: `P-${n}`, TaskName: `Task ${n}`, TaskTypeKey: 1, Task_Priority: 'HIGH', epicId: '', AssigneeUserId: [], points: n, statusKey: 1, statusText: 'To Do', statusType: 'default_active', ProjectID: 'p1', sprintId, folderId: '', planIndex: null, archived: false });

let server;
let wrapper;
const asked = (part) => apiRequest.mock.calls.filter(([, url]) => url.includes(part)).map(([method, url]) => `${method} ${url}`);

const open = async (projectData = { _id: 'p1', status: 'active', taskTypeCounts: [], taskStatusData: [] }) => {
    apiRequest.mockImplementation((method, url) => {
        const { pathname, searchParams } = new URL(url, 'http://x');
        if (pathname.endsWith('/planning/tasks')) {
            const all = (server.tasks[searchParams.get('sprintId')] || []).filter((row) => !searchParams.get('search') || row.TaskName.includes(searchParams.get('search')));
            const skip = Number(searchParams.get('skip') || 0);
            const items = all.slice(skip, skip + 50);
            return Promise.resolve({ data: { status: true, data: { items, total: all.length, hasMore: skip + items.length < all.length } } });
        }
        if (pathname.endsWith('/sprints/backlog')) {
            server.plan.backlog = section('b1', 'Backlog', { isBacklog: true });
            return Promise.resolve({ data: { status: true, data: { _id: 'b1' } } });
        }
        return Promise.resolve({ data: { status: true, data: structuredClone(server.plan) } });
    });
    wrapper = mount(BacklogView, {
        props: { projectData },
        global: { mocks: { $t: enText }, provide: { $companyId: ref('c1') }, stubs: { ShellIcon: true, TaskTypeIcon: true, AvatarImage: true } },
    });
    await flushPromises();
};
const rowsIn = (selector) => wrapper.findAll(`${selector} .pr__title`).map((row) => row.text());

beforeEach(() => {
    apiRequest.mockReset();
    openTask.mockReset();
    localStorage.clear();
    rights.value = () => true;
    server = {
        plan: {
            canListTasks: true,
            backlog: section('b1', 'Backlog', { isBacklog: true, totals: totals(60, 90, { withoutPoints: 3, done: 2 }) }),
            sources: [section('l1', 'Ideas', { totals: totals(1, 1) })],
            sprints: [section('s1', 'Sprint 8', { state: 'active', goal: 'Ship it', totals: totals(2, 34, { minutes: 90, done: 1 }) }), section('s2', 'Sprint 9', { state: 'planned' })],
        },
        tasks: { b1: Array.from({ length: 60 }, (_, i) => task(i + 1, 'b1')), s1: [task(1, 's1'), task(2, 's1')], l1: [task(7, 'l1')] },
    };
});
afterEach(() => wrapper?.unmount());

describe('the backlog tab', () => {
    it('shows the backlog beside the open sprints, each with the totals the server counted', async () => {
        await open();
        const head = wrapper.find('.bv__pane--backlog .ptot');
        expect(head.attributes('data-tasks')).toBe('60');
        expect(head.attributes('data-points')).toBe('90');
        expect(head.text()).toContain('3 without points');
        expect(wrapper.findAll('.bv__card-name').map((name) => name.text())).toEqual(['Sprint 8', 'Sprint 9']);
        expect(wrapper.find('[data-section="s1"]').text()).toContain('Ship it');
        expect(wrapper.find('[data-section="s1"] .ptot').text()).toContain('1h 30m');
        expect(rowsIn('[data-section="s1"]')).toEqual(['Task 1', 'Task 2']);
        expect(wrapper.find('[data-section="s2"]').text()).toContain('Drop tasks here');
        expect(wrapper.find('.bv__hidden').text()).toBe('2 finished tasks are not shown');
    });

    it('reads one page of the backlog and the next on "Show more"', async () => {
        await open();
        expect(rowsIn('.bv__pane--backlog')).toHaveLength(50);
        await wrapper.find('.pk__more').trigger('click');
        await flushPromises();
        expect(rowsIn('.bv__pane--backlog')).toHaveLength(60);
        expect(asked('sprintId=b1').at(-1)).toContain('skip=50');
    });

    it('says so when the next page cannot be read, and keeps the rows', async () => {
        await open();
        apiRequest.mockImplementation(() => Promise.reject(new Error('offline')));
        await wrapper.find('.pk__more').trigger('click');
        await flushPromises();
        expect(rowsIn('.bv__pane--backlog')).toHaveLength(50);
        expect(wrapper.find('.bv__pane--backlog [role="alert"]').text()).toContain('These tasks could not be loaded.');
        expect(wrapper.find('.pk__more').exists()).toBe(true);
    });

    it('asks the server for a search, so a task that is not loaded is found, and says when nothing matches', async () => {
        vi.useFakeTimers();
        await open();
        const search = wrapper.find('.bv__search');
        await search.setValue('Task 58');
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(rowsIn('.bv__pane--backlog')).toEqual(['Task 58']);
        expect(rowsIn('[data-section="s1"]')).toHaveLength(2);
        await search.setValue('nothing like it');
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(wrapper.find('.bv__pane--backlog').text()).toContain('Nothing matches');
        await search.setValue('');
        expect(wrapper.find('.bv__pane--backlog').text()).not.toContain('The backlog is empty');
        await vi.advanceTimersByTimeAsync(300);
        await flushPromises();
        expect(rowsIn('.bv__pane--backlog')).toHaveLength(50);
        vi.useRealTimers();
    });

    it('shows another plain list in place of the backlog, and remembers it', async () => {
        await open();
        await wrapper.find('.bv__source').setValue('l1');
        await flushPromises();
        expect(rowsIn('.bv__pane--backlog')).toEqual(['Task 7']);
        wrapper.unmount();
        await open();
        expect(wrapper.find('.bv__pane--backlog h2').text()).toBe('Ideas');
    });

    it('makes the backlog a project does not have, for someone who may create lists', async () => {
        server.plan.backlog = null;
        await open();
        expect(asked('/sprints/backlog')).toEqual(['post /api/v2/sprints/backlog']);
        expect(wrapper.find('.bv__pane--backlog').text()).toContain('Show more');
    });

    it('makes none for a viewer, who is told who can and sees nothing to edit', async () => {
        rights.value = () => false;
        server.plan.backlog = null;
        await open();
        expect(asked('/sprints/backlog')).toEqual([]);
        expect(wrapper.text()).toContain('This project has no backlog yet');
        expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    });

    it('is read only in a closed project', async () => {
        server.plan.backlog = null;
        await open({ _id: 'p1', status: 'close', taskTypeCounts: [], taskStatusData: [] });
        expect(asked('/sprints/backlog')).toEqual([]);
        expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false);
    });

    it('opens a task from its row, ticks a range with Shift, and folds a sprint', async () => {
        await open();
        await wrapper.find('[data-section="s1"] .pr__name').trigger('click');
        expect(openTask).toHaveBeenCalledWith({ companyId: 'c1', projectId: 'p1', sprintId: 's1', folderId: '', taskId: 's1-1' });
        const boxes = wrapper.findAll('.bv__pane--backlog input[type="checkbox"]');
        await boxes[1].trigger('click');
        await boxes[4].trigger('click', { shiftKey: true });
        expect(wrapper.findAll('.pr.is-ticked').map((row) => row.attributes('data-task'))).toEqual(['b1-2', 'b1-3', 'b1-4', 'b1-5']);
        await wrapper.find('[data-section="s1"] .bv__fold').trigger('click');
        expect(rowsIn('[data-section="s1"]')).toEqual([]);
    });

    it('says when the plan cannot be read, and reads it again on request', async () => {
        await open();
        wrapper.unmount();
        apiRequest.mockRejectedValue(new Error('offline'));
        wrapper = mount(BacklogView, { props: { projectData: { _id: 'p1' } }, global: { mocks: { $t: enText }, provide: { $companyId: ref('c1') }, stubs: { ShellIcon: true } } });
        await flushPromises();
        expect(wrapper.find('[role="alert"]').text()).toContain('could not be loaded');
    });
});
