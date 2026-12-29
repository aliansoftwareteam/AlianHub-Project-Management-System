/* The Board split into rows. The real Board, store and loader run here; only the HTTP layer is a stand-in, which answers
   the task queries over `server.tasks` as the server would. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { defineComponent, h, provide, ref } from 'vue';
import en from '@/locales/en';

const { server, refusals, said } = vi.hoisted(() => ({ server: { tasks: [], calls: [] }, refusals: new Set(), said: [] }));

vi.mock('vue-toast-notification', () => {
    const say = (message) => said.push(message);
    return { useToast: () => ({ success: say, error: say, info: say, warning: say, clear: () => {} }) };
});

vi.mock('@/services', () => {
    const holds = (have, want) => {
        const has = (value) => (Array.isArray(value) ? Array.isArray(have) && !have.length : value === null ? have === undefined || have === null : Array.isArray(have) ? have.includes(value) : have === value);
        if (want && typeof want === 'object' && !Array.isArray(want)) {
            if ('objId' in want) return holds(have, want.objId);
            if ('$eq' in want) return have === want.$eq;
            if ('$in' in want) return want.$in.some(has);
            if ('$nin' in want) return !want.$nin.some(has);
        }
        return have === want;
    };
    const matches = (task, condition = {}) => Object.entries(condition).every(([field, want]) => {
        if (field === '$and') return want.every((part) => matches(task, part));
        if (field === '$or') return want.some((part) => matches(task, part));
        if (field === '$nor') return !want.some((part) => matches(task, part));
        if (field === 'objId') return Object.entries(want).every(([key, value]) => holds(task[key], value));
        return holds(task[field], want);
    });
    const answer = (stages) => {
        const rows = server.tasks.filter((task) => matches(task, stages.find((stage) => stage.$match)?.$match || {}));
        const grouped = (held, group) => {
            const found = new Map();
            held.forEach((task) => {
                const id = Object.fromEntries(Object.entries(group._id).map(([name, path]) => [name, task[path.slice(1)]]).filter(([, value]) => value !== undefined));
                const key = JSON.stringify(id);
                found.set(key, { _id: id, count: (found.get(key)?.count || 0) + 1 });
            });
            return [...found.values()];
        };
        const facet = stages.find((stage) => stage.$facet)?.$facet;
        if (facet?.result) {
            const from = facet.result.find((stage) => '$skip' in stage).$skip;
            const size = facet.result.find((stage) => '$limit' in stage).$limit;
            const sorted = [...rows].sort((a, b) => a.groupByStatusIndex - b.groupByStatusIndex);
            return [{ result: sorted.slice(from, from + size).map((task) => ({ ...task })), count: rows.length ? [{ count: rows.length }] : [] }];
        }
        if (facet) return [Object.fromEntries(Object.entries(facet).map(([name, pipeline]) => {
            const held = rows.filter((task) => matches(task, pipeline[0].$match));
            const group = pipeline.find((stage) => stage.$group)?.$group;
            if (group?._id) return [name, grouped(held, group)];
            const count = held.length;
            return [name, count ? [{ count }] : []];
        }))];
        return rows.map((task) => ({ ...task }));
    };
    return {
        apiRequest: vi.fn((method, url, body) => {
            if (String(url).endsWith('/tasks/everything')) return Promise.resolve({ data: { status: true, data: { rows: [], projects: {}, nextCursor: null } } });
            if (refusals.has(body?.action)) return Promise.resolve({ status: 200, data: { status: false, statusText: 'Refused' } });
            if (!body?.findQuery) return Promise.resolve({ status: 200, data: { status: true, data: [] } });
            server.calls.push(body.findQuery);
            return Promise.resolve({ status: 200, data: answer(body.findQuery) });
        })
    };
});
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { tab: 'ProjectKanban' }, params: {} }), useRouter: () => ({ resolve: () => ({ href: '/task' }), hasRoute: () => false, push: vi.fn() }) }));
vi.mock('@/views/Projects/Kanban/useProjectAgents', () => ({ useProjectAgents: () => ({ start: () => {}, stop: () => {}, runFor: () => null, proposalFor: () => null, summary: { value: null } }) }));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn(), useTaskSequenceSource: () => {} }));
vi.mock('@/composable/firstRunProgress', () => ({ markFirstRunStep: vi.fn(), FIRST_RUN_STEPS: { BOARD_VIEW: 'board' } }));

import Store from '@/store/index';
import { apiRequest } from '@/services';
import BoardView from '@/views/Projects/Kanban/BoardView.vue';
import ListLanes from '@/views/Projects/ListView/ListLanes.vue';
import TableLanes from '@/views/Projects/TableView/TableLanes.vue';
import BoardRowsMenu from '@/views/Projects/components/BoardRowsMenu.vue';
import { laneStorageKey, provideBoardLanes } from '@/views/Projects/composables/boardLaneState';
import { useUpdateTasks } from '@/views/Projects/helper';

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
config.global.plugins = [i18n];

const PID = 'p1';
const SPRINT = 's1';
const TODO = { key: 1, name: 'To Do', type: 'default_active', value: 'todo', textColor: 'red', bgColor: 'red' };
const DONE = { key: 2, name: 'Done', type: 'close', value: 'done', textColor: 'red', bgColor: 'red' };
const PROJECT = {
    _id: PID, CompanyId: 'c1', ProjectName: 'Kickoff', ProjectCode: 'KO', isGlobalPermission: true, isPrivateSpace: false, lastTaskId: 3,
    AssigneeUserId: ['u1', 'u2', 'u3'], taskStatusData: [TODO, DONE], apps: [], sprintsObj: { [SPRINT]: { id: SPRINT, name: 'Backlog' } }
};
const task = (n, statusKey, over = {}) => ({
    _id: `t${n}`, TaskName: `Task ${n}`, TaskKey: `KO-${n}`, ProjectID: PID, sprintId: SPRINT, isParentTask: true, statusKey, groupByStatusIndex: n,
    createdAt: new Date(Date.UTC(2026, 8, 1, 0, 0, n)).toISOString(), AssigneeUserId: [], Task_Priority: 'HIGH', deletedStatusKey: 0, subTasks: 0, ...over
});

function seedStore() {
    Object.assign(Store.state.settings, {
        companies: [{ _id: 'c1', planFeature: { boardView: true } }], selectedCompanyId: 'c1', rules: { task: {} }, teams: [],
        companyPriority: [{ name: 'High', value: 'HIGH', statusImage: '' }, { name: 'Low', value: 'LOW', statusImage: '' }],
        companyUserDetail: { userId: 'u1', roleType: 1 }, companyUsers: ['u1', 'u2', 'u3'].map((userId) => ({ _id: `cu-${userId}`, userId, isDelete: false, status: 2 })),
        socketInstance: { id: 'sock', emit: vi.fn(), on: vi.fn(), off: vi.fn() }
    });
    Store.state.users.users = [{ _id: 'u1', Employee_Name: 'Zoya' }, { _id: 'u2', Employee_Name: 'Ravi' }, { _id: 'u3', Employee_Name: 'Neha' }];
    Object.assign(Store.state.projectData, { tasks: {}, tableTasks: {}, tableGroupCounts: {}, allProjects: [], otherProjectChanges: 0, searchedTasks: [], getPaginatedTaskPayload: [], getTableTaskPayload: [] });
    Store.state.taskSelection.selectedTaskIds = [];
}

let observers = [];
class FakeIntersectionObserver {
    constructor(callback) { this.callback = callback; this.targets = new Set(); observers.push(this); }
    observe(el) { this.targets.add(el); }
    unobserve(el) { this.targets.delete(el); }
    disconnect() { this.targets.clear(); }
}
const showEveryCell = () => observers.forEach((observer) => {
    if (observer.targets.size) observer.callback([...observer.targets].map((target) => ({ isIntersecting: true, target })));
});
const settle = async (ms = 600) => {
    await flushPromises();
    vi.advanceTimersByTime(ms);
    await flushPromises();
};

const CardStub = defineComponent({ props: { data: Object }, setup: (props) => () => h('div', { class: 'card' }, props.data.TaskName) });
const DraggableStub = defineComponent({
    name: 'DraggableStub', props: ['list', 'disabled', 'group'],
    setup: (props, { slots }) => () => h('div', (props.list || []).map((element) => slots.item({ element })))
});
const BoardStub = defineComponent({ name: 'KanbanBoard', setup: () => () => h('div', { class: 'plain-board' }) });

let wrapper;
const laneBy = ref('none');
const grouped = ref(0);

async function open(sprint = {}) {
    const Page = defineComponent({
        setup() {
            provideBoardLanes({ laneBy, groupBy: () => grouped.value, userId: () => 'u1', projectId: () => PID });
            provide('$userId', ref('u1'));
            return () => [h(BoardRowsMenu), h(BoardView, { grouped: grouped.value, sprints: [{ id: SPRINT, name: 'Backlog', projectId: PID, tasks: 3, deletedStatusKey: 0, ...sprint }] })];
        }
    });
    wrapper = mount(Page, {
        attachTo: document.body,
        global: {
            plugins: [Store],
            mocks: { $t: (...args) => i18n.global.t(...args) },
            provide: {
                selectedProject: ref(PROJECT), $clientWidth: ref(1280), $companyId: ref('c1'), $dateFormat: ref('DD/MM/YYYY'), showArchived: ref(false), searchedTask: ref(false),
                taskCollapsed: ref(true), clearTaskFilters: () => {}, $defaultUserAvatar: ref(''), $defaultGhostCustomUserImg: ref(''), $defaultTaskStatusImg: ref('')
            },
            stubs: {
                Draggable: DraggableStub, draggable: DraggableStub, KanbanBoard: BoardStub, BoardViewDisplayCardComponent: CardStub, BoardViewTaskCreate: true, OtherProjectRows: true,
                ListSortControl: true, UpgradePlan: true, Skelaton: true, ListBulkBar: true, CreateTask: true, EmptyState: true, ViewColumnChooser: true, ViewDensityControl: true, AvatarImage: true
            }
        }
    });
    await settle();
}
const rows = () => wrapper.findAll('.kanban-lane').map((lane) => [lane.find('.kanban-lane__name').text(), lane.findAll('.kanban-lane__cell').map((cell) => cell.findAll('.card').map((card) => card.text()))]);
const counts = () => Object.fromEntries(wrapper.findAll('.kanban-lane').map((lane) => [lane.find('.kanban-lane__name').text(), Number(lane.find('.kanban-lane__count').text())]));
const lane = (name) => wrapper.findAll('.kanban-lane').find((el) => el.find('.kanban-lane__name').text() === name);
const countQueries = () => server.calls.filter((stages) => Object.values(stages.find((stage) => stage.$facet)?.$facet || {}).some((pipeline) => pipeline.some((stage) => stage.$group?._id)));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    observers = [];
    document.body.innerHTML = '<div id="my-dropdown"></div>';
    window.IntersectionObserver = FakeIntersectionObserver;
    localStorage.clear();
    server.calls = [];
    server.tasks = [task(1, 1, { AssigneeUserId: ['u2'] }), task(2, 2, { AssigneeUserId: ['u2', 'u3'], Task_Priority: 'LOW' }), task(3, 1)];
    laneBy.value = 'none';
    grouped.value = 0;
    seedStore();
});
afterEach(() => {
    wrapper?.unmount();
    vi.useRealTimers();
});

describe('the Board in rows', () => {
    it('stays the plain Board, and asks for no row counts, while rows are None', async () => {
        await open();
        expect(wrapper.find('.plain-board').exists()).toBe(true);
        expect(countQueries()).toHaveLength(0);
    });

    it('by assignee draws you first, a shared card in each of its people\'s rows, and Unassigned last', async () => {
        laneBy.value = 'assignee';
        await open();
        expect(rows()).toEqual([['Zoya', [[], []]], ['Neha', [[], ['Task 2']]], ['Ravi', [['Task 1'], ['Task 2']]], ['Unassigned', [['Task 3'], []]]]);
        expect(counts()).toEqual({ Zoya: 0, Neha: 1, Ravi: 2, Unassigned: 1 });
        expect(countQueries()).toHaveLength(1);
    });

    it('by priority draws every priority', async () => {
        laneBy.value = 'priority';
        await open();
        expect(rows()).toEqual([['High', [['Task 1', 'Task 3'], []]], ['Low', [[], ['Task 2']]]]);
    });

    it('offers no new task in a completed sprint', async () => {
        laneBy.value = 'assignee';
        await open();
        expect(wrapper.find('.kanban-lane__add').exists() && wrapper.find('.add-task-btn').exists()).toBe(true);
        wrapper.unmount();
        await open({ state: 'closed' });
        expect(rows().length).toBeGreaterThan(0);
        expect(wrapper.find('.kanban-lane__add').exists() || wrapper.find('.add-task-btn').exists()).toBe(false);
    });

    it('names each cell by its row and its column', async () => {
        laneBy.value = 'assignee';
        await open();
        expect(lane('Ravi').findAll('.kanban-lane__cell').map((cell) => cell.attributes('aria-label'))).toEqual(['Ravi, To Do', 'Ravi, Done']);
    });

    it('counts tasks that are not loaded, and loads them where the row is seen', async () => {
        server.tasks = Array.from({ length: 80 }, (_, n) => task(n + 1, 1, { AssigneeUserId: [n < 78 ? 'u2' : 'u3'] }));
        laneBy.value = 'assignee';
        await open();
        expect(counts()).toMatchObject({ Ravi: 78, Neha: 2 });
        expect(rows().find(([name]) => name === 'Neha')[1][0]).toEqual([]);
        expect(lane('Ravi').find('.more-count').text()).toContain('43');

        showEveryCell();
        await settle();
        expect(rows().find(([name]) => name === 'Neha')[1][0]).toEqual(['Task 79', 'Task 80']);

        await lane('Ravi').find('.more-count').trigger('click');
        await settle();
        const loaded = rows().find(([name]) => name === 'Ravi')[1][0];
        expect(loaded).toHaveLength(70);
        expect(new Set(loaded).size).toBe(70);
        await lane('Ravi').find('.more-count').trigger('click');
        await settle();
        expect(rows().find(([name]) => name === 'Ravi')[1][0]).toHaveLength(78);
        expect(lane('Ravi').find('.more-count').exists()).toBe(false);
        expect(counts()).toMatchObject({ Ravi: 78, Neha: 2 });
    });

    it('folds a row to its counts, draws no card in it and is folded again after a reload', async () => {
        laneBy.value = 'assignee';
        await open();
        const toggle = () => lane('Ravi').find('.kanban-lane__toggle');
        expect(toggle().attributes('aria-expanded')).toBe('true');
        await toggle().trigger('click');
        expect(toggle().attributes('aria-expanded')).toBe('false');
        expect(lane('Ravi').findAll('.card')).toHaveLength(0);
        expect(lane('Ravi').findAll('.kanban-lane__folded-count').map((el) => el.text())).toEqual(['1', '1']);
        expect(JSON.parse(localStorage.getItem(laneStorageKey('u1', PID, 'assignee')))).toEqual({ all: false, except: ['assignee:u2'] });

        wrapper.unmount();
        seedStore();
        await open();
        expect(toggle().attributes('aria-expanded')).toBe('false');
        expect(lane('Neha').findAll('.card')).toHaveLength(1);
    });

    it.each([[2, 'priority', 'assignee'], [1, 'assignee', 'priority']])('works with columns by %s, whichever is chosen first', async (by, columns, rowsBy) => {
        grouped.value = by;
        await open();
        const choice = (name) => document.querySelector(`[data-rows-choice="${name}"]`);
        await wrapper.find('[data-test="board-rows"]').trigger('click');
        await settle();
        expect(choice(columns).getAttribute('aria-disabled')).toBe('true');
        choice(columns).click();
        expect(laneBy.value).toBe('none');
        choice(rowsBy).click();
        await settle();
        const byRows = rows();
        expect(byRows.length).toBeGreaterThan(1);

        grouped.value = 0;
        await settle();
        grouped.value = by;
        await settle();
        expect(rows()).toEqual(byRows);
    });

    it('draws people across and priorities down, a shared card under each of its people', async () => {
        laneBy.value = 'priority';
        grouped.value = 1;
        await open();
        expect(wrapper.findAll('.kanban-lanes__head .column-title').map((el) => el.text())).toEqual(['Zoya', 'Ravi', 'Neha', 'Unassigned']);
        expect(rows()).toEqual([['High', [[], ['Task 1'], [], ['Task 3']]], ['Low', [[], ['Task 2'], ['Task 2'], []]]]);
        expect(counts()).toEqual({ High: 2, Low: 2 });
        expect(countQueries()).toHaveLength(1);
    });

    it('counts tasks that are not loaded in columns by priority too', async () => {
        server.tasks = Array.from({ length: 80 }, (_, n) => task(n + 1, 1, { AssigneeUserId: [n < 78 ? 'u2' : 'u3'] }));
        laneBy.value = 'assignee';
        grouped.value = 2;
        await open();
        expect(counts()).toMatchObject({ Ravi: 78, Neha: 2 });
        showEveryCell();
        await settle();
        expect(rows().find(([name]) => name === 'Neha')[1][0]).toEqual(['Task 79', 'Task 80']);
    });

    it('keeps the choice but draws the plain Board, with the reason, when the columns already are what the rows would be', async () => {
        laneBy.value = 'priority';
        grouped.value = 2;
        await open();
        expect(wrapper.find('.plain-board').exists()).toBe(true);
        const button = wrapper.find('[data-test="board-rows"]');
        expect(wrapper.find(`#${button.attributes('aria-describedby')}`).text()).toBe(en.Projects.rows_same_as_columns);
        grouped.value = 0;
        await settle();
        expect(rows().map(([name]) => name)).toEqual(['High', 'Low']);
    });
});

describe('a card dropped in a cell', () => {
    const cell = (row, column) => wrapper.findAllComponents(DraggableStub).find((el) => el.element.closest('[data-cell]').dataset.cell === `${column}|assignee:${row}`);
    const cardIn = (row, column, id) => cell(row, column).props('list').find((card) => card._id === id);
    const requests = () => apiRequest.mock.calls.filter(([, , body]) => !body?.findQuery).map(([method, url, body]) => ({ method, url: String(url), body }));
    const writes = () => requests().filter(({ method, url }) => method === 'patch' || url.endsWith('taskIndex'));

    async function drag(id, from, to, newIndex = 0) {
        const source = cell(...from);
        const target = cell(...to);
        const element = cardIn(...from, id);
        await source.vm.$emit('start');
        target.props('list').splice(newIndex, 0, element);
        target.vm.$emit('change', { added: { element, newIndex } });
        await settle();
    }

    beforeEach(async () => {
        apiRequest.mockClear();
        refusals.clear();
        said.length = 0;
        laneBy.value = 'assignee';
        await open();
        apiRequest.mockClear();
    });

    it('along a row saves the status and the place, and nothing about people', async () => {
        await drag('t1', ['u2', 1], ['u2', 2]);
        expect(writes().map(({ body }) => body.action || 'place')).toEqual(['updateStatus', 'place']);
        expect(rows().find(([name]) => name === 'Ravi')[1]).toEqual([[], ['Task 1', 'Task 2']]);
    });

    it('in another row of the same column swaps that person only, with no status or place written', async () => {
        await drag('t2', ['u2', 2], ['u1', 2]);
        expect(writes()).toHaveLength(1);
        expect(writes()[0].body).toMatchObject({ action: 'updateAssignee', type: 'replace', firebaseObj: { AssigneeUserId: ['u1', 'u3'] }, employeeName: ['Zoya'] });
        expect(rows().filter(([, cells]) => cells[1].includes('Task 2')).map(([name]) => name)).toEqual(['Zoya', 'Neha']);
    });

    it('in another row and column saves the person first, and the stored card keeps both', async () => {
        await drag('t1', ['u2', 1], ['u3', 2]);
        expect(writes().map(({ body }) => body.action || 'place')).toEqual(['updateAssignee', 'updateStatus', 'place']);
        expect(Store.state.projectData.tasks[PID][SPRINT].tasks.find((row) => row._id === 't1')).toMatchObject({ statusKey: 2, AssigneeUserId: ['u3'] });
        expect(counts()).toMatchObject({ Ravi: 1, Neha: 2 });
    });

    it('goes back and sends nothing else when the person is refused', async () => {
        refusals.add('updateAssignee');
        await drag('t1', ['u2', 1], ['u3', 2]);
        expect(writes().map(({ body }) => body.action)).toEqual(['updateAssignee']);
        expect(rows().find(([name]) => name === 'Ravi')[1][0]).toEqual(['Task 1']);
        expect(rows().find(([name]) => name === 'Neha')[1]).toEqual([[], ['Task 2']]);
    });

    it('stays with the new person in the old status when the status is refused, and says so', async () => {
        refusals.add('updateStatus');
        await drag('t1', ['u2', 1], ['u3', 2]);
        expect(writes().map(({ body }) => body.action)).toEqual(['updateAssignee', 'updateStatus']);
        expect(rows().find(([name]) => name === 'Neha')[1]).toEqual([['Task 1'], ['Task 2']]);
        expect(said).toContain('Moved to Neha, but not to Done.');
    });

    it('of a team is not given to another person, and the message names the team', async () => {
        Store.state.settings.teams = [{ _id: 'd1', name: 'Design', assigneeUsersArray: ['u3'] }];
        const stored = Store.state.projectData.tasks[PID][SPRINT].tasks;
        stored.splice(stored.findIndex((row) => row._id === 't1'), 1, { ...stored.find((row) => row._id === 't1'), AssigneeUserId: ['tId_d1'] });
        await settle();
        await drag('t1', ['u3', 1], ['u2', 1]);
        expect(writes()).toHaveLength(0);
        expect(rows().find(([name]) => name === 'Ravi')[1][0]).toEqual([]);
        expect(rows().find(([name]) => name === 'Neha')[1][0]).toEqual(['Task 1']);
        expect(said).toEqual(['This task is assigned through the team Design. Change it in the task.']);
    });

    it('keeps every row as tall as it was while a card is dragged, so no row moves under the pointer', async () => {
        const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(90);
        cell('u2', 1).vm.$emit('start');
        await settle();
        const heights = () => wrapper.findAll('.kanban-lane').map((row) => row.element.style.height);
        expect(new Set(heights())).toEqual(new Set(['90px']));
        cell('u2', 1).vm.$emit('end');
        await settle();
        expect(new Set(heights())).toEqual(new Set(['']));
        tall.mockRestore();
    });

    it('goes back when it is let go over another cell than the one it was left in', async () => {
        const source = cell('u2', 1);
        const target = cell('u3', 1);
        const element = cardIn('u2', 1, 't1');
        await source.vm.$emit('start');
        wrapper.find('.kanban-lane__name').element.dispatchEvent(new MouseEvent('dragover', { bubbles: true }));
        target.props('list').push(element);
        target.vm.$emit('change', { added: { element, newIndex: 0 } });
        await settle();
        expect(writes()).toHaveLength(0);
        expect(rows().find(([name]) => name === 'Ravi')[1][0]).toEqual(['Task 1']);
        expect(rows().find(([name]) => name === 'Neha')[1][0]).toEqual([]);
    });

    it('is not offered a cell that needs a right the person does not have', async () => {
        const offered = (row, column) => cell(row, column).props('group').put();
        await cell('u2', 1).vm.$emit('start');
        expect([offered('u2', 2), offered('u3', 1), offered('u3', 2)]).toEqual([true, true, true]);
        Store.state.settings.companyUserDetail = { userId: 'u1', roleType: 3 };
        Store.state.settings.rules = { task: { task_list: { roles: [{ key: 3, permission: true }] }, task_status: { roles: [{ key: 3, permission: true }] }, task_assignee: { roles: [{ key: 3, permission: false }] } } };
        await settle();
        await cell('u2', 1).vm.$emit('start');
        expect([offered('u2', 2), offered('u3', 1), offered('u3', 2)]).toEqual([true, false, false]);
    });

    describe('with columns by priority', () => {
        beforeEach(async () => {
            grouped.value = 2;
            await settle();
            apiRequest.mockClear();
        });

        it('along a row saves the priority and the place, and nothing about people or status', async () => {
            await drag('t1', ['u2', 'HIGH'], ['u2', 'LOW']);
            expect(writes().map(({ body }) => body.action || body.searchKey)).toEqual(['updatePriority', 'Task_Priority']);
            expect(rows().find(([name]) => name === 'Ravi')[1]).toEqual([[], ['Task 1', 'Task 2']]);
        });

        it('in another row and column saves the person first, and the stored card keeps both', async () => {
            await drag('t1', ['u2', 'HIGH'], ['u3', 'LOW']);
            expect(writes().map(({ body }) => body.action || 'place')).toEqual(['updateAssignee', 'updatePriority', 'place']);
            expect(Store.state.projectData.tasks[PID][SPRINT].tasks.find((row) => row._id === 't1')).toMatchObject({ statusKey: 1, Task_Priority: 'LOW', AssigneeUserId: ['u3'] });
        });

        it('says which column refused it', async () => {
            refusals.add('updatePriority');
            await drag('t1', ['u2', 'HIGH'], ['u3', 'LOW']);
            expect(said).toContain('Moved to Neha, but not to Low.');
        });
    });

    it('in another person\'s column swaps that person only, and the place keeps the others', async () => {
        laneBy.value = 'priority';
        grouped.value = 1;
        await settle();
        apiRequest.mockClear();
        const at = (person, priority) => wrapper.findAllComponents(DraggableStub).find((el) => el.element.closest('[data-cell]').dataset.cell === `${person}|priority:${priority}`);
        const element = at('u2', 'LOW').props('list').find((card) => card._id === 't2');
        await at('u2', 'LOW').vm.$emit('start');
        at('u1', 'LOW').props('list').push(element);
        at('u1', 'LOW').vm.$emit('change', { added: { element, newIndex: 0 } });
        await settle();
        expect(writes()[0].body).toMatchObject({ action: 'updateAssignee', firebaseObj: { AssigneeUserId: ['u1', 'u3'] } });
        expect(writes()[1].body.updateData.AssigneeUserId).toEqual(['u1', 'u3']);
        expect(rows().find(([name]) => name === 'Low')[1]).toEqual([['Task 2'], [], ['Task 2'], []]);
    });

    it('"+" opens the form of that cell, which starts with the row\'s person', async () => {
        await lane('Neha').findAll('.kanban-lane__cell')[1].find('.kanban-lane__add').trigger('click');
        const form = wrapper.findComponent({ name: 'BoardViewTaskCreate' });
        expect(form.props('lane')).toMatchObject({ value: 'u3' });
        expect(form.props('data')).toMatchObject({ searchValue: 2 });
    });
});

describe('a card dropped on another value of a custom field', () => {
    it('takes the old value back when the save is refused, and says so', async () => {
        const FIELD = '6c0000000000000000000001';
        const stored = () => Store.state.projectData.tasks[PID][SPRINT].tasks.find((row) => row._id === 't1');
        Store.state.projectData.tasks = { [PID]: { sprints: [SPRINT], [SPRINT]: { tasks: [task(1, 1)], found: {}, totals: {} } } };
        refusals.clear();
        said.length = 0;
        const old = { [FIELD]: { fieldValue: ['1'], _id: FIELD } };
        const dragged = { ...stored(), customField: old };
        let moveTo;
        const Mover = defineComponent({ setup() { moveTo = useUpdateTasks().updateTaskByGroup; return () => h('i'); } });
        wrapper = mount(Mover, { global: { plugins: [Store], provide: { $userId: ref('u1'), $companyId: ref('c1'), $dateFormat: ref('DD/MM/YYYY'), selectedProject: ref(PROJECT) } } });
        refusals.add('updateTaskCustomField');
        const saving = moveTo(dragged, { customFieldId: FIELD, customFieldType: 'dropdown', searchValue: '2' }, `cf:${FIELD}`);
        expect(stored().customField[FIELD].fieldValue).toEqual(['2']);
        await expect(saving).rejects.toBeTruthy();
        expect(stored().customField).toEqual(old);
        expect(said).toContain(en.Toast.something_went_wrong);
    });
});

describe('rows in the List and the Table', () => {
    const item = (status) => ({ ...status, key: `0_${status.key}`, searchKey: 'statusKey', searchValue: status.key, indexName: 'groupByStatusIndex', conditions: [{ statusKey: { $eq: status.key } }], isExpanded: true });
    const GroupStub = defineComponent({
        name: 'GroupStub', props: ['item', 'data', 'cell'],
        setup: (props) => () => h('div', { class: 'part' }, [`${(props.item || props.data).name} ${props.cell.count}: `, props.cell.tasks.map((row) => row.TaskName).join(', ')])
    });
    async function openRows(view, bucket) {
        const held = { [PID]: { projectId: PID, sprints: [SPRINT], [SPRINT]: { tasks: server.tasks.map((row) => ({ ...row })), index: {}, found: {} } } };
        Store.state.projectData[bucket] = held;
        const items = [item(TODO), item(DONE)];
        const Page = defineComponent({
            setup() {
                provideBoardLanes({ laneBy, groupBy: () => 0, userId: () => 'u1', projectId: () => PID });
                return () => [h(BoardRowsMenu, { columns: false }), view === ListLanes
                    ? h(ListLanes, { laneBy: laneBy.value, sprint: { id: SPRINT, items }, project: PROJECT, groupType: 0 })
                    : h(TableLanes, { laneBy: laneBy.value, items, sprintId: SPRINT, group: 0 })];
            }
        });
        wrapper = mount(Page, {
            attachTo: document.body,
            global: {
                plugins: [Store],
                mocks: { $t: (...args) => i18n.global.t(...args) },
                provide: { $userId: ref('u1'), selectedProject: ref(PROJECT), $companyId: ref('c1'), $dateFormat: ref('DD/MM/YYYY'), showArchived: ref(false), searchedTask: ref(false), $defaultUserAvatar: ref('') },
                stubs: { draggable: defineComponent({ setup: (_, { slots }) => () => h('div', slots.header()) }), ListGroup: GroupStub, TableViewTable: GroupStub, AvatarImage: true }
            }
        });
        await settle();
    }
    const drawn = (head) => {
        const out = {};
        let name;
        wrapper.element.parentElement.querySelectorAll(`${head}, .part`).forEach((el) => {
            if (el.classList.contains('part')) out[name].push(el.textContent);
            else out[name = el.textContent] = [];
        });
        return out;
    };

    it.each([['List', ListLanes, 'tasks', '.lv2__lane-name'], ['Table', TableLanes, 'tableTasks', '.tv2__lane-name']])('the %s has the Board\'s rows, each with only its groups that hold a task', async (_, view, bucket, head) => {
        laneBy.value = 'assignee';
        await openRows(view, bucket);
        expect(drawn(head)).toEqual({ Zoya: [], Neha: ['Done 1: Task 2'], Ravi: ['To Do 1: Task 1', 'Done 1: Task 2'], Unassigned: ['To Do 1: Task 3'] });
        expect(countQueries()).toHaveLength(1);
    });

    it('the Table counts again when it hears of a change to where a task sits, and not for another field', async () => {
        laneBy.value = 'assignee';
        await openRows(TableLanes, 'tableTasks');
        const tell = (over) => {
            server.tasks[0] = { ...server.tasks[0], ...over };
            Store.commit('projectData/mutateTypesenseTableTasks', { op: 'modified', pid: PID, sprintId: SPRINT, data: { ...server.tasks[0] } });
        };
        tell({ TaskName: 'Renamed' });
        await settle();
        expect(countQueries()).toHaveLength(1);
        tell({ statusKey: 2 });
        await settle();
        expect(countQueries()).toHaveLength(2);
        expect(drawn('.tv2__lane-name').Ravi).toEqual(['Done 2: Renamed, Task 2']);
    });

    it('a sort that empties the Table keeps the counts', async () => {
        laneBy.value = 'assignee';
        await openRows(TableLanes, 'tableTasks');
        Store.state.projectData.tableTasks = {};
        await settle();
        expect(drawn('.tv2__lane-name').Ravi).toEqual(['To Do 1: ', 'Done 1: ']);
    });
});
