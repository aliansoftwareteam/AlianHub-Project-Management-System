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

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';

const oid = () => new mongoose.Types.ObjectId().toString();

const routesOf = (modulePath) => {
    const table = {};
    const register = (method) => (path, ...handlers) => { table[`${method} ${path}`] = handlers; };
    require(modulePath).init({ get: register('GET'), post: register('POST'), put: register('PUT'), patch: register('PATCH'), delete: register('DELETE'), use: register('USE') });
    return table;
};

const response = () => {
    const res = { statusCode: 200, body: undefined };
    res.status = jest.fn((code) => { res.statusCode = code; return res; });
    res.json = jest.fn((body) => { res.body = body; return res; });
    res.send = res.json;
    return res;
};

const call = async (path, { body = {}, params = {} } = {}) => {
    const res = response();
    for (const handler of routesOf('../Modules/Epics/routes')[path]) {
        let advanced = false;
        await handler({ uid: OWNER, params, body, query: {}, headers: { companyid: C } }, res, () => { advanced = true; });
        if (!advanced) break;
    }
    return res;
};

const emitted = (module) => socketEmitter.emit.mock.calls.map(([, payload]) => payload).filter((payload) => payload.module === module);

let project;
let otherProject;
let epic;
let sprint;

const seedTask = (projectId, extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName: 'Work', ProjectID: String(projectId), sprintId: String(sprint._id), statusType: 'active', isParentTask: true, deletedStatusKey: 0, AssigneeUserId: [], ...extra,
});

beforeEach(() => {
    myCache.flushAll();
    socketEmitter.emit.mockClear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: false, AssigneeUserId: [OWNER] });
    otherProject = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Billing', isPrivateSpace: false, AssigneeUserId: [OWNER] });
    sprint = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
    epic = mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, createdAt: new Date() });
});

describe('every epic write tells the project', () => {
    const expectAnnounced = (type) => {
        expect(emitted('epics')).toEqual([expect.objectContaining({ type, module: 'epics', companyId: C, data: expect.objectContaining({ ProjectID: String(project._id) }) })]);
    };

    it('on create', async () => {
        const res = await call('POST /api/v2/epics', { body: { name: 'Search', projectId: String(project._id) } });
        expect(res.body.status).toBe(true);
        expectAnnounced('insert');
    });

    it('on update', async () => {
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { name: 'Checkout v2' } });
        expect(res.body.status).toBe(true);
        expectAnnounced('update');
    });

    it('on recount', async () => {
        const res = await call('POST /api/v2/epics/:id/recount', { params: { id: String(epic._id) } });
        expect(res.body.status).toBe(true);
        expectAnnounced('update');
    });

    it('on assign and on removal from the epic', async () => {
        const task = seedTask(project._id);
        await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: String(epic._id) } });
        await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: null } });
        expect(emitted('epics')).toHaveLength(2);
        emitted('epics').forEach((payload) => expect(payload.data.ProjectID).toBe(String(project._id)));
    });

    it('sends the epic id and project alone, not its name', async () => {
        await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { name: 'Secret merger' } });
        expect(JSON.stringify(emitted('epics'))).not.toContain('Secret merger');
    });

    it.each([
        ['a colour that is not #rrggbb', { color: 'red;background:url(x)' }],
        ['a name longer than 120 characters', { name: 'x'.repeat(121) }],
        ['an empty name', { name: '   ' }],
    ])('refuses an update with %s', async (_what, body) => {
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body });
        expect(res.body.status).toBe(false);
        const stored = await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }] }, 'findOne');
        expect(stored.name).toBe('Checkout');
        expect(stored.color).toBeUndefined();
    });

    it('not when the write is refused', async () => {
        await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { status: 'nonsense' } });
        expect(emitted('epics')).toEqual([]);
    });
});

