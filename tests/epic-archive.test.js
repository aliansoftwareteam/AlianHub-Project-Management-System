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
const { recordAuditFromReq } = require('../Modules/Audit/recorder');
const { epicCaller } = require('./fixtures/epicRoutes');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();
const epicsAnnounced = () => socketEmitter.emit.mock.calls.map(([, payload]) => payload).filter((payload) => payload.module === 'epics');
const audited = () => recordAuditFromReq.mock.calls.map(([, entry]) => entry.action);
const stored = (id) => mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: id }] }, 'findOne');

let project;
let sprint;

const seedEpic = (extra = {}) => mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'done', deletedStatusKey: 0, createdAt: new Date(), ...extra });
const seedTask = (extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName: 'Work', ProjectID: String(project._id), sprintId: String(sprint._id), statusType: 'active', isParentTask: true, deletedStatusKey: 0, AssigneeUserId: [], ...extra,
});
const archive = (epic) => call('POST /api/v2/epics/:id/archive', { params: { id: String(epic._id) } });
const restore = (epic) => call('POST /api/v2/epics/:id/restore', { params: { id: String(epic._id) } });
const listed = async (query = {}) => (await call('GET /api/v2/epics', { query: { projectId: String(project._id), ...query } })).body.data.map((row) => row.name);

beforeEach(() => {
    myCache.flushAll();
    socketEmitter.emit.mockClear();
    recordAuditFromReq.mockClear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: false, AssigneeUserId: [OWNER] });
    sprint = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
});

describe('archiving an epic', () => {
    it.each(['done', 'cancelled'])('takes a %s epic, tells the project and records who did it', async (status) => {
        const epic = seedEpic({ status });
        const res = await archive(epic);
        expect(res.body).toEqual(expect.objectContaining({ status: true, data: expect.objectContaining({ deletedStatusKey: 2 }) }));
        const row = await stored(epic._id);
        expect(row).toEqual(expect.objectContaining({ deletedStatusKey: 2, archivedBy: OWNER, archivedAt: expect.any(Date), status }));
        expect(epicsAnnounced()).toEqual([expect.objectContaining({ type: 'update', data: { _id: String(epic._id), ProjectID: String(project._id) } })]);
        expect(audited()).toEqual(['epic.archived']);
    });

    it.each(['open', 'in_progress'])('refuses an %s epic with 409 and changes nothing', async (status) => {
        const epic = seedEpic({ status });
        const res = await archive(epic);
        expect([res.statusCode, res.body.statusText]).toEqual([409, 'Only a done or cancelled epic can be archived.']);
        expect((await stored(epic._id)).deletedStatusKey).toBe(0);
        expect(epicsAnnounced()).toEqual([]);
        expect(audited()).toEqual([]);
    });

    const beforeTheWrite = (change) => {
        const crud = mockDb.crud;
        mockDb.crud = async (companyId, query, method) => {
            if (method === 'findOneAndUpdate' && query.type === SCHEMA_TYPE.EPICS) {
                mockDb.crud = crud;
                await change();
            }
            return crud(companyId, query, method);
        };
    };

    it('refuses an epic reopened between the check and the write', async () => {
        const epic = seedEpic({ status: 'done' });
        beforeTheWrite(() => mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { status: 'open' } }] }, 'updateOne'));
        const res = await archive(epic);
        expect([res.statusCode, res.body.statusText]).toEqual([409, 'Only a done or cancelled epic can be archived.']);
        expect(await stored(epic._id)).toEqual(expect.objectContaining({ deletedStatusKey: 0, status: 'open' }));
        expect(audited()).toEqual([]);
    });

    it('answers as done when someone else archived it between the check and the write', async () => {
        const epic = seedEpic({ status: 'done' });
        beforeTheWrite(() => mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 2 } }] }, 'updateOne'));
        const res = await archive(epic);
        expect([res.statusCode, res.body.status, res.body.data.deletedStatusKey]).toEqual([200, true, 2]);
        expect(audited()).toEqual([]);
    });

    it('leaves its tasks in it', async () => {
        const epic = seedEpic();
        const task = seedTask({ epicId: String(epic._id) });
        await archive(epic);
        const row = await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{ _id: task._id }] }, 'findOne');
        expect(String(row.epicId)).toBe(String(epic._id));
    });

    it('a second time changes nothing and records nothing more', async () => {
        const epic = seedEpic();
        await archive(epic);
        const again = await archive(epic);
        expect(again.body.status).toBe(true);
        expect(audited()).toEqual(['epic.archived']);
    });

    it('answers 404 for a deleted epic', async () => {
        const epic = seedEpic({ deletedStatusKey: 1 });
        expect((await archive(epic)).statusCode).toBe(404);
    });
});

