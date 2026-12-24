import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';

const { apiRequest, rights, toastError, create, updatePoints, commit } = vi.hoisted(() => ({
    apiRequest: vi.fn(), rights: { value: () => true }, toastError: vi.fn(), create: vi.fn(), updatePoints: vi.fn(), commit: vi.fn(),
}));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Assignee/Assignee.vue', () => ({ default: { template: '<div><slot name="trigger" :open="() => {}" /></div>' } }));
vi.mock('@/utils/TaskOperations', () => ({ default: { create, updatePoints } }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyPriority': [], 'settings/companyUsers': [], 'settings/getSocketInstance': null, 'projectData/sprints': {} }, state: {}, commit }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ error: toastError, success: vi.fn() }) }));
vi.mock('vue-i18n', async (original) => ({ ...(await original()), useI18n: () => ({ t: (...args) => enText(...args) }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: (key) => rights.value(key) }),
    useGetterFunctions: () => ({ getUser: () => null, getTeam: () => null }),
}));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn() }));

import { enText } from '../helpers/enText';
import BacklogView from '@/views/Projects/BacklogView/BacklogView.vue';
import { runToastAction, undoToast } from '@/composable/useUndoToast';
import { openTask } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import { firstDay } from '@/components/molecules/SprintScrum/sprintDates';
import SprintSetupModal from '@/components/molecules/SprintScrum/SprintSetupModal.vue';

const totals = (tasks, points) => ({ tasks, points, minutes: 0, done: 0, donePoints: 0, withoutPoints: 0 });
const section = (_id, name, state, extra = {}) => ({ _id, name, goal: '', state, startDate: null, endDate: null, isBacklog: false, private: false, folderId: '', totals: totals(0, 0), ...extra });
const task = { _id: 't1', TaskKey: 'P-1', TaskName: 'T1', TaskTypeKey: 1, Task_Priority: '', epicId: '', AssigneeUserId: [], points: 3, statusKey: 1, statusText: 'To Do', statusType: 'default_active', ProjectID: 'p1', sprintId: 'b1', folderId: '', planIndex: 1, archived: false };
const STATUS = { key: 1, name: 'To Do', value: 'TODO', type: 'default_active' };

let plan;
let answers;
let wrapper;
const posted = (part) => apiRequest.mock.calls.filter(([method, url]) => method === 'post' && url.includes(part)).map(([, , body]) => body);

const open = async () => {
    apiRequest.mockImplementation((method, url) => {
        const ok = (data) => Promise.resolve({ data: { status: true, data: structuredClone(data) } });
        if (url.includes('/planning/tasks')) return ok(url.includes('sprintId=b1') ? { items: [task], total: 1, hasMore: false } : { items: [], total: 0, hasMore: false });
        if (url.includes('/planning')) return ok(plan);
        if (url.endsWith('/sprints/scrum')) return answers.scrum();
        return answers.list();
    });
    wrapper = mount(BacklogView, {
        props: { projectData: { _id: 'p1', CompanyId: 'c1', status: 'active', ProjectName: 'Shop', ProjectCode: 'P', taskTypeCounts: [{ key: 1, name: 'Task', value: 'task' }], taskStatusData: [STATUS] } },
        global: { mocks: { $t: enText }, provide: { $companyId: ref('c1'), $userId: ref('u1') }, stubs: { ShellIcon: true, TaskTypeIcon: true, AvatarImage: true, ListMenu: true, SprintSetupModal: true } },
    });
    await flushPromises();
};
const field = (name) => wrapper.find(`.nsf [data-field="${name}"]`);

beforeEach(() => {
    [apiRequest, toastError, create, updatePoints, commit].forEach((fn) => fn.mockReset());
    localStorage.clear();
    rights.value = () => true;
    plan = {
        canListTasks: true, pace: 28, suggestedNext: { name: 'Sprint 9', startDate: new Date(2026, 11, 28), lengthDays: 14 },
        backlog: section('b1', 'Backlog', 'none', { isBacklog: true, totals: totals(1, 3) }), sources: [], sprints: [section('s1', 'Sprint 8', 'planned', { totals: totals(5, 34) })],
    };
    answers = {
        list: () => Promise.resolve({ data: { status: true, data: { _id: 'l9', name: 'Sprint 9' } } }),
        scrum: () => Promise.resolve({ data: { status: true, data: { _id: 'l9', name: 'Sprint 9', isScrum: true } } }),
    };
});
afterEach(() => wrapper?.unmount());

