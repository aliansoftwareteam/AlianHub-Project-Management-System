import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';

const { apiRequest, rights, socket, toastError } = vi.hoisted(() => {
    const heard = [];
    const connects = [];
    return {
        apiRequest: vi.fn(),
        rights: { value: () => true },
        toastError: vi.fn(),
        socket: {
            id: 'me', heard, sent: [],
            emit(event, payload, answer) { this.sent.push([event, payload]); if (answer) answer([]); },
            onAny: (fn) => heard.push(fn),
            offAny: (fn) => heard.splice(heard.indexOf(fn), 1),
            on: (event, fn) => event === 'connect' && connects.push(fn),
            off: (event, fn) => event === 'connect' && connects.splice(connects.indexOf(fn), 1),
            connects,
            tell: (event, payload) => heard.forEach((fn) => fn(event, payload)),
        },
    };
});
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Assignee/Assignee.vue', () => ({ default: { template: '<div><slot name="trigger" :open="() => {}" /></div>' } }));
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('@/components/molecules/ListMenu/ListMenu.vue', () => ({ default: { template: '<i></i>' } }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyPriority': [], 'settings/companyUsers': [], 'settings/getSocketInstance': socket }, state: {}, commit: vi.fn() }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ error: toastError }) }));
vi.mock('vue-i18n', async (original) => ({ ...(await original()), useI18n: () => ({ t: (...args) => enText(...args) }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: (key) => rights.value(key) }),
    useGetterFunctions: () => ({ getUser: () => null, getTeam: () => null }),
}));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn() }));

import { enText } from '../helpers/enText';
import BacklogView from '@/views/Projects/BacklogView/BacklogView.vue';
import { dismissUndoToast, runUndo, undoToast } from '@/composable/useUndoToast';
import { anchorAt, placeAmong, placesBack, shiftTotals } from '@/views/Projects/BacklogView/planMath';

const section = (_id, name, state, extra = {}) => ({ _id, name, goal: '', state, startDate: null, endDate: null, isBacklog: false, private: false, folderId: '', ...extra });
const task = (n, sprintId, extra = {}) => ({ _id: `t${n}`, TaskKey: `P-${n}`, TaskName: `T${n}`, TaskTypeKey: 1, Task_Priority: '', epicId: '', AssigneeUserId: [], points: n, statusKey: 1, statusText: 'To Do', statusType: 'default_active', ProjectID: 'p1', sprintId, folderId: '', planIndex: n * 100, archived: false, totalEstimatedTime: 0, ...extra });

let world;
let wrapper;
let refuse;
const totalsOf = (rows) => ({ tasks: rows.length, points: rows.reduce((sum, row) => sum + (row.points || 0), 0), minutes: 0, done: 0, donePoints: 0, withoutPoints: rows.filter((row) => row.points === null).length });
const withTotals = (part) => ({ ...part, totals: totalsOf(world.tasks[part._id]) });
const posted = (part) => apiRequest.mock.calls.filter(([method, url]) => method === 'post' && url.includes(part)).map(([, , body]) => body);

/* A small stand-in for the server: it moves and orders what it is told to. */
const answer = (method, url, body) => {
    const ok = (data) => Promise.resolve({ data: { status: true, data: structuredClone(data) } });
    const no = (statusText) => Promise.reject({ response: { data: { status: false, statusText } } });
    if (url.includes('/tasks/bulk')) {
        if (refuse.move) return no(refuse.move);
        const all = Object.values(world.tasks).flat().filter((row) => body.taskIds.includes(row._id));
        Object.keys(world.tasks).forEach((id) => { world.tasks[id] = world.tasks[id].filter((row) => !all.includes(row)); });
        world.tasks[body.sprintObj.id].push(...all.map((row) => ({ ...row, sprintId: body.sprintObj.id, planIndex: null })));
        return ok({ updated: body.taskIds, skipped: [], errors: [], totals: { updated: body.taskIds.length, skipped: 0, errors: 0 } });
    }
    if (url.includes('/planning/rank')) {
        if (refuse.rank) return no(refuse.rank);
        const rows = world.tasks[body.sprintId];
        if (body.places) {
            body.places.forEach(({ _id, planIndex }) => { rows.find((row) => row._id === _id).planIndex = planIndex; });
            rows.sort((a, b) => (a.planIndex ?? Infinity) - (b.planIndex ?? Infinity));
            return ok([]);
        }
        if (!body.taskIds.every((id) => rows.some((row) => row._id === id))) return no('That task is no longer in this list.');
        world.tasks[body.sprintId] = placeAmong(rows, body.taskIds.map((id) => rows.find((row) => row._id === id)), body).map((row, i) => ({ ...row, planIndex: i + 1 }));
        return ok([]);
    }
    if (url.includes('/planning/tasks')) {
        const id = new URL(url, 'http://x').searchParams.get('sprintId');
        const wanted = new URL(url, 'http://x').searchParams.get('search') || '';
        const items = world.tasks[id].filter((row) => row.TaskName.includes(wanted));
        return ok({ items, total: items.length, hasMore: false });
    }
    return ok({ canListTasks: true, backlog: withTotals(world.backlog), sources: (world.sources || []).map(withTotals), sprints: world.sprints.map(withTotals) });
};

