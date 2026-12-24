const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/taskListProjects', () => require('./fixtures/taskListRules').taskListHeldEverywhere());
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Modules/Audit/recorder', () => ({ recordAuditFromReq: jest.fn() }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const { epicCaller } = require('./fixtures/epicRoutes');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const MEMBER_ROLE = 3;
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();
const emitted = (module) => socketEmitter.emit.mock.calls.map(([, payload]) => payload).filter((payload) => payload.module === module);
const epicOf = async (task) => (await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{ _id: task._id }] }, 'findOne')).epicId;
const counts = async (epic) => {
    const row = await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }] }, 'findOne');
    return [row.taskCount, row.completedCount];
};

let project;
let other;
let sprint;
let privateList;

const seedEpic = (extra = {}) => mockDb.seed(SCHEMA_TYPE.EPICS, {
    _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, taskCount: 0, completedCount: 0, createdAt: new Date(), ...extra,
});
const seedTask = (extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName: 'Work', ProjectID: String(project._id), sprintId: String(sprint._id), statusType: 'active', isParentTask: true, deletedStatusKey: 0, AssigneeUserId: [], ...extra,
});
const assignMany = (taskIds, epicId, as = OWNER) => call('POST /api/v2/epics/assign-many', { body: { taskIds: taskIds.map((task) => String(task._id || task)), epicId }, as });

beforeEach(() => {
    myCache.flushAll();
    socketEmitter.emit.mockClear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: MEMBER, roleType: MEMBER_ROLE, status: 2, isDelete: false });
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: true, AssigneeUserId: [OWNER, MEMBER] });
    other = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Ops', isPrivateSpace: true, AssigneeUserId: [OWNER, MEMBER] });
    sprint = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
    privateList = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Board only', projectId: String(project._id), private: true, AssigneeUserId: [OWNER] });
});

describe('putting many tasks in an epic', () => {
    it('puts every task in the epic in one action, with one task event each', async () => {
        const epic = seedEpic();
        const tasks = Array.from({ length: 20 }, (_, at) => seedTask({ statusType: at < 5 ? 'close' : 'active' }));
        const res = await assignMany(tasks, String(epic._id));
        expect(res.body).toEqual({ status: true, statusText: 'Tasks added to epic.', data: { changed: 20 } });
        expect((await Promise.all(tasks.map(epicOf))).map(String)).toEqual(tasks.map(() => String(epic._id)));
        expect(emitted('task')).toHaveLength(20);
        expect(emitted('task')[0].updatedFields).toEqual({ epicId: String(epic._id) });
        expect(await counts(epic)).toEqual([20, 5]);
        expect(emitted('epics')).toEqual([expect.objectContaining({ data: { _id: String(epic._id), ProjectID: String(project._id) } })]);
    });

    it('moves tasks out of their old epics, whose counts drop, and tells each', async () => {
        const from = seedEpic({ name: 'Search', taskCount: 2, completedCount: 1 });
        const to = seedEpic();
        const tasks = [seedTask({ epicId: String(from._id), statusType: 'close' }), seedTask({ epicId: String(from._id) }), seedTask()];
        await assignMany(tasks, String(to._id));
        expect(await counts(from)).toEqual([0, 0]);
        expect(await counts(to)).toEqual([3, 1]);
        expect(emitted('epics').map((payload) => payload.data._id).sort()).toEqual([String(from._id), String(to._id)].sort());
    });

    it('takes tasks out of their epic when epicId is null', async () => {
        const epic = seedEpic({ taskCount: 2, completedCount: 0 });
        const tasks = [seedTask({ epicId: String(epic._id) }), seedTask({ epicId: String(epic._id) })];
        const res = await assignMany(tasks, null);
        expect(res.body).toEqual(expect.objectContaining({ status: true, data: { changed: 2 } }));
        expect(await Promise.all(tasks.map(epicOf))).toEqual([undefined, undefined]);
        expect(emitted('task')[0].updatedFields).toEqual({ epicId: null });
        expect(await counts(epic)).toEqual([0, 0]);
    });

    it('is idempotent: tasks already in the epic are left alone', async () => {
        const epic = seedEpic({ taskCount: 1, completedCount: 0 });
        const inside = seedTask({ epicId: String(epic._id) });
        const outside = seedTask();
        const res = await assignMany([inside, outside], String(epic._id));
        expect(res.body.data).toEqual({ changed: 1 });
        expect(emitted('task').map((payload) => String(payload.data._id))).toEqual([String(outside._id)]);
        expect(await counts(epic)).toEqual([2, 0]);
        socketEmitter.emit.mockClear();
        expect((await assignMany([inside, outside], String(epic._id))).body.data).toEqual({ changed: 0 });
        expect(emitted('task')).toEqual([]);
        expect(await counts(epic)).toEqual([2, 0]);
    });
});

