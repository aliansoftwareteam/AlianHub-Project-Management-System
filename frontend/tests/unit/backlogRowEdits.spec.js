import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';

const { apiRequest, rights, toastError, create, updateStatus, updateAssignee, run, socket } = vi.hoisted(() => ({
    apiRequest: vi.fn(), rights: { value: () => true }, toastError: vi.fn(), create: vi.fn(), updateStatus: vi.fn(), updateAssignee: vi.fn(), run: vi.fn(),
    socket: { id: 'me', emit(event, payload, answer) { if (answer) answer([]); }, on: () => {}, off: () => {}, onAny: () => {}, offAny: () => {} },
}));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/utils/TaskOperations', () => ({ default: { create, updateStatus, updateAssignee } }));
vi.mock('@/components/molecules/Assignee/Assignee.vue', () => ({
    default: { name: 'Assignee', props: ['users', 'options', 'multiSelect'], emits: ['selected', 'removed'], template: '<div><slot name="trigger" :open="() => {}" /></div>' },
}));
vi.mock('@/components/molecules/ListMenu/ListMenu.vue', () => ({ default: { name: 'ListMenu', props: ['sprint'], methods: { run(id) { return run(id, this.sprint.id); } }, template: '<i></i>' } }));
vi.mock('@/components/molecules/Epics/EpicsSidePanel.vue', () => ({
    __esModule: true,
    default: defineComponent({ name: 'EpicsSidePanel', props: ['chosen', 'phone', 'tickedIds'], emits: ['choose', 'close', 'assigned'], setup: () => () => h('aside', { class: 'esp' }) }),
}));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyPriority': [], 'settings/companyUsers': [{ userId: 'u1' }, { userId: 'u2' }], 'settings/getSocketInstance': socket, 'projectData/sprints': {} }, state: {}, commit: vi.fn() }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ error: toastError, success: vi.fn() }) }));
vi.mock('vue-i18n', async (original) => ({ ...(await original()), useI18n: () => ({ t: (...args) => enText(...args) }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: (key) => rights.value(key) }),
    useGetterFunctions: () => ({ getUser: (id) => ({ id, Employee_Name: { u1: 'Asha', u2: 'Ben' }[id] || '' }), getTeam: () => null }),
}));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn() }));

import { enText } from '../helpers/enText';
import BacklogView from '@/views/Projects/BacklogView/BacklogView.vue';
import { dismissUndoToast, runUndo, undoToast } from '@/composable/useUndoToast';

const totals = (tasks, points) => ({ tasks, points, minutes: 0, done: 0, donePoints: 0, withoutPoints: 0 });
const section = (_id, name, state, count) => ({ _id, name, goal: '', state, startDate: null, endDate: null, isBacklog: _id === 'b1', private: false, folderId: '', totals: totals(count, count) });
const task = (n, sprintId) => ({ _id: `t${n}`, TaskKey: `P-${n}`, TaskName: `T${n}`, TaskTypeKey: 1, Task_Priority: '', epicId: '', AssigneeUserId: ['u1'], points: 1, statusKey: 1, statusText: 'To Do', statusType: 'default_active', ProjectID: 'p1', sprintId, folderId: '', planIndex: n, archived: false, relations: [] });
const TODO = { key: 1, name: 'To Do', value: 'TODO', type: 'default_active' };
const DONE = { key: 2, name: 'Done', value: 'DONE', type: 'close' };
const TYPES = [{ key: 1, name: 'Task', value: 'task' }, { key: 2, name: 'Bug', value: 'bug' }];

let world;
let wrapper;
const open = async (project = {}, provide = {}) => {
    apiRequest.mockImplementation((method, url) => {
        const ok = (data) => Promise.resolve({ data: { status: true, data: structuredClone(data) } });
        const { pathname, searchParams } = new URL(url, 'http://x');
        if (!pathname.endsWith('/planning/tasks')) return ok({ canListTasks: true, backlog: section('b1', 'Backlog', 'none', 2), sources: [], sprints: [section('s1', 'Sprint 1', world.state, 1), section('s2', 'Sprint 2', 'planned', 0)] });
        const items = (world.tasks[searchParams.get('sprintId')] || []).filter((row) => !searchParams.get('epic') || row.epicId === searchParams.get('epic'));
        return ok({ items, total: items.length, hasMore: false });
    });
    wrapper = mount(BacklogView, {
        attachTo: document.body,
        props: { projectData: { _id: 'p1', CompanyId: 'c1', status: 'active', ProjectName: 'Shop', ProjectCode: 'P', taskTypeCounts: TYPES, taskStatusData: [TODO, DONE], sprintsObj: { b1: {}, s1: {} }, ...project } },
        global: { mocks: { $t: enText }, provide: { $companyId: ref('c1'), $userId: ref('u1'), ...provide }, stubs: { ShellIcon: true, TaskTypeIcon: true, AvatarImage: true } },
    });
    await flushPromises();
};
const row = (id) => wrapper.find(`[data-task="${id}"]`);
const pickFrom = async (trigger, item) => {
    await trigger.trigger('click');
    await flushPromises();
    document.querySelector(`.task-menu [data-item="${item}"]`).click();
    await flushPromises();
};
const tasksIn = (id) => wrapper.find(id === 'b1' ? '.bv__pane--backlog .ptot' : `[data-section="${id}"] .ptot`).attributes('data-tasks');

