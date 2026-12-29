/* The order of the planning screen: where a drop puts a task, when a section is numbered again, and who may change it. */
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

const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const world = require('./fixtures/accessWorld');
const { callRoute } = require('./fixtures/sprintRoutes');
const { STEP, reorder, placesFor } = require('../Modules/Sprints/helpers/planOrder');

const { OWNER, INSIDER, OUTSIDER, GUEST, P_OPEN, settle } = world;
const { seed, rows, setRule } = world.create(mockDb);
const { SPRINTS, TASKS } = SCHEMA_TYPE;

const RANK = 'POST /api/v2/sprints/planning/rank';
const id = (n) => `6f${String(n).padStart(22, '0')}`;
const LIST = id(1);
const OTHER = id(2);

const task = (n, extra = {}) => mockDb.seed(TASKS, { _id: id(100 + n), TaskName: `T${n}`, ProjectID: P_OPEN, sprintId: LIST, isParentTask: true, deletedStatusKey: 0, statusType: 'default_active', ...extra });
const t = (n) => id(100 + n);
const rank = (body, as = OWNER, caller = {}) => callRoute(RANK, { as, body: { sprintId: LIST, ...body }, caller });
const order = async () => (await callRoute('GET /api/v2/sprints/planning/tasks', { as: OWNER, query: { sprintId: LIST } })).body.data.items.map((row) => row.TaskName);

beforeEach(() => {
    jest.clearAllMocks();
    seed();
    mockDb.seed(SPRINTS, { _id: LIST, name: 'Backlog', projectId: P_OPEN, deletedStatusKey: 0, isBacklog: true });
    mockDb.seed(SPRINTS, { _id: OTHER, name: 'Other', projectId: P_OPEN, deletedStatusKey: 0 });
    [1, 2, 3, 4].forEach((n) => task(n));
});
afterEach(settle);

describe('where a task goes', () => {
    const list = (...places) => places.map((planIndex, i) => ({ _id: `t${i}`, ...(planIndex === null ? {} : { planIndex }) }));
    const put = (row, ids, anchor) => { const { order: now, at } = reorder(row, ids, anchor); return placesFor(now, at, ids.length); };

    it('takes the middle of its two neighbours and writes nothing else', () => {
        expect(put(list(100, 200, 300), ['t2'], { beforeId: 't1' })).toEqual([{ _id: 't2', planIndex: 150 }]);
        expect(put(list(100, 400, 700, 800), ['t2', 't3'], { afterId: 't0' })).toEqual([{ _id: 't2', planIndex: 200 }, { _id: 't3', planIndex: 300 }]);
    });

    it('goes a step before the first or after the last', () => {
        expect(put(list(100, 200), ['t1'], { beforeId: 't0' })).toEqual([{ _id: 't1', planIndex: 100 - STEP }]);
        expect(put(list(100, 200), ['t0'])).toEqual([{ _id: 't0', planIndex: 200 + STEP }]);
    });

    it('numbers the whole section again when there is no room, or a task above has no place', () => {
        const all = [{ _id: 't0', planIndex: STEP }, { _id: 't2', planIndex: STEP * 2 }, { _id: 't1', planIndex: STEP * 3 }];
        expect(put(list(100, 101, 300), ['t2'], { beforeId: 't1' })).toEqual(all);
        expect(put(list(null, null, null), ['t2'], { beforeId: 't1' })).toEqual(all);
    });

    it('is nowhere for a task or a neighbour the section does not hold, or a task beside itself', () => {
        expect(reorder(list(1, 2), ['x'])).toBeNull();
        expect(reorder(list(1, 2), ['t0'], { beforeId: 'x' })).toBeNull();
        expect(reorder(list(1, 2), ['t0'], { afterId: 't0' })).toBeNull();
    });
});

