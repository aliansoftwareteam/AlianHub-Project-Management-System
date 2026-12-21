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

    it('no longer counts once it expired or its agent was deleted', async () => {
        const expired = seedPass({ active: false, expiresAt: new Date(Date.now() - DAY) });
        expect(await filerToken(CID, String(expired._id))).toBeNull();
        const ended = seedPass({ active: false });
        mockDb.store[SCHEMA_TYPE.AGENTS][0].deletedStatusKey = 1;
        expect(await filerToken(CID, String(ended._id))).toBeNull();
    });

    it('is still refused for a revoked personal token', async () => {
        const token = mockDb.seed(SCHEMA_TYPE.API_TOKENS, { _id: new mongoose.Types.ObjectId(), userId: ANNA, scopes: ['read', 'write'], active: false });
        expect(await filerToken(CID, String(token._id))).toBeNull();
        expect(await filerToken(CID, 'not-an-id')).toBeNull();
    });
});
