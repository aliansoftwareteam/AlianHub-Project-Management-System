/* A question a PC job filed over MCP can still be answered Yes after the job, and so its pass, has ended. */
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...a) => mockDb.crud(...a),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));

const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const runPasses = require('../Modules/Agents/runPasses');
const { filerToken } = require('../Modules/Mcp/approval');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const WRITER = '6f0000000000000000000a01';
const RUN = '6f0000000000000000000a51';
const DAY = 24 * 60 * 60 * 1000;

const seedPass = (over = {}) => mockDb.seed(SCHEMA_TYPE.API_TOKENS, {
    _id: new mongoose.Types.ObjectId(), kind: runPasses.RUN_PASS_KIND, userId: ANNA, agentId: WRITER, runId: RUN,
    scopes: ['read', 'write'], active: true, expiresAt: new Date(Date.now() + 7 * DAY), ...over,
});

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: new mongoose.Types.ObjectId(WRITER), name: 'Writer', ownerId: ANNA, deletedStatusKey: 0 });
});

describe('the pass that filed a job\'s question', () => {
    it('counts while the job runs and after its run ended', async () => {
        const pass = seedPass();
        expect(String((await filerToken(CID, String(pass._id)))._id)).toBe(String(pass._id));
        await runPasses.revoke(CID, RUN);
        expect(String((await filerToken(CID, String(pass._id)))._id)).toBe(String(pass._id));
    });

    it('counts however long ago it expired, until its agent is deleted', async () => {
        const expired = seedPass({ active: false, expiresAt: new Date(Date.now() - DAY) });
        expect(String((await filerToken(CID, String(expired._id)))._id)).toBe(String(expired._id));
        mockDb.store[SCHEMA_TYPE.AGENTS][0].deletedStatusKey = 1;
        expect(await filerToken(CID, String(expired._id))).toBeNull();
    });

    it('reaches what its agent may reach when the person answers, while the job runs and after', async () => {
        const pass = seedPass({ projectIds: ['6f0000000000000000000b01'] });
        const reached = async () => (await filerToken(CID, String(pass._id))).projectIds;
        mockDb.store[SCHEMA_TYPE.AGENTS][0].projectIds = ['6f0000000000000000000b02'];
        expect(await reached()).toEqual(['6f0000000000000000000b02']);
        await runPasses.revoke(CID, RUN);
        expect(await reached()).toEqual(['6f0000000000000000000b02']);
    });

    it('is still refused for a revoked or expired personal token', async () => {
        const token = mockDb.seed(SCHEMA_TYPE.API_TOKENS, { _id: new mongoose.Types.ObjectId(), userId: ANNA, scopes: ['read', 'write'], active: false });
        expect(await filerToken(CID, String(token._id))).toBeNull();
        const expired = mockDb.seed(SCHEMA_TYPE.API_TOKENS, { _id: new mongoose.Types.ObjectId(), userId: ANNA, scopes: ['read', 'write'], active: true, expiresAt: new Date(Date.now() - DAY) });
        expect(await filerToken(CID, String(expired._id))).toBeNull();
        expect(await filerToken(CID, 'not-an-id')).toBeNull();
    });
});