const open = async () => {
    apiRequest.mockImplementation(answer);
    wrapper = mount(BacklogView, {
        attachTo: document.body,
        props: { projectData: { _id: 'p1', status: 'active', ProjectName: 'Shop', ProjectCode: 'P', taskTypeCounts: [], taskStatusData: [] } },
        global: { mocks: { $t: enText }, provide: { $companyId: ref('c1'), $userId: ref('u1') }, stubs: { ShellIcon: true, TaskTypeIcon: true, AvatarImage: true } },
    });
    await flushPromises();
};
const rows = (id) => wrapper.findAll(`${id === 'b1' ? '.bv__pane--backlog' : `[data-section="${id}"]`} .pr__title`).map((row) => row.text());
const points = (id) => wrapper.find(`${id === 'b1' ? '.bv__pane--backlog' : `[data-section="${id}"]`} .ptot`).attributes('data-points');
const listOf = (id) => wrapper.findAllComponents({ name: 'draggable' })[['b1', 's1', 's2'].indexOf(id)];
const dropIn = (id, taskId, newIndex, kind = 'added') => listOf(id).vm.$emit('change', { [kind]: { element: { _id: taskId }, newIndex } });
const tick = (taskId) => wrapper.find(`[data-task="${taskId}"] input`).trigger('click');
const pick = async (taskId, place) => {
    await wrapper.find(`[data-task="${taskId}"] .pk__move`).trigger('click');
    document.querySelector(`.task-menu [data-item="${place}"]`).click();
};

beforeEach(() => {
    apiRequest.mockReset();
    toastError.mockReset();
    socket.heard.length = 0;
    socket.sent.length = 0;
    localStorage.clear();
    dismissUndoToast();
    rights.value = () => true;
    refuse = {};
    world = {
        backlog: section('b1', 'Backlog', 'none', { isBacklog: true }),
        sprints: [section('s1', 'Sprint 8', 'active'), section('s2', 'Sprint 9', 'planned')],
        tasks: { b1: [1, 2, 3, 4].map((n) => task(n, 'b1')), s1: [task(5, 's1'), task(6, 's1')], s2: [] },
    };
});
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); });

describe('the sums of a drop', () => {
    it('counts a task in and out the way the server does', () => {
        const sprint = { state: 'planned', totals: { tasks: 1, points: 5, minutes: 0, done: 0, donePoints: 0, withoutPoints: 0 } };
        const some = [task(3, 'b1', { totalEstimatedTime: 60 }), task(4, 'b1', { points: null }), task(8, 'b1', { statusType: 'close' })];
        expect(shiftTotals(sprint, some, 1)).toEqual({ tasks: 4, points: 16, minutes: 60, done: 1, donePoints: 8, withoutPoints: 1 });
        expect(shiftTotals({ state: 'none', totals: shiftTotals(sprint, [], 1) }, [some[2]], 1)).toMatchObject({ tasks: 1, points: 5, done: 1 });
    });

    it('names a neighbour that stays, or the end', () => {
        const items = [1, 2, 3, 4].map((n) => task(n, 'b1'));
        expect(anchorAt(items, ['t2', 't3'], 1)).toEqual({ beforeId: 't4' });
        expect(anchorAt(items, ['t1'], 4)).toEqual({});
        expect(anchorAt(items, ['t1'], 4, { hasMore: true })).toEqual({ afterId: 't4' });
    });

    it('puts moved rows back in their runs, the last run first, and leaves a row that had no place', () => {
        const items = [1, 2, 3, 4, 5].map((n) => task(n, 'b1', n === 5 ? { planIndex: null } : {}));
        expect(placesBack(items, ['t1', 't2', 't4', 't5'])).toEqual([{ taskIds: ['t4'], beforeId: 't5' }, { taskIds: ['t1', 't2'], beforeId: 't3' }]);
        expect(placesBack(items.slice(0, 4), ['t4'], { hasMore: true })).toEqual([{ taskIds: ['t4'], afterId: 't3' }]);
    });
});