describe('editing one date of an epic that has both', () => {
    let dated;
    beforeEach(() => {
        dated = mockDb.seed(SCHEMA_TYPE.EPICS, {
            _id: oid(), name: 'Audit', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0,
            startDate: new Date('2026-03-01'), dueDate: new Date('2026-03-31'), createdAt: new Date(),
        });
    });
    const put = (body) => call('PUT /api/v2/epics/:id', { params: { id: String(dated._id) }, body });
    const stored = () => mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: dated._id }] }, 'findOne');

    it('refuses a start after the stored due', async () => {
        const res = await put({ startDate: '2026-04-15' });
        expect(res.body).toEqual(expect.objectContaining({ status: false, statusText: 'startDate must be on or before dueDate.' }));
        expect((await stored()).startDate).toEqual(new Date('2026-03-01'));
        expect(emitted('epics')).toEqual([]);
    });

    it('refuses a due before the stored start', async () => {
        const res = await put({ dueDate: '2026-02-01' });
        expect(res.body.status).toBe(false);
        expect((await stored()).dueDate).toEqual(new Date('2026-03-31'));
    });

    it('takes a date that fits the stored one, and clearing one date is always allowed', async () => {
        expect((await put({ dueDate: '2026-04-30' })).body.status).toBe(true);
        expect((await stored()).dueDate).toEqual(new Date('2026-04-30'));
        expect((await put({ dueDate: null })).body.status).toBe(true);
        expect((await put({ startDate: '2026-06-01' })).body.status).toBe(true);
    });
});

describe('a deleted epic', () => {
    it('cannot be edited, and nobody is told', async () => {
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 1 } }] }, 'updateOne');
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { name: 'Back from the dead' } });
        expect(res.body).toEqual(expect.objectContaining({ status: false, statusText: 'Epic not found.' }));
        const row = await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }] }, 'findOne');
        expect(row.name).toBe('Checkout');
        expect(emitted('epics')).toEqual([]);
    });
});

describe('deleting an epic', () => {
    it('unlinks its tasks, tells open boards about each one and says how many it released', async () => {
        const first = seedTask(project._id, { epicId: String(epic._id) });
        const second = seedTask(project._id, { epicId: String(epic._id) });
        seedTask(project._id);
        const res = await call('DELETE /api/v2/epics/:id', { params: { id: String(epic._id) } });
        expect(res.body).toEqual(expect.objectContaining({ status: true, data: { released: 2 } }));
        const taskEvents = emitted('task');
        expect(taskEvents.map((payload) => String(payload.data._id)).sort()).toEqual([String(first._id), String(second._id)].sort());
        taskEvents.forEach((payload) => expect(payload.updatedFields).toEqual({ epicId: null }));
        expect(emitted('epics')).toEqual([expect.objectContaining({ type: 'update', data: { _id: String(epic._id), ProjectID: String(project._id) } })]);
        const tasks = await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{}] }, 'find');
        tasks.forEach((task) => expect(task.epicId).toBeUndefined());
        expect(tasks).toHaveLength(3);
        const stored = await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }] }, 'findOne');
        expect(stored.deletedStatusKey).toBe(1);
    });

    it('unlinks a trashed task too, without telling boards about it', async () => {
        const trashed = seedTask(project._id, { epicId: String(epic._id), deletedStatusKey: 1 });
        const res = await call('DELETE /api/v2/epics/:id', { params: { id: String(epic._id) } });
        expect(res.body.data).toEqual({ released: 0 });
        expect(emitted('task')).toEqual([]);
        const stored = await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{ _id: trashed._id }] }, 'findOne');
        expect(stored.epicId).toBeUndefined();
    });

    it('answers 404 for an epic already deleted, and tells nobody', async () => {
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 1 } }] }, 'updateOne');
        const res = await call('DELETE /api/v2/epics/:id', { params: { id: String(epic._id) } });
        expect(res.statusCode).toBe(404);
        expect(emitted('epics')).toEqual([]);
    });
});

describe('assigning a task to an epic', () => {
    it('is refused when the task is in another project', async () => {
        const task = seedTask(otherProject._id);
        const res = await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: String(epic._id) } });
        expect(res.statusCode).toBe(400);
        expect(res.body).toEqual({ status: false, statusText: 'The task and the epic are in different projects.' });
        const stored = await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{ _id: task._id }] }, 'findOne');
        expect(stored.epicId).toBeUndefined();
        expect(socketEmitter.emit).not.toHaveBeenCalled();
    });

    it('works for a task of the epic\'s own project', async () => {
        const task = seedTask(project._id);
        const res = await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: String(epic._id) } });
        expect(res.body.status).toBe(true);
        const stored = await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{ _id: task._id }] }, 'findOne');
        expect(String(stored.epicId)).toBe(String(epic._id));
    });
});
