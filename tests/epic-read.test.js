const fakeMongo = require('./fixtures/fakeMongo');

let mockDbs;
const mockDbOf = (companyId) => {
    if (!mockDbs[companyId]) mockDbs[companyId] = fakeMongo.create();
    return mockDbs[companyId];
};
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, ...rest) => mockDbOf(String(companyId)).crud(companyId, ...rest),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/taskListProjects', () => require('./fixtures/taskListRules').taskListHeldEverywhere());
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { epicCaller } = require('./fixtures/epicRoutes');

const C = 'c00000000000000000000001';
const OTHER_COMPANY = 'c00000000000000000000002';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const OUTSIDER = 'a00000000000000000000004';
const MEMBER_ROLE = 3;
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();

let db;
let project;
let sprint;
let epic;

beforeEach(() => {
    myCache.flushAll();
    mockDbs = {};
    db = mockDbOf(C);
    db.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    [MEMBER, OUTSIDER].forEach((userId) => db.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType: MEMBER_ROLE, status: 2, isDelete: false }));
    project = db.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: true, AssigneeUserId: [OWNER, MEMBER] });
    sprint = db.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
    epic = db.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, taskCount: 9, completedCount: 9, createdAt: new Date() });
    ['close', 'active'].forEach((statusType) => db.seed(SCHEMA_TYPE.TASKS, {
        _id: oid(), TaskName: 'Work', ProjectID: String(project._id), sprintId: String(sprint._id), epicId: String(epic._id), statusType, isParentTask: true, deletedStatusKey: 0, AssigneeUserId: [],
    }));
});

const getOne = (options) => call('GET /api/v2/epics/:id', { params: { id: String(epic._id) }, ...options });

describe('reading one epic', () => {
    it('answers with the epic and counts from its tasks, not the stored ones', async () => {
        const res = await getOne({ as: MEMBER });
        expect(res.body).toEqual(expect.objectContaining({ status: true, data: expect.objectContaining({ name: 'Checkout', taskCount: 2, completedCount: 1 }) }));
    });

    it('reads an archived epic too', async () => {
        await db.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 2 } }] }, 'updateOne');
        expect((await getOne()).body.data.deletedStatusKey).toBe(2);
    });

    it('answers 404 for a deleted epic', async () => {
        await db.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 1 } }] }, 'updateOne');
        expect((await getOne()).statusCode).toBe(404);
    });

    it('answers 404 to another company', async () => {
        const res = await getOne({ company: OTHER_COMPANY });
        expect([res.statusCode, res.body.status]).toEqual([404, false]);
    });

    it('answers someone who cannot open the project exactly as for a missing epic', async () => {
        const hidden = await getOne({ as: OUTSIDER });
        const missing = await call('GET /api/v2/epics/:id', { params: { id: 'a0000000000000000000ffff' } });
        expect([hidden.statusCode, hidden.body.status, hidden.body.statusText]).toEqual([404, false, 'Epic not found.']);
        expect(hidden.body.statusText).toBe(missing.body.statusText);
        expect(hidden.body.data).toBeUndefined();
    });

    it.each([
        ['PUT /api/v2/epics/:id', { name: 'Mine' }],
        ['DELETE /api/v2/epics/:id', undefined],
        ['POST /api/v2/epics/:id/archive', undefined],
        ['POST /api/v2/epics/:id/restore', undefined],
        ['POST /api/v2/epics/:id/recount', undefined],
    ])('names the epic, not the project, on %s by someone who cannot open it, and changes nothing', async (route, body) => {
        const res = await call(route, { as: OUTSIDER, params: { id: String(epic._id) }, ...(body ? { body } : {}) });
        expect([res.statusCode, res.body.statusText]).toEqual([404, 'Epic not found.']);
        const [stored] = await db.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }] }, 'find');
        expect([stored.name, stored.deletedStatusKey]).toEqual(['Checkout', 0]);
    });

    it('keeps "Project not found." where a route names a project, not an epic', async () => {
        const list = await call('GET /api/v2/epics', { as: OUTSIDER, query: { projectId: String(project._id) } });
        const create = await call('POST /api/v2/epics', { as: OUTSIDER, body: { name: 'Mine', projectId: String(project._id) } });
        expect([list.statusCode, list.body.statusText, create.statusCode, create.body.statusText]).toEqual([404, 'Project not found.', 404, 'Project not found.']);
    });

    it('answers 400 for an id that is not one', async () => {
        expect((await call('GET /api/v2/epics/:id', { params: { id: 'nope' } })).statusCode).toBe(400);
    });
});

describe('the order of the epic list', () => {
    const names = async () => (await call('GET /api/v2/epics', { query: { projectId: String(project._id) } })).body.data.map((row) => row.name);
    const create = (name) => call('POST /api/v2/epics', { body: { name, projectId: String(project._id) } });

    it('puts a new epic on top, ahead of ones stored before the manual order', async () => {
        await create('Search');
        await create('Billing');
        expect(await names()).toEqual(['Billing', 'Search', 'Checkout']);
    });

    it('follows sortIndex, then age', async () => {
        db.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Late', ProjectID: String(project._id), deletedStatusKey: 0, sortIndex: 5, createdAt: new Date() });
        db.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Early', ProjectID: String(project._id), deletedStatusKey: 0, sortIndex: -5, createdAt: new Date() });
        expect(await names()).toEqual(['Early', 'Late', 'Checkout']);
    });

    it('is changed by a PUT of sortIndex', async () => {
        const search = (await create('Search')).body.data;
        await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { sortIndex: search.sortIndex - 1 } });
        expect(await names()).toEqual(['Checkout', 'Search']);
    });

    it('refuses a sortIndex that is not a number', async () => {
        const res = await call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body: { sortIndex: '1; drop' } });
        expect(res.statusCode).toBe(400);
    });
});
