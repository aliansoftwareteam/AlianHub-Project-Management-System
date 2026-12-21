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
});