beforeEach(() => {
    [apiRequest, toastError, create, updateStatus, updateAssignee, run].forEach((fn) => fn.mockReset());
    updateStatus.mockResolvedValue({ status: true });
    updateAssignee.mockResolvedValue({ status: true });
    localStorage.clear();
    dismissUndoToast();
    rights.value = () => true;
    world = { state: 'planned', tasks: { b1: [task(1, 'b1'), task(2, 'b1')], s1: [task(3, 's1')] } };
});
afterEach(() => wrapper?.unmount());

describe('the status in a row', () => {
    it('is changed there, and a finished task leaves the backlog until Undo', async () => {
        await open();
        await pickFrom(row('t1').find('.pr__tags .pr__edit'), '2');
        expect(updateStatus.mock.calls[0][0]).toMatchObject({ newStatus: { statusKey: 2, statusType: 'close', status: { text: 'Done' } }, prevStatus: { statusName: 'To Do', taskId: 't1' }, task: { _id: 't1', isParentTask: true } });
        expect(row('t1').exists()).toBe(false);
        expect(tasksIn('b1')).toBe('1');
        expect(document.activeElement.closest('[data-task]').getAttribute('data-task')).toBe('t2');
        expect(undoToast.current.message).toBe('P-1 is now Done.');
        await runUndo();
        await flushPromises();
        expect(updateStatus.mock.calls[1][0].newStatus.statusKey).toBe(1);
        expect(undoToast.current).toBe(null);
    });

    it('keeps a finished task in its sprint', async () => {
        await open();
        await pickFrom(row('t3').find('.pr__tags .pr__edit'), '2');
        expect(row('t3').find('.pr__status').text()).toBe('Done');
        expect(tasksIn('s1')).toBe('1');
    });

    it('goes back when the server refuses, with its reason', async () => {
        updateStatus.mockRejectedValue({ error: { response: { data: { statusText: 'Not allowed.' } } } });
        await open();
        await pickFrom(row('t3').find('.pr__tags .pr__edit'), '2');
        expect(row('t3').find('.pr__status').text()).toBe('To Do');
        expect(toastError.mock.calls[0][0]).toBe('Not allowed.');
        expect(undoToast.current).toBe(null);
    });
});

describe('the assignee in a row', () => {
    const picker = (id) => row(id).findComponent({ name: 'Assignee' });

    it('is replaced, or added to where a task may have several', async () => {
        await open();
        expect(picker('t1').props()).toMatchObject({ options: ['u1', 'u2'], multiSelect: false });
        picker('t1').vm.$emit('selected', { id: 'u2' });
        await flushPromises();
        expect(updateAssignee.mock.calls[0][0]).toMatchObject({ type: 'replace', firebaseObj: { AssigneeUserId: 'u2' }, employeeName: 'Ben' });
        expect(picker('t1').props('users')).toEqual(['u2']);
        await runUndo();
        expect(updateAssignee.mock.calls[1][0]).toMatchObject({ type: 'replace', firebaseObj: { AssigneeUserId: 'u1' } });
        wrapper.unmount();

        await open({ apps: ['MultipleAssignees'] });
        picker('t1').vm.$emit('selected', { id: 'u2' });
        await flushPromises();
        expect(updateAssignee.mock.calls[2][0].type).toBe('assigneeAdd');
        expect(picker('t1').props('users')).toEqual(['u1', 'u2']);
    });

    it('can be taken off, and comes back when that fails', async () => {
        await open();
        picker('t3').vm.$emit('removed', { id: 'u1' });
        await flushPromises();
        expect(updateAssignee.mock.calls[0][0].type).toBe('assigneRemove');
        expect(row('t3').find('.pr__people button').attributes('aria-label')).toBe('Assignee of T3: Unassigned');
        updateAssignee.mockRejectedValue({ error: {} });
        picker('t1').vm.$emit('removed', { id: 'u1' });
        await flushPromises();
        expect(picker('t1').props('users')).toEqual(['u1']);
        expect(toastError).toHaveBeenCalledTimes(1);
    });
});

