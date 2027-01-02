const mockDbs = {};
const mockDbFor = (companyId) => { mockDbs[companyId] = mockDbs[companyId] || require('./fixtures/fakeMongo').create(); return mockDbs[companyId]; };

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (companyId, q, method) => mockDbFor(String(companyId)).crud(companyId, q, method) }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, getTtl: () => 0, keys: () => [] } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));

const { buildContext, validateMigration, listMigrations } = require('../migrations');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { settingsCollectionDocs } = require('../Config/collections');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { removeCache } = require('../utils/commonFunctions');
const { evaluatePermission } = require('../Config/permissionGuard');
const { importCompanyRules } = require('../utils/data');
const migration = require('../migrations/096-docs-permission-row');

const ID = '096-docs-permission-row';
const C = '6f0000000000000000000c01';
const UNSEEDED = '6f0000000000000000000c02';
const PEOPLE = { guest: ['6f0000000000000000000a00', 0], admin: ['6f0000000000000000000a02', 2], member: ['6f0000000000000000000a03', 3], lead: ['6f0000000000000000000a04', 4] };
const OWN_RULES = '6f0000000000000000000b01';
const WORKSPACE_RULES = '6f0000000000000000000b02';
const DOCS = 'project_docs';

const rows = (type, companyId = C) => mockDbFor(companyId).store[type] || [];
const companyRow = (key = DOCS) => rows(SCHEMA_TYPE.RULES).find((rule) => rule.key === key);
const projectRows = (key = DOCS) => rows(SCHEMA_TYPE.PROJECT_RULES).filter((rule) => rule.key === key);
const rolesOf = (row) => Object.fromEntries(row.roles.map((role) => [role.key, role.permission]));
const holds = (who, projectId) => evaluatePermission(C, PEOPLE[who][0], `project.${DOCS}`, { projectId });
const contextFor = (companies) => buildContext({ MongoDbCrudOpration, SCHEMA_TYPE, settingsCollectionDocs, logger: { info: jest.fn(), error: jest.fn() }, listCompanies: async () => companies.map((_id) => ({ _id })) });
const up = () => migration.up(contextFor([C]));

/* A workspace from before the row: its rules, and one project holding a set of its own. */
const seedOldWorkspace = async () => {
    const db = mockDbFor(C);
    db.seed(SCHEMA_TYPE.SETTINGS, { name: settingsCollectionDocs.ROLES, settings: [{ key: 0, name: 'Guest' }, { key: 1, name: 'Owner' }, { key: 2, name: 'Admin' }, { key: 3, name: 'Member' }, { key: 4, name: 'Team lead' }] });
    Object.values(PEOPLE).forEach(([userId, roleType]) => db.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType, status: 2, isDelete: false }));
    db.seed(SCHEMA_TYPE.PROJECTS, { _id: OWN_RULES, isGlobalPermission: false });
    db.seed(SCHEMA_TYPE.PROJECTS, { _id: WORKSPACE_RULES, isGlobalPermission: true });
    await importCompanyRules(C);
    db.store[SCHEMA_TYPE.RULES] = rows(SCHEMA_TYPE.RULES).filter((rule) => rule.key !== DOCS);
    const section = db.seed(SCHEMA_TYPE.PROJECT_RULES, { key: 'project', name: 'Project', isParent: true, roles: [], projectId: OWN_RULES });
    db.seed(SCHEMA_TYPE.PROJECT_RULES, { key: 'project_name', name: 'Project Name', isParent: false, parentId: String(section._id), roles: [{ key: 3, permission: false }], projectId: OWN_RULES });
};

beforeEach(async () => {
    Object.keys(mockDbs).forEach((key) => { delete mockDbs[key]; });
    await seedOldWorkspace();
    jest.clearAllMocks();
});

