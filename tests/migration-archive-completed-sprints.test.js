const mockDbs = {};
const mockDbFor = (companyId) => { mockDbs[companyId] = mockDbs[companyId] || require('./fixtures/fakeMongo').create(); return mockDbs[companyId]; };

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (companyId, q, method) => mockDbFor(String(companyId)).crud(companyId, q, method) }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, getTtl: () => 0, keys: () => [] } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));

const { buildContext, validateMigration, listMigrations } = require('../migrations');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { settingsCollectionDocs } = require('../Config/collections');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const migration = require('../migrations/094-archive-completed-sprints');

const ONE = '6f0000000000000000000c71';
const TWO = '6f0000000000000000000c72';
const run = () => migration.up(buildContext({ MongoDbCrudOpration, SCHEMA_TYPE, settingsCollectionDocs, logger: { info: jest.fn(), error: jest.fn() }, listCompanies: async () => [{ _id: ONE }, { _id: TWO }] }));
const seed = (companyId, name, extra) => mockDbFor(companyId).seed(SCHEMA_TYPE.SPRINTS, { name, deletedStatusKey: 0, ...extra });
const keys = (companyId) => Object.fromEntries(mockDbFor(companyId).store[SCHEMA_TYPE.SPRINTS].map((row) => [row.name, row.deletedStatusKey]));

it('is a valid migration, after the plan index', () => {
    expect(() => validateMigration(migration, '094-archive-completed-sprints')).not.toThrow();
    const ids = listMigrations().map((m) => m.id);
    expect(ids.indexOf('094-archive-completed-sprints')).toBeGreaterThan(ids.indexOf('093-task-plan-index'));
});

it('archives the completed sprints of every workspace, and nothing else, once or twice', async () => {
    seed(ONE, 'Sprint 1', { isScrum: true, state: 'closed' });
    seed(ONE, 'Older', { isScrum: true, state: 'closed', deletedStatusKey: null });
    seed(ONE, 'In trash', { isScrum: true, state: 'closed', deletedStatusKey: 1 });
    seed(ONE, 'Running', { isScrum: true, state: 'active' });
    seed(ONE, 'Planned', { isScrum: true, state: 'planned' });
    seed(ONE, 'Backlog', { isBacklog: true });
    seed(ONE, 'Now a plain list', { isScrum: false, state: 'closed' });
    seed(TWO, 'Sprint 1', { isScrum: true, state: 'closed' });
    mockDbFor(ONE).seed(SCHEMA_TYPE.TASKS, { TaskName: 'T', deletedStatusKey: 0 });
    await run();
    await run();
    expect(keys(ONE)).toEqual({ 'Sprint 1': 2, Older: 2, 'In trash': 1, Running: 0, Planned: 0, Backlog: 0, 'Now a plain list': 0 });
    expect(keys(TWO)).toEqual({ 'Sprint 1': 2 });
    expect(mockDbFor(ONE).store[SCHEMA_TYPE.TASKS][0].deletedStatusKey).toBe(0);
});