it('offers neither to someone who may only read', async () => {
    rights.value = (key) => (key === 'task.task_list' ? true : false);
    await open();
    expect(wrapper.find('.pr__edit').exists()).toBe(false);
    expect(wrapper.find('.bv__run').exists()).toBe(false);
    expect(row('t1').find('.pr__status').text()).toBe('To Do');
});

describe('the type of a new task', () => {
    it('is the first of the project until another is picked, which stays for the next task', async () => {
        create.mockResolvedValue({ status: true, id: 't9' });
        await open();
        const form = wrapper.find('.bv__pane--backlog .pa');
        const add = async (name) => {
            await form.find('.pa__name').setValue(name);
            await form.trigger('submit');
            await flushPromises();
        };
        await add('One');
        await pickFrom(form.find('.pa__type'), '2');
        expect(document.activeElement).toBe(form.find('.pa__name').element);
        await add('Two');
        await add('Three');
        expect(create.mock.calls.map(([{ data }]) => [data.TaskName, data.TaskType, data.TaskTypeKey])).toEqual([['One', 'task', 1], ['Two', 'bug', 2], ['Three', 'bug', 2]]);
    });

    it('is not asked in a project with one type', async () => {
        await open({ taskTypeCounts: TYPES.slice(0, 1) });
        expect(wrapper.find('.pa__type').exists()).toBe(false);
    });
});

describe('the button of a sprint', () => {
    const button = (id) => wrapper.find(`[data-section="${id}"] .bv__run`);

    it('starts a planned sprint once, however often it is pressed', async () => {
        let answer;
        run.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        await open();
        expect(button('s1').text()).toBe('Start sprint');
        await button('s1').trigger('click');
        await button('s1').trigger('click');
        expect(run.mock.calls).toEqual([['start-sprint', 's1']]);
        world.state = 'active';
        answer(true);
        await flushPromises();
        expect(button('s1').text()).toBe('Complete sprint');
        await button('s1').trigger('click');
        expect(run.mock.calls.at(-1)).toEqual(['complete-sprint', 's1']);
    });

    it('can be pressed again after the server refused', async () => {
        run.mockResolvedValue(false);
        await open();
        await button('s2').trigger('click');
        await flushPromises();
        expect(button('s2').attributes('disabled')).toBeUndefined();
        expect(button('s2').text()).toBe('Start sprint');
    });
});

describe('the epics beside the backlog', () => {
    const panel = () => wrapper.findComponent({ name: 'EpicsSidePanel' });

    it('open and close with the project\'s own switch', async () => {
        const isOpen = ref(false);
        const toggle = vi.fn(() => { isOpen.value = !isOpen.value; });
        await open({}, { epicsPanel: { open: isOpen, toggle } });
        expect(panel().exists()).toBe(false);
        await wrapper.find('.bv__epics-toggle').trigger('click');
        await flushPromises();
        expect(panel().exists()).toBe(true);
        panel().vm.$emit('close');
        await flushPromises();
        expect(panel().exists()).toBe(false);
        expect(toggle).toHaveBeenCalledTimes(2);
        expect(document.activeElement).toBe(wrapper.find('.bv__epics-toggle').element);
    });

    it('filter the backlog and the sprints by the epic chosen', async () => {
        world.tasks.b1[1].epicId = 'e1';
        await open();
        await wrapper.find('.bv__epics-toggle').trigger('click');
        await flushPromises();
        panel().vm.$emit('choose', 'e1');
        await flushPromises();
        expect(wrapper.findAll('.pr__title').map((name) => name.text())).toEqual(['T2']);
        expect(wrapper.find('[data-section="s1"]').text()).toContain('Nothing matches');
        panel().vm.$emit('choose', '');
        await flushPromises();
        expect(wrapper.findAll('.pr__title')).toHaveLength(3);
    });

    it('take the ticked tasks along, and clear the ticks once they are in the epic', async () => {
        await open();
        await wrapper.find('.bv__epics-toggle').trigger('click');
        await flushPromises();
        await row('t1').find('.pr__tick').trigger('click');
        await row('t3').find('.pr__tick').trigger('click');
        expect(panel().props('tickedIds')).toEqual(['t1', 't3']);
        panel().vm.$emit('assigned', { ids: ['t1', 't3'], epicId: 'e1' });
        await flushPromises();
        expect(panel().props('tickedIds')).toEqual([]);
    });
});