describe('an archived epic', () => {
    let epic;
    beforeEach(() => { epic = seedEpic({ deletedStatusKey: 2, archivedAt: new Date(), archivedBy: OWNER }); });

    it('cannot be changed', async () => {
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { name: 'Renamed', status: 'open' } });
        expect([res.statusCode, res.body.statusText]).toEqual([409, 'This epic is archived.']);
        expect((await stored(epic._id)).name).toBe('Checkout');
        expect(epicsAnnounced()).toEqual([]);
    });

    it('takes no task', async () => {
        const task = seedTask();
        const res = await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: String(epic._id) } });
        expect([res.statusCode, res.body.statusText]).toEqual([409, 'This epic is archived.']);
        const row = await mockDb.crud(C, { type: SCHEMA_TYPE.TASKS, data: [{ _id: task._id }] }, 'findOne');
        expect(row.epicId).toBeUndefined();
    });

    it('lets one of its tasks leave', async () => {
        const task = seedTask({ epicId: String(epic._id) });
        const res = await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: null } });
        expect(res.body.status).toBe(true);
    });

    it('is left out of the list and shown with archived=1', async () => {
        seedEpic({ name: 'Search', status: 'open' });
        expect(await listed()).toEqual(['Search']);
        expect(await listed({ archived: '1' })).toEqual(['Checkout']);
    });

    it('is restored with the status it had, and the restore is recorded', async () => {
        const res = await restore(epic);
        expect(res.body.status).toBe(true);
        const row = await stored(epic._id);
        expect([row.deletedStatusKey, row.status, row.archivedAt, row.archivedBy]).toEqual([0, 'done', undefined, undefined]);
        expect(await listed()).toEqual(['Checkout']);
        expect(epicsAnnounced()).toHaveLength(1);
        expect(audited()).toEqual(['epic.restored']);
    });

    it('can still be deleted, and the delete is recorded', async () => {
        const res = await call('DELETE /api/v2/epics/:id', { params: { id: String(epic._id) } });
        expect(res.body.status).toBe(true);
        expect((await stored(epic._id)).deletedStatusKey).toBe(1);
        expect(audited()).toEqual(['epic.deleted']);
    });
});

describe('the cancelled status', () => {
    it('can be set, and then the epic can be archived', async () => {
        const epic = seedEpic({ status: 'open' });
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { status: 'cancelled' } });
        expect(res.body.data.status).toBe('cancelled');
        expect((await archive(epic)).body.status).toBe(true);
    });
});

describe('refusals carry the codes of the API contract', () => {
    const put = (epic, body) => call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body });

    it.each([
        ['a bad status', { status: 'archived' }],
        ['a bad colour', { color: 'red' }],
        ['an empty name', { name: ' ' }],
        ['dates in the wrong order', { startDate: '2026-12-20', dueDate: '2026-12-01' }],
        ['nothing to change', {}],
    ])('answers 400 for %s', async (_, body) => {
        const res = await put(seedEpic({ status: 'open' }), body);
        expect([res.statusCode, res.body.status]).toEqual([400, false]);
    });

    it('answers 404 when the epic or the task to assign is missing', async () => {
        const task = seedTask();
        const noEpic = await call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: oid() } });
        expect([noEpic.statusCode, noEpic.body.statusText]).toEqual([404, 'Epic not found.']);
        const noTask = await call('POST /api/v2/epics/assign', { body: { taskId: oid(), epicId: String(seedEpic({ status: 'open' })._id) } });
        expect(noTask.statusCode).toBe(404);
    });
});

describe('the other routes refuse with the contract codes too', () => {
    it('answers 400 for a create without a name or with dates in the wrong order', async () => {
        const noName = await call('POST /api/v2/epics', { body: { name: ' ', projectId: String(project._id) } });
        const badDates = await call('POST /api/v2/epics', { body: { name: 'Late', projectId: String(project._id), startDate: '2026-12-20', dueDate: '2026-12-01' } });
        expect([noName.statusCode, badDates.statusCode]).toEqual([400, 400]);
    });

    it('answers 400 for a bad id and 404 for a missing epic on recount and delete', async () => {
        const id = { params: { id: 'nope' } };
        expect((await call('POST /api/v2/epics/:id/recount', id)).statusCode).toBe(400);
        expect((await call('DELETE /api/v2/epics/:id', id)).statusCode).toBe(400);
        const missing = { params: { id: oid() } };
        expect((await call('POST /api/v2/epics/:id/recount', missing)).statusCode).toBe(404);
        expect((await call('DELETE /api/v2/epics/:id', missing)).statusCode).toBe(404);
    });

    it('answers 500, not a 200 refusal, when the database fails', async () => {
        const epic = seedEpic({ status: 'open' });
        const crud = mockDb.crud;
        mockDb.crud = (companyId, query, method) => (method === 'findOneAndUpdate' ? Promise.reject(new Error('db down')) : crud(companyId, query, method));
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { name: 'Renamed' } });
        expect([res.statusCode, res.body.status]).toEqual([500, false]);
    });
});