describe('the stored counts', () => {
    it('come out right when the same request is sent several times at once', async () => {
        const epic = seedEpic();
        const tasks = Array.from({ length: 12 }, () => seedTask());
        await Promise.all(Array.from({ length: 6 }, () => assignMany(tasks, String(epic._id))));
        expect(await counts(epic)).toEqual([12, 0]);
    });

    it('are not left at a count read before another request moved a task', async () => {
        const epic = seedEpic();
        const db = mockDb;
        let moved = false;
        mockDb = { ...db, crud: async (companyId, query, op) => {
            if (query.type === SCHEMA_TYPE.EPICS && op === 'findOneAndUpdate' && !moved) {
                moved = true;
                seedTask({ epicId: String(epic._id) });
            }
            return db.crud(companyId, query, op);
        } };
        await assignMany([seedTask()], String(epic._id));
        expect(await counts(epic)).toEqual([2, 0]);
    });

    it('come out right when overlapping requests send the tasks to different epics', async () => {
        const one = seedEpic();
        const two = seedEpic({ name: 'Search' });
        const tasks = Array.from({ length: 4 }, () => seedTask());
        await Promise.all([assignMany(tasks, String(one._id)), assignMany(tasks, String(two._id))]);
        const held = (await Promise.all(tasks.map(epicOf))).map(String);
        expect((await counts(one))[0]).toBe(held.filter((id) => id === String(one._id)).length);
        expect((await counts(two))[0]).toBe(held.filter((id) => id === String(two._id)).length);
    });
});

describe('refusals', () => {
    it('refuses a request that names no epicId instead of emptying the epics', async () => {
        const epic = seedEpic({ taskCount: 1 });
        const task = seedTask({ epicId: String(epic._id) });
        const res = await call('POST /api/v2/epics/assign-many', { body: { taskIds: [String(task._id)] } });
        expect(res.statusCode).toBe(400);
        expect(String(await epicOf(task))).toBe(String(epic._id));
    });

    it('reads an id written twice, in either case, as one task', async () => {
        const id = String(seedTask()._id);
        expect((await assignMany([id, id.toUpperCase()], String(seedEpic()._id))).body.data).toEqual({ changed: 1 });
    });

    it('refuses tasks of different projects and changes none of them', async () => {
        const epic = seedEpic();
        const here = seedTask();
        const there = seedTask({ ProjectID: String(other._id) });
        const res = await assignMany([here, there], String(epic._id));
        expect([res.statusCode, res.body.statusText]).toEqual([400, 'The tasks are in different projects.']);
        expect(await epicOf(here)).toBeUndefined();
        const removing = await assignMany([here, there], null);
        expect(removing.statusCode).toBe(400);
    });

    it('refuses an epic of another project', async () => {
        const epic = seedEpic({ ProjectID: String(other._id) });
        const res = await assignMany([seedTask()], String(epic._id));
        expect([res.statusCode, res.body.statusText]).toEqual([400, 'The task and the epic are in different projects.']);
    });

    it('refuses 201 tasks before reading any of them', async () => {
        const read = jest.spyOn(mockDb, 'crud');
        const res = await assignMany(Array.from({ length: 201 }, oid), String(seedEpic()._id));
        expect([res.statusCode, res.body.statusText]).toEqual([400, 'At most 200 tasks at once.']);
        expect(read).not.toHaveBeenCalled();
    });

    it.each([
        ['no task', []],
        ['a bad task id', ['nope']],
    ])('answers 400 for %s', async (_, taskIds) => {
        const res = await call('POST /api/v2/epics/assign-many', { body: { taskIds, epicId: String(seedEpic()._id) } });
        expect(res.statusCode).toBe(400);
    });

    it('answers 404 when one task cannot be read by the caller, and changes none', async () => {
        const epic = seedEpic();
        const open = seedTask();
        const hidden = seedTask({ sprintId: String(privateList._id) });
        const res = await assignMany([open, hidden], String(epic._id), MEMBER);
        expect(res.statusCode).toBe(404);
        expect(await epicOf(open)).toBeUndefined();
        expect((await assignMany([open], String(epic._id), MEMBER)).statusCode).not.toBe(404);
    });

    it('answers 404 for a task in the trash', async () => {
        const res = await assignMany([seedTask({ deletedStatusKey: 1 })], String(seedEpic()._id));
        expect(res.statusCode).toBe(404);
    });

    it('answers 409 for an archived epic', async () => {
        const epic = seedEpic({ status: 'done', deletedStatusKey: 2 });
        const res = await assignMany([seedTask()], String(epic._id));
        expect([res.statusCode, res.body.statusText]).toEqual([409, 'This epic is archived.']);
    });
});
