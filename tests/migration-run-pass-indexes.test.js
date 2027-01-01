const mockBuilt = [];
const mockFailing = new Set();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: async (companyId, query, method) => {
        if (method !== 'createIndexes') throw new Error(`unexpected ${method} on ${query.type}`);
        if (mockFailing.has(String(companyId))) throw new Error('index build failed');
        mockBuilt.push({ companyId: String(companyId), type: query.type });
        return undefined;
    },
}));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const { buildContext, listMigrations } = require('../migrations');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { apiTokensSchema, apiActivityLogsSchema } = require('../utils/mongo-handler/createSchema');
const { RETENTION_SECONDS } = require('../Modules/Agents/runs');
const { RUN_PASS_KIND } = require('../Modules/Agents/runPasses');

const ID = '097-run-pass-indexes';
const C1 = '6f00000000000000000000c1';
const C2 = '6f00000000000000000000c2';
const contextFor = (companies) => buildContext({ MongoDbCrudOpration, SCHEMA_TYPE, logger: { info: jest.fn(), error: jest.fn() }, listCompanies: async () => companies.map((_id) => ({ _id })) });
const on = (schema, field) => schema.indexes().filter(([key]) => JSON.stringify(key) === JSON.stringify({ [field]: 1 }));
const up = (ctx) => listMigrations().find((migration) => migration.id === ID).up(ctx);

beforeEach(() => {
    mockBuilt.length = 0;
    mockFailing.clear();
});

describe(ID, () => {
    test('a job\'s passes and its calls are found by the job, without an entry for any other token or call', () => {
        [apiTokensSchema, apiActivityLogsSchema].forEach((schema) => {
            expect(on(schema, 'runId')).toEqual([[{ runId: 1 }, expect.objectContaining({ partialFilterExpression: { runId: { $exists: true } } })]]);
        });
    });

    test('a job\'s pass is removed once it ended as long ago as a job\'s record is kept, and a person\'s token never is', () => {
        expect(on(apiTokensSchema, 'expiresAt')).toEqual([[{ expiresAt: 1 }, expect.objectContaining({
            expireAfterSeconds: RETENTION_SECONDS, partialFilterExpression: { kind: RUN_PASS_KIND },
        })]]);
    });

    test('builds them in every workspace, and never drops one', async () => {
        const ctx = contextFor([C1, C2]);
        await up(ctx);
        expect(mockBuilt).toEqual([C1, C2].flatMap((companyId) => [SCHEMA_TYPE.API_TOKENS, SCHEMA_TYPE.API_ACTIVITY_LOGS].map((type) => ({ companyId, type }))));
        expect(ctx.companies).toEqual({ [C1]: expect.objectContaining({ ok: true }), [C2]: expect.objectContaining({ ok: true }) });
    });

    test('goes on past a workspace that fails, and says which one', async () => {
        mockFailing.add(C1);
        await expect(up(contextFor([C1, C2]))).rejects.toThrow(`1 of 2 companies failed: ${C1}`);
        expect(mockBuilt.map((call) => call.companyId)).toEqual([C2, C2]);
    });
});
