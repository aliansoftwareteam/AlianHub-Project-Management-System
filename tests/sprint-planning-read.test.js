/* What the planning screen reads: the backlog, the plain lists that can stand in for it, the open sprints and their totals. */
process.env.STORAGE_TYPE = 'server';
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/helper', () => ({ HandleHistory: jest.fn(async () => true) }));
jest.mock('../Modules/Sprints/burndown', () => ({}));
jest.mock('../Modules/Sprints/hours', () => ({}));
jest.mock('../Modules/Sprints/controller', () => ({
    addSprintFun: jest.fn(async ({ body }) => ({ status: true, data: mockDb.seed('sprints', { name: body.sprintName, projectId: body.projectId, deletedStatusKey: 0 }) })),
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/accessWorld');
const { addSprintFun } = require('../Modules/Sprints/controller');
const { callRoute } = require('./fixtures/sprintRoutes');

const { OWNER, INSIDER, OUTSIDER, GUEST, P_OPEN, P_PRIVATE, L_OPEN, L_SECRET, settle } = world;
const { seed, rows, setRule } = world.create(mockDb);
const { SPRINTS, TASKS } = SCHEMA_TYPE;

const PLAN = 'GET /api/v2/sprints/planning';
const PAGE = 'GET /api/v2/sprints/planning/tasks';
const DAY = 86400000;
const id = (n) => `6e${String(n).padStart(22, '0')}`;
const BACKLOG = id(1);

let at;
const task = (sprintId, extra = {}) => {
    at += 1;
    return mockDb.seed(TASKS, {
        _id: id(1000 + at), TaskName: `Task ${at}`, TaskKey: `OPE-${at}`, ProjectID: P_OPEN, sprintId, TaskType: 'task', TaskTypeKey: 1, Task_Priority: 'MEDIUM',
        statusKey: 1, statusType: 'default_active', status: { text: 'To Do' }, isParentTask: true, AssigneeUserId: [INSIDER], deletedStatusKey: 0, points: null, totalEstimatedTime: 0, ...extra,
    });
};
const sprint = (n, name, extra = {}) => mockDb.seed(SPRINTS, { _id: id(n), name, projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'planned', ...extra })._id;

const plan = async (as = OWNER, projectId = P_OPEN) => (await callRoute(PLAN, { as, query: { projectId } })).body.data;
const page = async (query, as = OWNER) => callRoute(PAGE, { as, query });
const names = (answer) => answer.body.data.items.map((row) => row.TaskName);

beforeEach(() => {
    jest.clearAllMocks();
    at = 0;
    seed();
    mockDb.seed(SPRINTS, { _id: BACKLOG, name: 'Backlog', projectId: P_OPEN, deletedStatusKey: 0, isBacklog: true });
});
afterEach(settle);

describe('GET /api/v2/sprints/planning', () => {
    it('puts the running sprint first, then the planned ones by start date with the undated last, and leaves closed ones out', async () => {
        sprint(10, 'Undated');
        sprint(11, 'Later', { startDate: new Date(Date.now() + 20 * DAY), endDate: new Date(Date.now() + 27 * DAY) });
        sprint(12, 'Sooner', { startDate: new Date(Date.now() + 9 * DAY), endDate: new Date(Date.now() + 16 * DAY) });
        sprint(13, 'Running', { state: 'active', goal: 'Ship it', startDate: new Date(Date.now() - 9 * DAY), endDate: new Date(Date.now() - DAY) });
        sprint(14, 'Done', { state: 'closed' });
        sprint(15, 'Archived', { deletedStatusKey: 2 });
        mockDb.seed(SPRINTS, { name: 'A channel', projectId: P_OPEN, deletedStatusKey: 0, mainChat: true });

        const read = await plan();

        expect(read.sprints.map((row) => [row.name, row.state])).toEqual([['Running', 'overdue'], ['Sooner', 'planned'], ['Later', 'planned'], ['Undated', 'planned']]);
        expect(read.sprints[0].goal).toBe('Ship it');
        expect(read.backlog).toMatchObject({ _id: BACKLOG, name: 'Backlog', isBacklog: true });
        expect(read.sources.map((row) => row.name)).toEqual(['Open list', 'Private list']);
    });

    it('tells which completed sprints hold open tasks, to those who may see them', async () => {
        const old = sprint(20, 'Old', { state: 'closed', deletedStatusKey: 2 });
        const secret = sprint(21, 'Secret', { state: 'closed', deletedStatusKey: 2, private: true, AssigneeUserId: [OWNER] });
        const deleted = sprint(22, 'Deleted', { state: 'closed', deletedStatusKey: 1 });
        const open = task(old);
        task(old, { statusType: 'close' });
        task(old, { deletedStatusKey: 1 });
        task(old, { isParentTask: false });
        task(secret);
        task(deleted);
        task(sprint(23, 'Running', { state: 'active' }));

        expect((await plan(INSIDER)).leftOpen).toEqual([{ sprintId: String(old), tasks: 1, taskIds: [String(open._id)] }]);
        expect((await plan(OWNER)).leftOpen.map((row) => row.sprintId).sort()).toEqual([String(old), String(secret)]);
        setRule('task_list', null);
        expect((await plan(INSIDER)).leftOpen).toEqual([]);
    });

    it('is 404 for a project that does not exist', async () => {
        expect((await callRoute(PLAN, { as: OWNER, query: { projectId: id(999) } })).statusCode).toBe(404);
    });

    it('counts a whole sprint as the commitment of its start does', async () => {
        const list = sprint(10, 'Sprint 8', { startDate: new Date(), endDate: new Date(Date.now() + 7 * DAY) });
        for (let i = 0; i < 60; i += 1) task(list, { points: 2, totalEstimatedTime: 30 });
        task(list, { points: null });
        task(list, { points: 5, statusType: 'close' });
        task(list, { points: 3, deletedStatusKey: 2 });
        task(list, { points: 100, deletedStatusKey: 1 });
        task(list, { points: 100, isParentTask: false });
        task(list, { points: 100, mainChat: true });

        const [section] = (await plan()).sprints;
        const started = await callRoute('POST /api/v2/sprints/start', { as: OWNER, body: { sprintId: list } });

        expect(section.totals).toEqual({ tasks: 63, points: 128, minutes: 1800, done: 1, donePoints: 5, withoutPoints: 1 });
        const { tasks, points, minutes } = started.body.data.commitment;
        expect({ tasks, points, minutes }).toEqual({ tasks: 63, points: 128, minutes: 1800 });
    });

    it('counts only the work still to be planned in the backlog', async () => {
        task(BACKLOG, { points: 3 });
        task(BACKLOG, { points: 5, statusType: 'close' });
        task(BACKLOG, { points: 8, deletedStatusKey: 2 });

        expect((await plan()).backlog.totals).toEqual({ tasks: 1, points: 3, minutes: 0, done: 1, donePoints: 5, withoutPoints: 0 });
    });

    it('reads all totals with one aggregation, and the lists once each for the plan, the pace and the completed sprints, however many sprints there are', async () => {
        for (let n = 10; n < 20; n += 1) task(sprint(n, `Sprint ${n}`));
        mockDb.calls.length = 0;
        await plan();
        expect(mockDb.calls.filter((call) => call.type === TASKS).map((call) => call.method)).toEqual(['aggregate']);
        expect(mockDb.calls.filter((call) => call.type === SPRINTS)).toHaveLength(3);
    });

    it('tells nobody of a private list they are not on', async () => {
        const hidden = sprint(10, 'Secret sprint', { private: true, AssigneeUserId: [INSIDER] });
        task(hidden, { points: 40 });

        const theirs = await plan(INSIDER);
        const outside = await plan(OUTSIDER);

        expect(theirs.sprints.map((row) => row.name)).toEqual(['Secret sprint']);
        expect(theirs.sources.map((row) => row._id)).toEqual([L_OPEN, L_SECRET]);
        expect(outside.sprints).toEqual([]);
        expect(outside.sources.map((row) => row._id)).toEqual([L_OPEN]);
        expect(JSON.stringify(outside)).not.toContain('Secret');
        expect((await page({ sprintId: hidden }, OUTSIDER)).statusCode).toBe(404);
    });

    it('makes no list, for a viewer or for the owner', async () => {
        rows(SPRINTS).splice(rows(SPRINTS).findIndex((row) => row._id === BACKLOG), 1);
        expect((await plan(GUEST)).backlog).toBeNull();
        expect((await plan(OWNER)).backlog).toBeNull();
        expect(addSprintFun).not.toHaveBeenCalled();
    });

    it('gives no totals and no tasks to someone who may not list the tasks of the project', async () => {
        task(BACKLOG, { points: 3 });
        setRule('task_list', null);
        const read = await plan(OUTSIDER);
        expect(read.canListTasks).toBe(false);
        expect(read.backlog.totals).toBeNull();
        expect((await page({ sprintId: BACKLOG }, OUTSIDER)).body.data).toEqual({ items: [], total: 0, hasMore: false });
    });

    it('answers 400 for an id that is not one, and 404 for a project the person cannot open', async () => {
        expect((await callRoute(PLAN, { as: OWNER, query: { projectId: 'nope' } })).statusCode).toBe(400);
        expect((await callRoute(PLAN, { as: OUTSIDER, query: { projectId: P_PRIVATE } })).statusCode).toBe(404);
        expect((await callRoute(PAGE, { as: OWNER, query: {} })).statusCode).toBe(400);
        expect((await callRoute(PAGE, { as: OWNER, query: { sprintId: id(999) } })).statusCode).toBe(404);
    });
});

describe('GET /api/v2/sprints/planning/tasks', () => {
    it('pages 200 tasks in plan order, the ones without a place last and oldest first', async () => {
        for (let i = 0; i < 200; i += 1) task(BACKLOG);
        rows(TASKS).find((row) => row.TaskName === 'Task 150').planIndex = 65536;
        rows(TASKS).find((row) => row.TaskName === 'Task 90').planIndex = -10;

        const first = await page({ sprintId: BACKLOG });
        const last = await page({ sprintId: BACKLOG, skip: '150' });

        expect(names(first).slice(0, 4)).toEqual(['Task 90', 'Task 150', 'Task 1', 'Task 2']);
        expect(first.body.data).toMatchObject({ total: 200, hasMore: true });
        expect(first.body.data.items).toHaveLength(50);
        expect(last.body.data.items).toHaveLength(50);
        expect(last.body.data.hasMore).toBe(false);
        expect(names(last).pop()).toBe('Task 200');
    });

    it('leaves finished and archived tasks out of the backlog and shows them in a sprint', async () => {
        const list = sprint(10, 'Sprint 8');
        [BACKLOG, list].forEach((where) => {
            task(where, { TaskName: 'Open' });
            task(where, { TaskName: 'Finished', statusType: 'close' });
            task(where, { TaskName: 'Archived', deletedStatusKey: 2 });
            task(where, { TaskName: 'A subtask', isParentTask: false });
        });
        expect(names(await page({ sprintId: BACKLOG }))).toEqual(['Open']);
        const inSprint = await page({ sprintId: list });
        expect(names(inSprint)).toEqual(['Open', 'Finished', 'Archived']);
        expect(inSprint.body.data.items.map((row) => row.archived)).toEqual([false, false, true]);
    });

    it('searches by name or key, and filters by assignee, epic, priority and type', async () => {
        const epic = id(500);
        for (let i = 0; i < 60; i += 1) task(BACKLOG, { epicId: null });
        task(BACKLOG, { TaskName: 'Pay by card (v2)', epicId: epic, Task_Priority: 'HIGH', TaskTypeKey: 2, AssigneeUserId: [] });
        const found = async (query) => names(await page({ sprintId: BACKLOG, ...query }));

        expect(await found({ search: 'card (V2' })).toEqual(['Pay by card (v2)']);
        expect(await found({ search: 'ope-61' })).toEqual(['Pay by card (v2)']);
        expect(await found({ epic })).toEqual(['Pay by card (v2)']);
        expect(await found({ priority: 'HIGH' })).toEqual(['Pay by card (v2)']);
        expect(await found({ type: '2' })).toEqual(['Pay by card (v2)']);
        expect(await found({ assignee: 'none' })).toEqual(['Pay by card (v2)']);
        expect(await found({ assignee: OWNER })).toEqual([]);
        expect((await page({ sprintId: BACKLOG, epic: 'none' })).body.data.total).toBe(60);
    });

    it.each([[{ epic: 'x' }], [{ type: 'x' }], [{ skip: '-1' }], [{ skip: '1.5' }], [{ search: 'a'.repeat(201) }]])('refuses %j', async (query) => {
        expect((await page({ sprintId: BACKLOG, ...query })).statusCode).toBe(400);
    });
});
