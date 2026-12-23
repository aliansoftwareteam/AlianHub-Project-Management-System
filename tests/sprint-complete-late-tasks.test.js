/* A task moved into a sprint while it is being completed follows the unfinished work instead of staying in the closed sprint. */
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
jest.mock('../Modules/Sprints/controller', () => ({}));
jest.mock('../Modules/Tasks/helpers/helper', () => ({ HandleHistory: jest.fn(async () => true) }));
jest.mock('../Modules/Tasks/helpers/task_class_Mongo', () => ({ taskMongo: { bulkMove: jest.fn() } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/accessWorld');
const { callRoute } = require('./fixtures/sprintRoutes');
const { taskMongo } = require('../Modules/Tasks/helpers/task_class_Mongo');

const { OWNER, P_OPEN, settle } = world;
const { seed, rows } = world.create(mockDb);
const { SPRINTS, TASKS } = SCHEMA_TYPE;
const id = (n) => `6d${String(n).padStart(22, '0')}`;
const RUNNING = id(1);
const NEXT = id(2);
const DAY = 86400000;

const task = (n, extra = {}) => mockDb.seed(TASKS, { _id: id(100 + n), TaskName: `T${n}`, ProjectID: P_OPEN, sprintId: RUNNING, isParentTask: true, deletedStatusKey: 0, statusType: 'default_active', points: 1, ...extra });
const sprintOf = (n) => String(rows(TASKS).find((row) => String(row._id) === id(100 + n)).sprintId);
const complete = () => callRoute('POST /api/v2/sprints/complete', { as: OWNER, body: { sprintId: RUNNING, incompleteDestination: 'next' } });

const real = mockDb.crud;
/* Drops task 9 into the sprint in the instant it closes. */
const lateTask = () => {
    let dropped = false;
    mockDb.crud = (companyId, q, method) => {
        if (!dropped && q.type === SPRINTS && JSON.stringify(q.data).includes('closeReport')) { dropped = true; task(9); }
        return real(companyId, q, method);
    };
};

beforeEach(() => {
    jest.clearAllMocks();
    seed();
    taskMongo.bulkMove.mockImplementation(async ({ taskIds, sprintObj }) => {
        rows(TASKS).filter((row) => taskIds.includes(String(row._id))).forEach((row) => { row.sprintId = sprintObj.id; });
        return { totals: { updated: taskIds.length, skipped: 0, errors: 0 } };
    });
    mockDb.seed(SPRINTS, { _id: RUNNING, name: 'Sprint 1', projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'active', startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY) });
    mockDb.seed(SPRINTS, { _id: NEXT, name: 'Sprint 2', projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'planned' });
    task(2, { statusType: 'close' });
});
afterEach(async () => { mockDb.crud = real; await settle(); });

it('sends it where the unfinished tasks went', async () => {
    task(1);
    lateTask();
    expect((await complete()).body.status).toBe(true);
    expect([sprintOf(1), sprintOf(9), sprintOf(2)]).toEqual([NEXT, NEXT, RUNNING]);
});

it('finds a place for it when everything else was finished', async () => {
    lateTask();
    expect((await complete()).body.status).toBe(true);
    expect([sprintOf(9), sprintOf(2)]).toEqual([NEXT, RUNNING]);
});

it('stays completed when the late task cannot be moved', async () => {
    lateTask();
    taskMongo.bulkMove.mockRejectedValue(new Error('no'));
    expect((await complete()).body.status).toBe(true);
    expect(rows(SPRINTS).find((row) => String(row._id) === RUNNING).state).toBe('closed');
});
