const mockBuilt = [];
const mockFailing = new Set();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: async (companyId, query, method) => {
        if (method !== 'createIndexes') throw new Error(`unexpected ${method} on ${query.type}`);
        if (mockFailing.has(String(companyId))) throw new Error('index build failed');
        mockBuilt.push({ companyId: String(companyId), type: query.type, data: query.data });
        return undefined;
    },
}));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const { buildContext, listMigrations, dryRunMigrations, verifyMigrations } = require('../migrations');
const { createMemoryStore } = require('../migrations/store');
const { installWriteGuard } = require('../migrations/writeGuard');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { taskSchema } = require('../utils/mongo-handler/createSchema');
const migration = require('../migrations/092-task-epic-index');

const ID = '092-task-epic-index';
const C1 = '6f00000000000000000000c1';
const C2 = '6f00000000000000000000c2';
const quiet = { info: jest.fn(), error: jest.fn() };
const contextFor = (companies, crud = MongoDbCrudOpration) => buildContext({ MongoDbCrudOpration: crud, SCHEMA_TYPE, logger: quiet, listCompanies: async () => companies.map((_id) => ({ _id })) });

beforeEach(() => {
    mockBuilt.length = 0;
    mockFailing.clear();
});

describe(ID, () => {
    test('is a listed company migration', () => {
        expect(listMigrations().map((m) => m.id)).toContain(ID);
        expect(migration).toMatchObject({ id: ID, scope: 'company' });
    });

    test('the task schema declares the index once, only over tasks that have an epic', () => {
        const declared = taskSchema.indexes().filter(([key]) => JSON.stringify(key) === JSON.stringify(migration.BY_EPIC));
        expect(declared).toHaveLength(1);
        expect(declared[0][1]).toMatchObject({ partialFilterExpression: { epicId: { $exists: true } } });
    });

    test('builds the declared task indexes in every workspace, and never drops one', async () => {
        const ctx = contextFor([C1, C2]);
        await migration.up(ctx);
        expect(mockBuilt).toEqual([
            { companyId: C1, type: SCHEMA_TYPE.TASKS, data: [] },
            { companyId: C2, type: SCHEMA_TYPE.TASKS, data: [] },
        ]);
        expect(ctx.companies).toEqual({ [C1]: { ok: true, indexes: 1 }, [C2]: { ok: true, indexes: 1 } });
    });

    test('goes on past a workspace that fails, and says which one', async () => {
        mockFailing.add(C1);
        const ctx = contextFor([C1, C2]);
        await expect(migration.up(ctx)).rejects.toThrow(`1 of 2 companies failed: ${C1}`);
        expect(mockBuilt.map((call) => call.companyId)).toEqual([C2]);
    });
});

describe(`${ID} under migrate up --dry-run and migrate verify`, () => {
    class Collection {
        constructor(db, name) { this.dbName = db; this.collectionName = name; }

        createIndexes(...data) { return MongoDbCrudOpration(this.dbName, { type: this.collectionName, data }, 'createIndexes'); }
    }
    class Db {}
    const driverCrud = (companyId, { type, data }, method) => new Collection(String(companyId), type)[method](...data);
    let guard;
    beforeAll(() => { guard = installWriteGuard({ Collection, Db }); });
    afterAll(() => guard.uninstall());

    test('the dry run plans one index build per workspace and builds nothing', async () => {
        const result = await dryRunMigrations({ store: createMemoryStore(), migrations: [migration], makeContext: () => contextFor([C1, C2], driverCrud), guard });
        expect(mockBuilt).toEqual([]);
        expect(result.results[0]).toMatchObject({ id: ID, status: 'plan' });
        expect(result.results[0].writes).toEqual([expect.objectContaining({ collection: SCHEMA_TYPE.TASKS, op: 'createIndexes', calls: 2, databases: 2 })]);
    });

    test('migrate verify passes whether or not it has run', async () => {
        const pending = await verifyMigrations({ store: createMemoryStore(), migrations: [migration], makeContext: () => contextFor([C1], driverCrud), guard });
        expect(pending).toEqual({ results: [], notApplied: [ID] });

        const store = createMemoryStore();
        store.docs.set(ID, { _id: ID, ok: true });
        const applied = await verifyMigrations({ store, migrations: [migration], makeContext: () => contextFor([C1, C2], driverCrud), guard });
        expect(applied.results).toEqual([{ id: ID, status: 'no-check', problems: [] }]);
        expect(mockBuilt).toEqual([]);
    });
});