describe('"New sprint"', () => {
    it('is filled in, and makes the list and then the sprint', async () => {
        await open();
        await wrapper.find('.bv__new').trigger('click');
        expect([field('name').element.value, field('start').element.value, field('end').element.value, field('days').element.value]).toEqual(['Sprint 9', '2026-12-28', '2027-01-10', '14']);
        await field('goal').setValue('Sell more');
        await wrapper.find('.nsf').trigger('submit');
        await flushPromises();
        expect(posted('/api/v1/sprint')).toEqual([{ companyId: 'c1', projectId: 'p1', sprintName: 'Sprint 9', folder: null, type: 'addSprint' }]);
        expect(posted('/sprints/scrum')[0]).toMatchObject({ sprintId: 'l9', isScrum: true, goal: 'Sell more' });
        expect(wrapper.find('.nsf').exists()).toBe(false);
        expect(commit).toHaveBeenCalledWith('projectData/mutateSprints', expect.objectContaining({ op: 'added' }));
    });

    it('will not save without a name or with an end before its start', async () => {
        await open();
        await wrapper.find('.bv__new').trigger('click');
        await field('name').setValue('  ');
        expect(wrapper.find('.nsf__problem').text()).toBe('Give the sprint a name.');
        await field('name').setValue('X');
        await field('days').setValue('0');
        await field('end').setValue('2026-12-01');
        await wrapper.find('.nsf').trigger('submit');
        expect(posted('/api/v1/sprint')).toEqual([]);
    });

    it('says so and opens the settings when only the list was made', async () => {
        await open();
        answers.scrum = () => Promise.resolve({ data: { status: false, statusText: 'Bad dates.' } });
        await wrapper.find('.bv__new').trigger('click');
        await wrapper.find('.nsf').trigger('submit');
        await flushPromises();
        expect(toastError.mock.calls[0][0]).toBe('The list Sprint 9 was created, but it is not a sprint yet. Check its settings. Bad dates.');
        expect(wrapper.findComponent({ name: 'SprintSetupModal' }).exists() || wrapper.html().includes('sprint-setup-modal')).toBe(true);
    });

    it('starts today by the reader\'s calendar when no sprint is running or planned', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 9) });
        plan.suggestedNext = { name: 'Sprint 1', startDate: null, lengthDays: 14, startWeekday: null };
        await open();
        await wrapper.find('.bv__new').trigger('click');
        expect([field('start').element.value, field('end').element.value]).toEqual(['2026-12-23', '2027-01-05']);
        expect(firstDay(new Date(2026, 11, 12, 13, 30)).toDateString()).toBe('Sun Dec 13 2026');
        expect([firstDay(null, 1), firstDay(null, 3), firstDay(new Date(2026, 11, 30), 0)].map((day) => day.toDateString())).toEqual(['Mon Dec 28 2026', 'Wed Dec 23 2026', 'Sun Jan 03 2027']);
        vi.useRealTimers();
    });

    it('is closed when another project is opened', async () => {
        await open();
        await wrapper.find('.bv__new').trigger('click');
        await wrapper.setProps({ projectData: { ...wrapper.props('projectData'), _id: 'p2' } });
        await flushPromises();
        expect(wrapper.find('.nsf').exists()).toBe(false);
    });

    it('shows a name with markup in it as text', async () => {
        await open();
        answers.list = () => Promise.resolve({ data: { status: true, data: { _id: 'l9', name: '<img src=x onerror=alert(1)>' } } });
        answers.scrum = () => Promise.resolve({ data: { status: false, statusText: '"<b>S</b>" is still running' } });
        await wrapper.find('.bv__new').trigger('click');
        await wrapper.find('.nsf').trigger('submit');
        await flushPromises();
        expect(toastError.mock.calls[0][0]).not.toContain('<');
        expect(toastError.mock.calls[0][0]).toContain('&lt;b&gt;S&lt;/b&gt;');
    });

    it('keeps the form with the reason when the list is refused, and is not offered to a viewer', async () => {
        await open();
        answers.list = () => Promise.resolve({ data: { status: false, isUpgrade: true } });
        await wrapper.find('.bv__new').trigger('click');
        await wrapper.find('.nsf').trigger('submit');
        await flushPromises();
        expect(wrapper.find('.nsf__problem').text()).not.toBe('');
        wrapper.unmount();
        rights.value = () => false;
        await open();
        expect([wrapper.find('.bv__new').exists(), wrapper.find('.pa').exists()]).toEqual([false, false]);
    });
});

