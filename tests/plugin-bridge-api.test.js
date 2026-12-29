jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Modules/Mcp/visibility', () => ({ forCaller: jest.fn(), opensNamed: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const visibility = require('../Modules/Mcp/visibility');
const { callBridge, cleanFilter, MAX_LIMIT } = require('../Modules/Plugins/helpers/bridgeApi');
const { SCHEMA_TYPE } = require('../Config/schemaType');

const C = '6f0000000000000000000c01';
const U = '6f0000000000000000000a01';
const OPEN = '6f0000000000000000000b01';
const HIDDEN = '6f0000000000000000000b02';
const OFF = '6f0000000000000000000b03';
const TASK = '6f0000000000000000000d01';

const plugin = (overrides = {}) => ({ pluginId: 'demo-app', status: 'active', permissions: ['tasks:read', 'projects:read', 'users:read', 'comments:read'], config: { color: 'blue' }, ...overrides });

const vis = (projectIds) => ({
    projectIds,
    excludedProjectIds: [],
    allowsProject: (id) => projectIds === null || projectIds.includes(String(id)),
    taskClause: (narrowTo) => ({ mainChat: { $ne: true }, ProjectID: { $in: narrowTo ? [narrowTo] : projectIds || [] } }),
});

const findCalls = (type) => MongoDbCrudOpration.mock.calls.filter(([, op, method]) => op.type === type && method === 'find');
const json = (value) => JSON.parse(JSON.stringify(value));

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue([]);
    visibility.forCaller.mockResolvedValue(vis([OPEN, OFF]));
    visibility.opensNamed.mockResolvedValue(true);
});

describe('cleanFilter', () => {
    it('keeps named fields with plain values and turns lists into $in', () => {
        expect(json(cleanFilter({ ProjectID: OPEN, statusType: ['open', 'done'] }, { ProjectID: 'id', statusType: 'text' })))
            .toEqual({ ProjectID: OPEN, statusType: { $in: ['open', 'done'] } });
    });

    it('refuses a field the method does not name', () => {
        expect(() => cleanFilter({ companyId: 'x' }, { ProjectID: 'id' })).toThrow(/not supported/);
        expect(() => cleanFilter({ constructor: 'x' }, { ProjectID: 'id' })).toThrow(/not supported/);
        expect(() => cleanFilter(JSON.parse('{"__proto__":"x"}'), { ProjectID: 'id' })).toThrow(/not supported/);
    });

    it('refuses operators and objects as values', () => {
        expect(() => cleanFilter({ statusType: { $ne: null } }, { statusType: 'text' })).toThrow(/text filter/);
        expect(() => cleanFilter({ $where: 'sleep(1)' }, { statusType: 'text' })).toThrow(/not supported/);
    });

    it('refuses a malformed id and an oversized list', () => {
        expect(() => cleanFilter({ ProjectID: 'abc' }, { ProjectID: 'id' })).toThrow(/24-character id/);
        expect(() => cleanFilter({ statusType: Array(101).fill('a') }, { statusType: 'text' })).toThrow(/at most 100/);
    });

    it('refuses a filter that is not a plain object', () => {
        expect(() => cleanFilter('ProjectID', { ProjectID: 'id' })).toThrow(/must be an object/);
        expect(() => cleanFilter([OPEN], { ProjectID: 'id' })).toThrow(/must be an object/);
    });
});