describe('planning by dragging', () => {
    it('puts a dropped task in its place at once, with both totals, before the server answers', async () => {
        await open();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        dropIn('s1', 't2', 1);
        await flushPromises();
        expect(rows('b1')).toEqual(['T1', 'T3', 'T4']);
        expect(rows('s1')).toEqual(['T5', 'T2', 'T6']);
        expect([points('b1'), points('s1')]).toEqual(['8', '13']);
    });

    it('moves, then orders, and says a task joined a running sprint after it started', async () => {
        await open();
        dropIn('s1', 't2', 1);
        await flushPromises();
        expect(posted('/tasks/bulk')).toEqual([expect.objectContaining({ action: 'bulkMove', taskIds: ['t2'], sprintObj: { id: 's1', name: 'Sprint 8' }, projectData: { id: 'p1', ProjectName: 'Shop', ProjectCode: 'P' } })]);
        expect(posted('/planning/rank')).toEqual([{ sprintId: 's1', taskIds: ['t2'], beforeId: 't6' }]);
        expect(undoToast.current.message).toBe('Moved 1 task to Sprint 8. Added after start.');
        expect(wrapper.find('[aria-live]').text()).toBe('Moved 1 task to Sprint 8. Added after start.');
    });

    it('takes every ticked task along, in the order on the screen', async () => {
        await open();
        await tick('t3');
        await tick('t1');
        dropIn('s2', 't3', 0);
        await flushPromises();
        expect(posted('/tasks/bulk')[0].taskIds).toEqual(['t1', 't3']);
        expect(rows('s2')).toEqual(['T1', 'T3']);
        expect(wrapper.find('.bv__picked').exists()).toBe(false);
        expect(undoToast.current.message).toBe('Moved 2 tasks to Sprint 9.');
    });

    it('orders inside a section without a move', async () => {
        await open();
        dropIn('b1', 't4', 0, 'moved');
        await flushPromises();
        expect(posted('/tasks/bulk')).toEqual([]);
        expect(posted('/planning/rank')).toEqual([{ sprintId: 'b1', taskIds: ['t4'], beforeId: 't1' }]);
        expect(rows('b1')).toEqual(['T4', 'T1', 'T2', 'T3']);
    });

    it('puts everything back and gives the reason when the server refuses', async () => {
        await open();
        refuse.move = 'That sprint is already completed. Pick one that is still open.';
        dropIn('s1', 't2', 1);
        await flushPromises();
        expect(rows('b1')).toEqual(['T1', 'T2', 'T3', 'T4']);
        expect([points('b1'), points('s1')]).toEqual(['10', '11']);
        expect(toastError).toHaveBeenCalledWith(refuse.move, expect.anything());
        expect(posted('/planning/rank')).toEqual([]);
        expect(undoToast.current).toBeNull();
    });

    it('undoes a move, back to the same places', async () => {
        await open();
        await tick('t1');
        await tick('t3');
        dropIn('s1', 't1', 0);
        await flushPromises();
        await runUndo();
        await flushPromises();
        expect(world.tasks.b1.map((row) => row._id)).toEqual(['t1', 't2', 't3', 't4']);
        expect(world.tasks.s1.map((row) => row._id)).toEqual(['t5', 't6']);
    });

    it('cannot be dragged by someone who may not move tasks, nor ordered while filtered', async () => {
        await open();
        await wrapper.find('.bv__search').setValue('T');
        await new Promise((resolve) => setTimeout(resolve, 350));
        await flushPromises();
        expect(listOf('b1').vm.$attrs.sort).toBe(false);
        expect(wrapper.find('.bv__order-off').text()).toContain('Clear the search');
        wrapper.unmount();
        rights.value = (key) => key !== 'task.task_move' && key !== 'task.task_status';
        await open();
        expect(listOf('b1').vm.$attrs.disabled).toBe(true);
        expect(wrapper.find('.pk__move').exists()).toBe(false);
    });
});

