/* Unfinished work never lands in a list that is archived, where nobody would see it. */
process.env.STORAGE_TYPE = 'server';
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Sprints/burndown', () => ({}));
jest.mock('../Modules/Sprints/hours', () => ({}));
jest.mock('../Modules/Sprints/controller', () => ({ addSprintFun: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/helper', () => ({ HandleHistory: jest.fn(async () => true) }));
jest.mock('../Modules/Tasks/helpers/task_class_Mongo', () => ({ taskMongo: { bulkMove: jest.fn() } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/accessWorld');
const { callRoute } = require('./fixtures/sprintRoutes');
const { addSprintFun } = require('../Modules/Sprints/controller');
const { taskMongo } = require('../Modules/Tasks/helpers/task_class_Mongo');

const { OWNER, INSIDER, P_OPEN, settle } = world;
const { seed, rows } = world.create(mockDb);
const { SPRINTS, TASKS } = SCHEMA_TYPE;
const id = (n) => `6d${String(n).padStart(22, '0')}`;
const RUNNING = id(1);
const NEXT = id(2);
const BACKLOG = id(3);
const MADE = id(4);
const DAY = 86400000;

const task = (n, extra = {}) => mockDb.seed(TASKS, { _id: id(100 + n), TaskName: `T${n}`, ProjectID: P_OPEN, sprintId: RUNNING, isParentTask: true, deletedStatusKey: 0, statusType: 'default_active', points: 1, ...extra });
const sprintOf = (n) => String(rows(TASKS).find((row) => String(row._id) === id(100 + n)).sprintId);
const list = (sprintId) => rows(SPRINTS).find((row) => String(row._id) === sprintId);
const complete = async (incompleteDestination, as = OWNER) => (await callRoute('POST /api/v2/sprints/complete', { as, body: { sprintId: RUNNING, incompleteDestination } })).body;

beforeEach(() => {
    jest.clearAllMocks();
    seed();
    taskMongo.bulkMove.mockImplementation(async ({ taskIds, sprintObj }) => {
        rows(TASKS).filter((row) => taskIds.includes(String(row._id))).forEach((row) => { row.sprintId = sprintObj.id; });
        return { totals: { updated: taskIds.length, skipped: 0, errors: 0 } };
    });
    mockDb.seed(SPRINTS, { _id: RUNNING, name: 'Sprint 1', projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'active', startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY) });
    mockDb.seed(SPRINTS, { _id: NEXT, name: 'Sprint 2', projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'planned' });
    addSprintFun.mockImplementation(async ({ body }) => ({ status: true, data: mockDb.seed(SPRINTS, { _id: MADE, name: body.sprintName, projectId: P_OPEN, deletedStatusKey: 0 }) || { _id: MADE, name: body.sprintName } }));
    task(1);
});
afterEach(settle);

it('goes past an archived next sprint to a new one', async () => {
    list(NEXT).deletedStatusKey = 2;
    expect((await complete('next')).status).toBe(true);
    expect(sprintOf(1)).toBe(MADE);
});

it('still goes to the next sprint that is live', async () => {
    expect((await complete('next')).status).toBe(true);
    expect(sprintOf(1)).toBe(NEXT);
});

describe('a private sprint the person is not on', () => {
    beforeEach(() => {
        const parent = mockDb.seed(SCHEMA_TYPE.RULES, { key: 'project', name: 'Project', isParent: true, roles: [] });
        mockDb.seed(SCHEMA_TYPE.RULES, { key: 'project_sprint_create', name: 'Create lists', isParent: false, parentId: String(parent._id), roles: [{ key: 3, permission: true }] });
        Object.assign(list(NEXT), { private: true, AssigneeUserId: [OWNER] });
    });

    it('is passed over for a new next sprint', async () => {
        expect((await complete('next', INSIDER)).status).toBe(true);
        expect(sprintOf(1)).toBe(MADE);
    });

    it('cannot be named as the destination', async () => {
        expect(await complete(NEXT, INSIDER)).toMatchObject({ status: false, statusText: 'Sprint not found.' });
        expect(sprintOf(1)).toBe(RUNNING);
    });

    it('takes the work of someone who is on it', async () => {
        list(NEXT).AssigneeUserId = [INSIDER];
        expect((await complete('next', INSIDER)).status).toBe(true);
        expect(sprintOf(1)).toBe(NEXT);
    });

    it('is not named when it is the one still running', async () => {
        Object.assign(list(NEXT), { state: 'active', startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY) });
        Object.assign(list(RUNNING), { state: 'planned' });
        const start = async (as) => (await callRoute('POST /api/v2/sprints/start', { as, body: { sprintId: RUNNING } })).body.statusText;
        expect(await start(INSIDER)).toMatch(/^Another sprint is still running/);
        expect(await start(OWNER)).toMatch(/^"Sprint 2" is still running/);
    });
});

it('refuses an archived sprint picked by hand, and leaves the sprint running', async () => {
    list(NEXT).deletedStatusKey = 2;
    expect(await complete(NEXT)).toMatchObject({ status: false, statusText: 'That sprint is archived. Restore it first, or pick another.' });
    expect([sprintOf(1), list(RUNNING).state]).toEqual([RUNNING, 'active']);
});

it('makes a new backlog when the old one is archived', async () => {
    mockDb.seed(SPRINTS, { _id: BACKLOG, name: 'Backlog', projectId: P_OPEN, deletedStatusKey: 2, isBacklog: true });
    expect((await complete('backlog')).status).toBe(true);
    expect(sprintOf(1)).toBe(MADE);
});

it('shows both backlogs once the old one is restored', async () => {
    mockDb.seed(SPRINTS, { _id: BACKLOG, name: 'Backlog', projectId: P_OPEN, deletedStatusKey: 0, isBacklog: true });
    mockDb.seed(SPRINTS, { _id: MADE, name: 'Backlog', projectId: P_OPEN, deletedStatusKey: 0, isBacklog: true });
    const { data } = (await callRoute('GET /api/v2/sprints/planning', { as: OWNER, query: { projectId: P_OPEN } })).body;
    expect(data.backlog._id).toBe(BACKLOG);
    expect(data.sources.map((source) => source._id)).toContain(MADE);
});