describe('POST /api/v2/sprints/planning/rank', () => {
    it('numbers a section once, then writes only the task that moved', async () => {
        const first = await rank({ taskIds: [t(4)], beforeId: t(1) }, INSIDER);
        expect(first.body).toMatchObject({ status: true, data: [{ _id: t(4), planIndex: STEP }] });
        expect(await order()).toEqual(['T4', 'T1', 'T2', 'T3']);

        const before = Object.fromEntries(rows(TASKS).map((row) => [row._id, row.planIndex]));
        await rank({ taskIds: [t(3)], afterId: t(4) }, INSIDER);
        expect(await order()).toEqual(['T4', 'T3', 'T1', 'T2']);
        [t(1), t(2), t(4)].forEach((other) => expect(rows(TASKS).find((row) => row._id === other).planIndex).toBe(before[other]));
    });

    it('keeps several tasks together in the order given, and puts them last without a neighbour', async () => {
        await rank({ taskIds: [t(3), t(1)] });
        expect(await order()).toEqual(['T2', 'T4', 'T3', 'T1']);
    });

    it('is right after 60 drops into the same gap', async () => {
        await rank({ taskIds: [t(1)], beforeId: t(2) });
        for (let i = 0; i < 60; i += 1) await rank({ taskIds: [t(i % 2 ? 3 : 4)], afterId: t(1) }); // eslint-disable-line no-await-in-loop
        expect(await order()).toEqual(['T1', 'T3', 'T4', 'T2']);
        expect(new Set(rows(TASKS).filter((row) => row.sprintId === LIST).map((row) => row.planIndex)).size).toBe(4);
    });

    it('tells the people with the project open', async () => {
        await rank({ taskIds: [t(1)] });
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', expect.objectContaining({ module: 'sprints', data: { _id: LIST } }));
    });

    it('refuses a task or a neighbour of another list, and writes nothing', async () => {
        task(9, { sprintId: OTHER });
        const gone = { statusCode: 400, body: { status: false, statusText: 'That task is no longer in this list.' } };
        expect(await rank({ taskIds: [t(9)] })).toMatchObject(gone);
        expect(await rank({ taskIds: [t(1)], beforeId: t(9) })).toMatchObject(gone);
        expect(rows(TASKS).some((row) => 'planIndex' in row)).toBe(false);
    });

    it.each([[{ taskIds: [] }], [{ taskIds: 'x' }], [{ taskIds: ['x'] }], [{ taskIds: [t(1)], beforeId: 'x' }], [{ sprintId: 'x', taskIds: [t(1)] }]])('answers 400 to %j', async (body) => {
        expect((await rank(body)).statusCode).toBe(400);
    });

    it('puts tasks back at the numbers Undo names, only in this list', async () => {
        await rank({ taskIds: [t(4)] });
        const { planIndex } = rows(TASKS).find((row) => row._id === t(2));
        rows(TASKS).find((row) => row._id === t(2)).planIndex = null;
        expect(await order()).toEqual(['T1', 'T3', 'T4', 'T2']);
        task(9, { sprintId: OTHER });
        expect((await rank({ places: [{ _id: t(2), planIndex }, { _id: t(9), planIndex: 5 }] })).body.status).toBe(true);
        expect(await order()).toEqual(['T1', 'T2', 'T3', 'T4']);
        expect('planIndex' in rows(TASKS).find((row) => row._id === t(9))).toBe(false);
    });

    it.each([[[]], ['x'], [null], [[{ _id: 'x', planIndex: 1 }]], [[{ _id: t(1), planIndex: { $gt: 0 } }]], [[null]]])('answers 400 to the places %j', async (places) => {
        expect((await rank({ places })).statusCode).toBe(400);
    });

    it('refuses a completed sprint', async () => {
        Object.assign(rows(SPRINTS).find((row) => row._id === LIST), { isBacklog: false, isScrum: true, state: 'closed' });
        expect((await rank({ taskIds: [t(1)] })).statusCode).toBe(409);
    });

    it('is not for someone who may not move tasks, nor for a private list they are not on', async () => {
        setRule('task_move', false);
        expect((await rank({ taskIds: [t(1)] }, GUEST)).statusCode).toBe(403);
        setRule('task_move', true);
        Object.assign(rows(SPRINTS).find((row) => row._id === LIST), { private: true, AssigneeUserId: [INSIDER] });
        expect((await rank({ taskIds: [t(1)] }, OUTSIDER)).statusCode).toBe(404);
    });

    it('is never an agent\'s', async () => {
        const agent = { apiToken: { _id: id(900), kind: 'agent', name: 'Claude', userId: OWNER, scopes: ['read', 'write'] } };
        const refused = await rank({ taskIds: [t(1)] }, OWNER, agent);
        expect(refused.statusCode).toBe(403);
        expect(rows(TASKS).some((row) => 'planIndex' in row)).toBe(false);
    });
});
