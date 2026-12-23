/* The Board split into rows. The real Board, store and loader run here; only the HTTP layer is a stand-in, which answers
   the task queries over `server.tasks` as the server would. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { defineComponent, h, provide, ref } from 'vue';
import en from '@/locales/en';

const { server } = vi.hoisted(() => ({ server: { tasks: [], calls: [] } }));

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
        const group = stages.find((stage) => stage.$group)?.$group;
        if (group && typeof group._id === 'object') {
            const found = new Map();
            rows.forEach((task) => {
                const id = Object.fromEntries(Object.entries(group._id).map(([name, path]) => [name, task[path.slice(1)]]).filter(([, value]) => value !== undefined));
                const key = JSON.stringify(id);
                found.set(key, { _id: id, count: (found.get(key)?.count || 0) + 1 });
            });
            return [...found.values()];
        }
        const facet = stages.find((stage) => stage.$facet)?.$facet;
        if (facet?.result) {
            const from = facet.result.find((stage) => '$skip' in stage).$skip;
            const size = facet.result.find((stage) => '$limit' in stage).$limit;
            const sorted = [...rows].sort((a, b) => a.groupByStatusIndex - b.groupByStatusIndex);
            return [{ result: sorted.slice(from, from + size).map((task) => ({ ...task })), count: rows.length ? [{ count: rows.length }] : [] }];
        }
        if (facet) return [Object.fromEntries(Object.entries(facet).map(([name, pipeline]) => {
            const count = rows.filter((task) => matches(task, pipeline[0].$match)).length;
            return [name, count ? [{ count }] : []];
        }))];
        return rows.map((task) => ({ ...task }));
    };
    return {
        apiRequest: vi.fn((method, url, body) => {
            if (String(url).endsWith('/tasks/everything')) return Promise.resolve({ data: { status: true, data: { rows: [], projects: {}, nextCursor: null } } });
            if (!body?.findQuery) return Promise.resolve({ status: 200, data: { status: true, data: [] } });
            server.calls.push(body.findQuery);
            return Promise.resolve({ status: 200, data: answer(body.findQuery) });
        })
    };
});
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { tab: 'ProjectKanban' }, params: {} }), useRouter: () => ({ resolve: () => ({ href: '/task' }), hasRoute: () => false, push: vi.fn() }) }));
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('@/views/Projects/Kanban/useProjectAgents', () => ({ useProjectAgents: () => ({ start: () => {}, stop: () => {}, runFor: () => null, proposalFor: () => null, summary: { value: null } }) }));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn(), useTaskSequenceSource: () => {} }));
vi.mock('@/composable/firstRunProgress', () => ({ markFirstRunStep: vi.fn(), FIRST_RUN_STEPS: { BOARD_VIEW: 'board' } }));

import Store from '@/store/index';
import BoardView from '@/views/Projects/Kanban/BoardView.vue';
import BoardRowsMenu from '@/views/Projects/components/BoardRowsMenu.vue';
import { laneStorageKey, provideBoardLanes } from '@/views/Projects/composables/boardLaneState';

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

async function open() {
    const Page = defineComponent({
        setup() {
            provideBoardLanes({ laneBy, groupBy: () => grouped.value, userId: () => 'u1', projectId: () => PID });
            provide('$userId', ref('u1'));
            return () => [h(BoardRowsMenu), h(BoardView, { grouped: grouped.value, sprints: [{ id: SPRINT, name: 'Backlog', projectId: PID, tasks: 3, deletedStatusKey: 0 }] })];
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
const countQueries = () => server.calls.filter((stages) => typeof stages.find((stage) => stage.$group)?.$group._id === 'object');

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    observers = [];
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

    it('keeps the choice but draws the plain Board, with the reason, when the board is not grouped by status', async () => {
        laneBy.value = 'priority';
        grouped.value = 2;
        await open();
        expect(wrapper.find('.plain-board').exists()).toBe(true);
        const button = wrapper.find('[data-test="board-rows"]');
        expect(button.attributes('aria-disabled')).toBe('true');
        expect(wrapper.find(`#${button.attributes('aria-describedby')}`).text()).toBe(en.Projects.rows_need_status);
        grouped.value = 0;
        await settle();
        expect(rows().map(([name]) => name)).toEqual(['High', 'Low']);
    });
});