describe('changes that meet', () => {
    const search = async (text) => {
        await wrapper.find('.bv__search').setValue(text);
        await new Promise((resolve) => setTimeout(resolve, 350));
        await flushPromises();
    };

    it('sends a second change of the same task only after the first has landed', async () => {
        await open();
        let land;
        const first = new Promise((resolve) => { land = resolve; });
        apiRequest.mockImplementation((method, url, body) => (url.includes('/tasks/bulk') ? first.then(() => answer(method, url, body)) : answer(method, url, body)));
        dropIn('s1', 't2', 2);
        dropIn('s1', 't2', 0, 'moved');
        await flushPromises();
        expect(posted('/planning/rank')).toEqual([]);
        land();
        await flushPromises();
        expect(world.tasks.s1.map((row) => row._id)).toEqual(['t2', 't5', 't6']);
        expect(toastError).not.toHaveBeenCalled();
    });

    it('takes the older Undo away as soon as the next move is made', async () => {
        await open();
        dropIn('s1', 't2', 0);
        await flushPromises();
        expect(undoToast.current).not.toBeNull();
        apiRequest.mockImplementation(() => new Promise(() => {}));
        dropIn('s1', 't3', 0);
        await flushPromises();
        expect(undoToast.current).toBeNull();
    });

    it('undoes a move of a found task back to its own place, not the end', async () => {
        await open();
        await search('T2');
        await pick('t2', 's2');
        await flushPromises();
        await runUndo();
        await flushPromises();
        expect(world.tasks.b1.map((row) => row._id)).toEqual(['t1', 't2', 't3', 't4']);
    });

    it('undoes a move out of a list that is no longer on the screen', async () => {
        world.sources = [section('l1', 'Ideas', 'none')];
        world.tasks.l1 = [task(7, 'l1')];
        await open();
        await wrapper.find('.bv__source').setValue('l1');
        await flushPromises();
        await pick('t7', 's2');
        await flushPromises();
        await wrapper.find('.bv__source').setValue('b1');
        await flushPromises();
        await runUndo();
        await flushPromises();
        expect([world.tasks.l1, world.tasks.s2].map((list) => list.map((row) => row._id))).toEqual([['t7'], []]);
    });

    it('redraws nothing while a row is in the hand, and catches up after the drop', async () => {
        await open();
        vi.useFakeTimers();
        listOf('b1').vm.$emit('start', {});
        world.tasks.b1.push(task(9, 'b1'));
        socket.tell('taskInsert', { fullDocument: { _id: 't9', sprintId: 'b1' } });
        await vi.advanceTimersByTimeAsync(3000);
        expect(rows('b1')).not.toContain('T9');
        listOf('b1').vm.$emit('end');
        await vi.advanceTimersByTimeAsync(1000);
        await flushPromises();
        expect(rows('b1')).toContain('T9');
    });

    it('reads a section again when the read of it was overtaken by a move', async () => {
        await open();
        vi.useFakeTimers();
        let land;
        const slow = new Promise((resolve) => { land = resolve; });
        apiRequest.mockImplementation((method, url, body) => (method === 'get' && !url.includes('/planning/tasks') ? slow.then(() => answer(method, url, body)) : answer(method, url, body)));
        world.tasks.s2.push(task(9, 's2'));
        socket.tell('taskInsert', { fullDocument: { _id: 't9', sprintId: 's2' } });
        await vi.advanceTimersByTimeAsync(900);
        dropIn('s1', 't2', 1);
        land();
        await vi.advanceTimersByTimeAsync(3000);
        await flushPromises();
        expect(rows('s2')).toEqual(['T9']);
    });
});