describe('callBridge', () => {
    it('refuses an unknown method and a plugin that is not active', async () => {
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'dropDatabase' })).rejects.toMatchObject({ code: 'unknown_method', statusCode: 400 });
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'constructor' })).rejects.toMatchObject({ code: 'unknown_method' });
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin({ status: 'inactive' }), method: 'getTasks' })).rejects.toMatchObject({ code: 'not_active', statusCode: 404 });
        await expect(callBridge({ companyId: C, uid: U, plugin: null, method: 'getTasks' })).rejects.toMatchObject({ code: 'not_active' });
    });

    it('refuses a method the manifest does not permit', async () => {
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin({ permissions: [] }), method: 'getTasks' }))
            .rejects.toMatchObject({ code: 'permission_denied', statusCode: 403 });
        expect(findCalls(SCHEMA_TYPE.TASKS)).toHaveLength(0);
    });

    it('reads tasks only inside what the person can see, with safe fields and a capped limit', async () => {
        await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getTasks', args: { limit: 5000 } });
        const [[, { data: [query, fields, options] }]] = findCalls(SCHEMA_TYPE.TASKS);
        expect(visibility.forCaller).toHaveBeenCalledWith({ companyId: C, userId: U });
        expect(json(query.$and)).toContainEqual({ mainChat: { $ne: true }, ProjectID: { $in: [OPEN, OFF] } });
        expect(json(query.$and)).toContainEqual({ deletedStatusKey: { $ne: 1 } });
        expect(fields).not.toHaveProperty('description');
        expect(options.limit).toBe(MAX_LIMIT);
    });

    it('answers nothing for a project the person cannot open', async () => {
        const result = await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getTasks', args: { filter: { ProjectID: HIDDEN } } });
        expect(result).toEqual([]);
        expect(findCalls(SCHEMA_TYPE.TASKS)).toHaveLength(0);
    });

    it('keeps out projects where an admin switched the plugin off', async () => {
        MongoDbCrudOpration.mockImplementation(async (_c, op) => (op.type === SCHEMA_TYPE.PLUGIN_SETTINGS ? [{ projectId: OFF }] : []));
        const offProject = await callBridge({ companyId: C, uid: U, plugin: plugin({ projectToggle: true }), method: 'getTasks', args: { filter: { ProjectID: OFF } } });
        expect(offProject).toEqual([]);

        await callBridge({ companyId: C, uid: U, plugin: plugin({ projectToggle: true }), method: 'getProjects' });
        const [[, { data: [query] }]] = findCalls(SCHEMA_TYPE.PROJECTS);
        expect(json(query.$and)).toContainEqual({ _id: { $in: [OPEN] } });
    });

    it('lists users as id, name and role, never an email', async () => {
        MongoDbCrudOpration.mockImplementation(async (_c, op) => {
            if (op.type === SCHEMA_TYPE.COMPANY_USERS) return [{ userId: U, roleType: 3, userEmail: 'x@example.test' }];
            if (op.type === SCHEMA_TYPE.USERS) return [{ _id: U, Employee_FName: 'Max', Employee_LName: 'Member' }];
            return [];
        });
        const users = await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getUsers' });
        expect(users).toEqual([{ userId: U, name: 'Max Member', roleType: 3 }]);
    });

    it('reads comments of one visible task only', async () => {
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getComments', args: {} })).rejects.toMatchObject({ code: 'invalid_request' });

        MongoDbCrudOpration.mockImplementation(async (_c, op) => (op.type === SCHEMA_TYPE.TASKS ? [{ _id: TASK, ProjectID: HIDDEN }] : []));
        expect(await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getComments', args: { filter: { taskId: TASK } } })).toEqual([]);
        expect(findCalls(SCHEMA_TYPE.COMMENTS)).toHaveLength(0);

        MongoDbCrudOpration.mockImplementation(async (_c, op) => (op.type === SCHEMA_TYPE.TASKS ? [{ _id: TASK, ProjectID: OPEN }] : []));
        await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getComments', args: { filter: { taskId: TASK } } });
        expect(findCalls(SCHEMA_TYPE.COMMENTS)).toHaveLength(1);
    });

    it('returns the plugin its own config without reading anything', async () => {
        expect(await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getConfig' })).toEqual({ color: 'blue' });
        expect(MongoDbCrudOpration).not.toHaveBeenCalled();
    });

    it('refuses args that are not an object', async () => {
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getTasks', args: 'x' })).rejects.toMatchObject({ code: 'invalid_request' });
    });
});
