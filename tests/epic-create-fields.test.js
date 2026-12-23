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
const { epicCaller } = require('./fixtures/epicRoutes');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();

let project;
const create = (body) => call('POST /api/v2/epics', { body: { name: 'Checkout', projectId: String(project._id), ...body } });

beforeEach(() => {
    myCache.flushAll();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: false, AssigneeUserId: [OWNER] });
});

describe('creating an epic with a summary and a place', () => {
    it('stores the description as given', async () => {
        const res = await create({ description: 'Pay with <b>one</b> click' });
        expect(res.body.data.description).toBe('Pay with <b>one</b> click');
    });

    it('stores the sortIndex it is given instead of the top of the list', async () => {
        mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'First', ProjectID: String(project._id), sortIndex: 1000, deletedStatusKey: 0 });
        expect((await create({ sortIndex: 1500 })).body.data.sortIndex).toBe(1500);
        expect((await create({})).body.data.sortIndex).toBe(0);
    });

    it.each([['a string', '12'], ['not finite', Infinity], ['an object', { $gt: 0 }]])('refuses a sortIndex that is %s', async (_, sortIndex) => {
        const res = await create({ sortIndex });
        expect([res.statusCode, res.body.statusText]).toEqual([400, 'sortIndex must be a number.']);
    });

    it('refuses a description over 10,000 characters and takes one of exactly 10,000', async () => {
        expect((await create({ description: 'x'.repeat(10001) })).statusCode).toBe(400);
        expect((await create({ description: 'x'.repeat(10000) })).body.status).toBe(true);
    });

    it.each([['an object', { $gt: '' }], ['a list', ['Checkout']], ['only spaces', '   '], ['121 characters', 'x'.repeat(121)]])('refuses a name that is %s', async (_, name) => {
        const res = await create({ name });
        expect([res.statusCode, res.body.statusText]).toEqual([400, 'A name up to 120 characters is required.']);
    });

    it('counts a name without the spaces around it', async () => {
        expect((await create({ name: ` ${'x'.repeat(120)} ` })).body.data.name).toBe('x'.repeat(120));
    });
});

describe('the project of a new epic', () => {
    const epicsStored = () => (mockDb.store[SCHEMA_TYPE.EPICS] || []).length;

    it('has to exist', async () => {
        const res = await create({ projectId: oid() });
        expect([res.statusCode, res.body.statusText, epicsStored()]).toEqual([404, 'Project not found.', 0]);
    });

    it('is not one in the trash, and may be an archived one', async () => {
        project.deletedStatusKey = 1;
        expect((await create({})).statusCode).toBe(404);
        expect(epicsStored()).toBe(0);
        project.deletedStatusKey = 2;
        expect((await create({})).body.status).toBe(true);
    });
});

describe('changing the name and the summary of an epic', () => {
    let id;
    const change = (body) => call('PUT /api/v2/epics/:id', { params: { id }, body });
    const stored = () => mockDb.store[SCHEMA_TYPE.EPICS].find((row) => String(row._id) === id);
    beforeEach(async () => { id = String((await create({ description: 'Pay faster' })).body.data._id); });

    it('keeps to the limits a new epic has', async () => {
        expect((await change({ description: 'x'.repeat(10001) })).body.statusText).toBe('A description up to 10000 characters is allowed.');
        expect((await change({ name: 'x'.repeat(121) })).body.statusText).toBe('A name up to 120 characters is required.');
        expect(stored()).toMatchObject({ name: 'Checkout', description: 'Pay faster' });
        expect((await change({ description: 'x'.repeat(10000) })).body.data.description).toHaveLength(10000);
    });

    it('takes no object for a text, and empties the summary on null', async () => {
        expect((await change({ name: { a: 1 } })).statusCode).toBe(400);
        expect((await change({ description: { a: 1 } })).statusCode).toBe(400);
        expect((await change({ description: null })).body.data.description).toBe('');
        expect(stored().name).toBe('Checkout');
    });
});