describe('"Move to…"', () => {
    it('moves a task to a sprint, and to the top, by the keyboard alone', async () => {
        await open();
        await pick('t2', 's2');
        await flushPromises();
        expect(rows('s2')).toEqual(['T2']);
        expect(document.activeElement.closest('[data-task]').dataset.task).toBe('t2');
        await pick('t4', 'top');
        await flushPromises();
        expect(rows('b1')).toEqual(['T4', 'T1', 'T3']);
    });

    it('moves the ticked tasks from the bar', async () => {
        await open();
        await tick('t1');
        await tick('t2');
        expect(wrapper.find('.bv__picked').text()).toContain('2 selected');
        await wrapper.find('.bv__picked [aria-haspopup]').trigger('click');
        document.querySelector('.task-menu [data-item="s2"]').click();
        await flushPromises();
        expect(rows('s2')).toEqual(['T1', 'T2']);
    });
});

describe('ticks a search has hidden', () => {
    const search = async (text) => {
        await wrapper.find('.bv__search').setValue(text);
        await new Promise((resolve) => setTimeout(resolve, 350));
        await flushPromises();
    };

    it('are counted, moved with the rest, and brought back by Undo', async () => {
        await open();
        await tick('t1');
        await tick('t2');
        await search('T2');
        expect(rows('b1')).toEqual(['T2']);
        expect(wrapper.find('.bv__picked').text()).toContain('2 selected');
        await wrapper.find('.bv__picked [aria-haspopup]').trigger('click');
        document.querySelector('.task-menu [data-item="s2"]').click();
        await flushPromises();
        expect(posted('/tasks/bulk')[0].taskIds.sort()).toEqual(['t1', 't2']);
        expect(world.tasks.s2.map((row) => row._id).sort()).toEqual(['t1', 't2']);
        expect([points('b1'), points('s2')]).toEqual(['7', '3']);
        await runUndo();
        await flushPromises();
        expect(world.tasks.s2).toEqual([]);
        expect(world.tasks.b1.map((row) => row._id).sort()).toEqual(['t1', 't2', 't3', 't4']);
    });
});

describe('what other people change', () => {
    it('joins the room of every section and leaves them again', async () => {
        await open();
        expect(socket.sent.filter(([event]) => event === 'joinProjectSprintForTask').map(([, payload]) => payload.sprintId)).toEqual(['b1', 's1', 's2']);
        wrapper.unmount();
        expect(socket.sent.filter(([event]) => event === 'leaveProjectSprintForTask').map(([, room]) => room)).toEqual(['b1', 's1', 's2'].map((id) => `project_sprint_p1_${id}**me`));
        expect(socket.heard).toEqual([]);
        wrapper = null;
    });

    it('joins the rooms again and reads everything after a dropped connection', async () => {
        vi.useFakeTimers();
        await open();
        world.tasks.s1.push(task(9, 's1'));
        socket.sent.length = 0;
        socket.connects.forEach((fn) => fn());
        expect(socket.sent.filter(([event]) => event === 'joinProjectSprintForTask').map(([, room]) => room.sprintId)).toEqual(['b1', 's1', 's2']);
        await vi.advanceTimersByTimeAsync(1000);
        await flushPromises();
        expect(rows('s1')).toContain('T9');
        wrapper.unmount();
        expect(socket.connects).toEqual([]);
    });

    it('reads the touched sections again once, however many events come', async () => {
        await open();
        vi.useFakeTimers();
        world.tasks.s1.push(task(9, 's1'));
        apiRequest.mockClear();
        for (let i = 0; i < 20; i += 1) socket.tell('taskUpdate', { fullDocument: { _id: 't9', sprintId: 's1' } });
        await vi.advanceTimersByTimeAsync(1000);
        await flushPromises();
        expect(rows('s1')).toEqual(['T5', 'T6', 'T9']);
        expect(apiRequest.mock.calls.filter(([, url]) => url.includes('/planning/tasks')).map(([, url]) => new URL(url, 'http://x').searchParams.get('sprintId'))).toEqual(['s1']);
        expect(points('s1')).toBe('20');
    });
});