describe(ID, () => {
    test('is a valid company-scoped migration with a down()', () => {
        expect(() => validateMigration(migration, ID)).not.toThrow();
        expect(listMigrations().map((m) => m.id)).toContain(ID);
        expect(typeof migration.down).toBe('function');
    });

    test('gives the workspace the row with what each role could do before it', async () => {
        await up();
        expect(companyRow()).toMatchObject({ dependency: '', isParent: false, parentId: companyRow('project')._id });
        expect(rolesOf(companyRow())).toEqual({ 0: false, 3: true, 4: true });
        expect(await holds('member', WORKSPACE_RULES)).toBe(true);
        expect(await holds('lead')).toBe(true);
        expect(await holds('guest')).toBe(false);
        expect(await holds('admin')).toBe(true);
    });

    test('gives a project with its own rules the same row, and leaves its other rules alone', async () => {
        await up();
        const [row, ...others] = projectRows();
        expect(others).toEqual([]);
        expect(row).toMatchObject({ name: companyRow().name, projectId: OWN_RULES, parentId: String(projectRows('project')[0]._id), isParent: false });
        expect(rolesOf(row)).toEqual({ 0: false, 3: true, 4: true });
        expect(rolesOf(projectRows('project_name')[0])).toEqual({ 3: false });
        expect(await holds('member', OWN_RULES)).toBe(true);
        expect(await holds('guest', OWN_RULES)).toBe(false);
    });

    test('drops the cached rules of the workspace and of the projects it changed', async () => {
        await up();
        expect(removeCache).toHaveBeenCalledWith(`rules:${C}`);
        expect(removeCache).toHaveBeenCalledWith(`projectRules:${OWN_RULES}`, true);
    });

    test('keeps a choice an owner has made since, however often it runs', async () => {
        await up();
        companyRow().roles = [{ key: 0, permission: false }, { key: 3, permission: false }, { key: 4, permission: false }];
        projectRows()[0].roles = [{ key: 3, permission: false }];
        await up();
        expect(rolesOf(companyRow())).toEqual({ 0: false, 3: false, 4: false });
        expect(projectRows().map(rolesOf)).toEqual([{ 3: false }]);
    });

    test('leaves a role stored with nothing on the row reading docs', async () => {
        await up();
        companyRow().roles = [{ key: 0, permission: false }, { key: 3, permission: true }, { key: 4, permission: null }];
        await up();
        expect(rolesOf(companyRow())).toEqual({ 0: false, 3: true, 4: null });
        expect(await holds('lead')).toBeNull();
    });

    test('gives a project that lacks the row what the workspace row holds', async () => {
        await up();
        companyRow().roles = [{ key: 0, permission: false }, { key: 3, permission: false }, { key: 4, permission: true }];
        mockDbFor(C).seed(SCHEMA_TYPE.PROJECT_RULES, { key: 'project', name: 'Project', isParent: true, roles: [], projectId: WORKSPACE_RULES });
        await up();
        expect(rolesOf(projectRows().find((row) => row.projectId === WORKSPACE_RULES))).toEqual({ 0: false, 3: false, 4: true });
    });

    test('leaves a workspace whose rules were never stored', async () => {
        const ctx = contextFor([UNSEEDED]);
        await migration.up(ctx);
        expect(ctx.companies[UNSEEDED]).toEqual({ ok: true, projects: 0, skipped: 'unseeded' });
        expect(rows(SCHEMA_TYPE.RULES, UNSEEDED)).toEqual([]);
    });

    test('down takes the row out of the workspace and out of every project, and nothing else', async () => {
        await up();
        const kept = rows(SCHEMA_TYPE.RULES).length - 1;
        await migration.down(contextFor([C]));
        expect(companyRow()).toBeUndefined();
        expect(rows(SCHEMA_TYPE.RULES)).toHaveLength(kept);
        expect(rows(SCHEMA_TYPE.PROJECT_RULES).map((rule) => rule.key)).toEqual(['project', 'project_name']);
    });
});

describe('a project given rules of its own later', () => {
    test('starts from the workspace row', async () => {
        await up();
        companyRow().roles = [{ key: 0, permission: false }, { key: 3, permission: false }];
        await importCompanyRules(C, 'project', WORKSPACE_RULES);
        rows(SCHEMA_TYPE.PROJECTS).find((project) => project._id === WORKSPACE_RULES).isGlobalPermission = false;
        companyRow().roles = [{ key: 0, permission: false }, { key: 3, permission: true }];
        expect(await holds('member', WORKSPACE_RULES)).toBe(false);
        expect(await holds('member')).toBe(true);
    });
});