describe('filling a section', () => {
    it('shows the usual pace beside a sprint\'s points only when it is known', async () => {
        await open();
        expect(wrapper.find('[data-section="s1"] .ptot').text()).toContain('usually finishes 28');
        expect(wrapper.find('.bv__pane--backlog .ptot').text()).not.toContain('usually');
        wrapper.unmount();
        plan.pace = null;
        await open();
        expect(wrapper.find('.ptot__pace').exists()).toBe(false);
    });

    it('adds a task where its field stands, and keeps the text when that fails', async () => {
        await open();
        create.mockResolvedValueOnce({ status: true, id: 't9' }).mockRejectedValueOnce({ status: false, error: 'No room.' });
        const add = wrapper.find('[data-section="s1"] .pa');
        await add.find('input').setValue('  New one ');
        await add.trigger('submit');
        await flushPromises();
        expect(create.mock.calls[0][0].data).toMatchObject({ TaskName: 'New one', sprintId: 's1', sprintArray: { id: 's1', name: 'Sprint 8' }, statusKey: 1, isParentTask: true });
        expect(add.find('input').element.value).toBe('');
        await add.find('input').setValue('Another');
        await add.trigger('submit');
        await flushPromises();
        expect(add.find('input').element.value).toBe('Another');
        expect(toastError).toHaveBeenCalledWith('No room.', expect.anything());
    });

    it('leaves the focus where the reader went while a task was being made', async () => {
        await open();
        document.body.appendChild(wrapper.element);
        let finish;
        create.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
        await wrapper.find('.bv__pane--backlog .pa__name').setValue('Slow');
        await wrapper.find('.bv__pane--backlog .pa').trigger('submit');
        wrapper.find('.bv__search').element.focus();
        finish({ status: true, id: 't1' });
        await flushPromises();
        expect(document.activeElement).toBe(wrapper.find('.bv__search').element);
    });

    it('says where a new task is when the section does not show it, and only then', async () => {
        await open();
        create.mockResolvedValue({ status: true, id: 't9' });
        const add = wrapper.find('.bv__pane--backlog .pa');
        await add.find('input').setValue('Far down');
        await add.trigger('submit');
        await flushPromises();
        expect(undoToast.current.message).toBe('Far down was added, but is not among the tasks shown.');
        await runToastAction();
        expect(openTask).toHaveBeenCalledWith(expect.objectContaining({ taskId: 't9', sprintId: 'b1', projectId: 'p1' }));
        create.mockResolvedValue({ status: true, id: 't1' });
        await add.find('input').setValue('Near');
        await add.trigger('submit');
        await flushPromises();
        expect(undoToast.current).toBeNull();
    });

    it.each([[1, true], [2, true], [true, true], [false, false], [null, false]])('lets the points be changed where the List does, for the right %j', async (right, edits) => {
        rights.value = (key) => (key === 'task.task_estimated_hours' ? right : true);
        await open();
        expect(wrapper.find('.pr__points--edit').exists()).toBe(edits);
    });

    it('changes the points and the total at once, and puts both back when refused', async () => {
        await open();
        let refuse;
        updatePoints.mockImplementation(() => new Promise((_, reject) => { refuse = reject; }));
        wrapper.findComponent({ name: 'StoryPoints' }).vm.$emit('select', 8);
        await flushPromises();
        const head = wrapper.find('.bv__pane--backlog .ptot');
        expect(head.attributes('data-points')).toBe('8');
        refuse({ status: false, error: 'No.' });
        await flushPromises();
        expect(head.attributes('data-points')).toBe('3');
    });
});

describe('the sprint settings, whose dates the form shares', () => {
    const setup = (sprint) => {
        wrapper = mount(SprintSetupModal, { props: { sprint: { _id: 's1', name: 'S', isScrum: true, ...sprint } }, global: { mocks: { $t: enText }, stubs: { teleport: true } } });
        return wrapper.findAll('input[type="date"]').map((input) => input.element.value).concat(wrapper.find('select').element.value);
    };

    it('opens on the preset that fits, or on its own dates', () => {
        expect(setup({ startDate: new Date(2026, 11, 1), endDate: new Date(2026, 11, 14, 23, 59, 59) })).toEqual(['2026-12-01', '2026-12-14', '14']);
        wrapper.unmount();
        expect(setup({ startDate: new Date(2026, 11, 1), endDate: new Date(2026, 11, 5, 23, 59, 59) })).toEqual(['2026-12-01', '2026-12-05', '0']);
    });
});
