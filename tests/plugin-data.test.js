jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Modules/Mcp/visibility', () => ({ forCaller: jest.fn(), opensNamed: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/lifecycle', () => ({ getPlugin: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const socketEmitter = require('../event/socketEventEmitter');
const visibility = require('../Modules/Mcp/visibility');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const pluginData = require('../Modules/Plugins/helpers/pluginData');
const { createPluginApi } = require('../Modules/Plugins/helpers/pluginApi');
const { callBridge } = require('../Modules/Plugins/helpers/bridgeApi');
const dataController = require('../Modules/Plugins/controller/data');
const { validateManifest, VALID_PERMISSIONS } = require('../Modules/Plugins/helpers/manifest');
const { SCHEMA_TYPE } = require('../Config/schemaType');

const C = '6f0000000000000000000c01';
const U = '6f0000000000000000000a01';
const P = 'notes-app';

const callsOf = (method) => MongoDbCrudOpration.mock.calls.filter(([, op, m]) => op.type === SCHEMA_TYPE.PLUGIN_DATA && m === method);
const plugin = (overrides = {}) => ({ pluginId: P, status: 'active', permissions: ['data:read', 'data:write'], ...overrides });

const ENV = { ...process.env };
beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...ENV };
    delete process.env.PLUGIN_DATA_MAX_KEYS;
    delete process.env.PLUGIN_DATA_MAX_VALUE_BYTES;
    MongoDbCrudOpration.mockResolvedValue(null);
});
afterAll(() => { process.env = ENV; });

describe('plugin data areas and keys', () => {
    it('reads company data by default and a person\'s own data with scope user', async () => {
        await pluginData.getData({ companyId: C, uid: U, pluginId: P, key: 'prefs' });
        await pluginData.getData({ companyId: C, uid: U, pluginId: P, key: 'prefs', scope: 'user' });
        const [first, second] = callsOf('findOne').map(([, op]) => op.data[0]);
        expect(first).toEqual({ pluginId: P, scope: 'company', userId: '', key: 'prefs' });
        expect(second).toEqual({ pluginId: P, scope: 'user', userId: U, key: 'prefs' });
    });

    it('returns the stored value parsed, or null when there is none', async () => {
        const updatedAt = new Date('2026-12-23T10:00:00Z');
        MongoDbCrudOpration.mockResolvedValueOnce({ json: '{"size":640,"tags":["a"]}', updatedAt });
        await expect(pluginData.getData({ companyId: C, uid: U, pluginId: P, key: 'prefs' }))
            .resolves.toEqual({ key: 'prefs', scope: 'company', value: { size: 640, tags: ['a'] }, updatedAt });
        await expect(pluginData.getData({ companyId: C, uid: U, pluginId: P, key: 'none' })).resolves.toBeNull();
    });

    it('refuses an unknown scope, personal data without a person and malformed keys', async () => {
        await expect(pluginData.getData({ companyId: C, uid: U, pluginId: P, key: 'k', scope: 'global' })).rejects.toMatchObject({ code: 'invalid_request', statusCode: 400 });
        await expect(pluginData.getData({ companyId: C, uid: undefined, pluginId: P, key: 'k', scope: 'user' })).rejects.toMatchObject({ code: 'invalid_request' });
        for (const key of ['', 'a b', '$where', 'x'.repeat(201), { $ne: 1 }, undefined, 'a/b']) {
            await expect(pluginData.getData({ companyId: C, uid: U, pluginId: P, key })).rejects.toMatchObject({ code: 'invalid_request' });
        }
        expect(MongoDbCrudOpration).not.toHaveBeenCalled();
    });
});

describe('setData', () => {
    it('stores the value as JSON text with its size, upserting the key', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null).mockResolvedValueOnce(3).mockResolvedValueOnce({ upsertedCount: 1 });
        const value = { $set: { admin: true }, 'a.b': 1 };
        const result = await pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k', value });
        const [, op] = callsOf('updateOne')[0];
        const json = JSON.stringify(value);
        expect(op.data).toEqual([{ pluginId: P, scope: 'company', userId: '', key: 'k' }, { $set: { json, size: Buffer.byteLength(json) } }, { upsert: true }]);
        expect(result).toMatchObject({ key: 'k', scope: 'company', size: Buffer.byteLength(json) });
    });

    it('refuses a missing value and anything JSON cannot hold', async () => {
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k' })).rejects.toMatchObject({ code: 'invalid_request' });
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k', value: () => 1 })).rejects.toMatchObject({ code: 'invalid_request' });
        const loop = {};
        loop.self = loop;
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k', value: loop })).rejects.toMatchObject({ code: 'invalid_request' });
    });

    it('refuses a value over the size limit, which an environment variable can change', async () => {
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k', value: 'x'.repeat(1024 * 1024) }))
            .rejects.toMatchObject({ code: 'quota_exceeded', statusCode: 413 });
        process.env.PLUGIN_DATA_MAX_VALUE_BYTES = '10';
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k', value: 'x'.repeat(9) }))
            .rejects.toMatchObject({ code: 'quota_exceeded' });
        expect(callsOf('updateOne')).toHaveLength(0);
    });

    it('refuses a new key once the area is full, but still updates a key it already has', async () => {
        process.env.PLUGIN_DATA_MAX_KEYS = '2';
        MongoDbCrudOpration.mockResolvedValueOnce(null).mockResolvedValueOnce(2);
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'third', value: 1, scope: 'user' }))
            .rejects.toMatchObject({ code: 'quota_exceeded', statusCode: 413 });
        expect(callsOf('countDocuments')[0][1].data).toEqual([{ pluginId: P, scope: 'user', userId: U }]);

        MongoDbCrudOpration.mockReset().mockResolvedValueOnce({ _id: 'x' }).mockResolvedValueOnce({ modifiedCount: 1 });
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'first', value: 2, scope: 'user' })).resolves.toMatchObject({ key: 'first' });
        expect(callsOf('countDocuments')).toHaveLength(0);
    });

    it('retries once when two first writes of a key race', async () => {
        MongoDbCrudOpration
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(0)
            .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }))
            .mockResolvedValueOnce({ modifiedCount: 1 });
        await expect(pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'k', value: 1 })).resolves.toMatchObject({ key: 'k' });
        expect(callsOf('updateOne')).toHaveLength(2);
    });

    it('announces a company change but never a personal one', async () => {
        await pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'shared', value: 1 });
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', {
            type: 'update', module: 'plugins', companyId: C, data: { action: 'data_changed', pluginId: P, key: 'shared' },
        });
        socketEmitter.emit.mockClear();
        await pluginData.setData({ companyId: C, uid: U, pluginId: P, key: 'mine', value: 1, scope: 'user' });
        expect(socketEmitter.emit).not.toHaveBeenCalled();
    });
});

describe('deleteData and listData', () => {
    it('deletes one key and says whether it was there', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ deletedCount: 1 });
        await expect(pluginData.deleteData({ companyId: C, uid: U, pluginId: P, key: 'k' })).resolves.toEqual({ key: 'k', scope: 'company', deleted: true });
        expect(socketEmitter.emit).toHaveBeenCalledTimes(1);
        MongoDbCrudOpration.mockResolvedValueOnce({ deletedCount: 0 });
        await expect(pluginData.deleteData({ companyId: C, uid: U, pluginId: P, key: 'k' })).resolves.toMatchObject({ deleted: false });
        expect(socketEmitter.emit).toHaveBeenCalledTimes(1);
    });

    it('lists keys without values, a prefix read literally', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce([{ key: 'task.1', size: 4, updatedAt: 'd', json: 'secret' }]);
        await expect(pluginData.listData({ companyId: C, uid: U, pluginId: P, prefix: 'task.' }))
            .resolves.toEqual([{ key: 'task.1', size: 4, updatedAt: 'd' }]);
        const [, op] = callsOf('find')[0];
        expect(op.data[0]).toEqual({ pluginId: P, scope: 'company', userId: '', key: { $regex: '^task\\.' } });
        expect(op.data[1]).toEqual({ key: 1, size: 1, updatedAt: 1 });
        expect(op.data[2]).toMatchObject({ limit: pluginData.LIST_LIMIT, sort: { key: 1 } });
    });

    it('refuses a prefix that is not plain key text', async () => {
        await expect(pluginData.listData({ companyId: C, uid: U, pluginId: P, prefix: '.*' })).rejects.toMatchObject({ code: 'invalid_request' });
        await expect(pluginData.listData({ companyId: C, uid: U, pluginId: P, prefix: ['a'] })).rejects.toMatchObject({ code: 'invalid_request' });
    });
});

describe('the plugin API and bridge', () => {
    it('needs data:read to read and data:write to write', async () => {
        const reader = createPluginApi(C, plugin({ permissions: ['data:read'] }), { uid: U });
        await expect(reader.getData({ key: 'k' })).resolves.toBeNull();
        await expect(reader.setData({ key: 'k', value: 1 })).rejects.toMatchObject({ statusCode: 403, code: 'permission_denied' });
        await expect(reader.deleteData({ key: 'k' })).rejects.toMatchObject({ statusCode: 403 });
        const none = createPluginApi(C, plugin({ permissions: [] }), { uid: U });
        await expect(none.getData({ key: 'k' })).rejects.toMatchObject({ statusCode: 403 });
        await expect(none.listData({})).rejects.toMatchObject({ statusCode: 403 });
    });

    it('answers data calls over the bridge for the calling person, without reading project visibility', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ json: '"dark"', updatedAt: null });
        const result = await callBridge({ companyId: C, uid: U, plugin: plugin(), method: 'getData', args: { key: 'theme', scope: 'user' } });
        expect(result.value).toBe('dark');
        expect(callsOf('findOne')[0][1].data[0]).toEqual({ pluginId: P, scope: 'user', userId: U, key: 'theme' });
        expect(visibility.forCaller).not.toHaveBeenCalled();
    });

    it('refuses data calls from an inactive app', async () => {
        await expect(callBridge({ companyId: C, uid: U, plugin: plugin({ status: 'inactive' }), method: 'setData', args: { key: 'k', value: 1 } }))
            .rejects.toMatchObject({ code: 'not_active' });
    });
});

describe('the data routes', () => {
    const res = () => {
        const r = {};
        r.status = jest.fn(() => r);
        r.json = jest.fn(() => r);
        return r;
    };
    const req = (overrides = {}) => ({ headers: { companyid: C }, uid: U, params: { pluginId: P, key: 'k' }, query: {}, body: {}, method: 'GET', ...overrides });

    it('saves a value from the body with its scope', async () => {
        lifecycle.getPlugin.mockResolvedValue(plugin());
        const r = res();
        await dataController.set(req({ method: 'PUT', body: { value: [1, 2], scope: 'user' } }), r);
        expect(r.json).toHaveBeenCalledWith(expect.objectContaining({ status: true, data: expect.objectContaining({ key: 'k', scope: 'user' }) }));
        expect(callsOf('updateOne')[0][1].data[0]).toEqual({ pluginId: P, scope: 'user', userId: U, key: 'k' });
    });

    it('answers 404 for an app that is not active, and passes refusals on with their code', async () => {
        lifecycle.getPlugin.mockResolvedValue(plugin({ status: 'inactive' }));
        const r = res();
        await dataController.get(req(), r);
        expect(r.status).toHaveBeenCalledWith(404);
        expect(r.json).toHaveBeenCalledWith(expect.objectContaining({ status: false, code: 'not_active' }));

        lifecycle.getPlugin.mockResolvedValue(plugin({ permissions: ['data:read'] }));
        const w = res();
        await dataController.remove(req({ method: 'DELETE' }), w);
        expect(w.status).toHaveBeenCalledWith(403);
        expect(w.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission_denied' }));
    });

    it('lists with the scope and prefix from the query', async () => {
        lifecycle.getPlugin.mockResolvedValue(plugin());
        MongoDbCrudOpration.mockResolvedValueOnce([]);
        const r = res();
        await dataController.list(req({ query: { scope: 'user', prefix: 'n' } }), r);
        expect(r.json).toHaveBeenCalledWith(expect.objectContaining({ status: true, data: [] }));
        expect(callsOf('find')[0][1].data[0]).toMatchObject({ scope: 'user', userId: U, key: { $regex: '^n' } });
    });
});

describe('manifest additions', () => {
    const base = { id: 'notes-app', name: 'Notes', version: '1.0.0' };

    it('accepts the data permissions', () => {
        expect(VALID_PERMISSIONS).toEqual(expect.arrayContaining(['data:read', 'data:write']));
        expect(validateManifest({ ...base, permissions: ['data:read', 'data:write'] }).valid).toBe(true);
    });

    it('checks a task panel\'s label, url and icon', () => {
        expect(validateManifest({ ...base, entryPoints: { taskPanel: { label: 'Notes', url: 'https://notes.example.com/panel' } } }).valid).toBe(true);
        expect(validateManifest({ ...base, entryPoints: { taskPanel: { label: 'Notes' } } }).valid).toBe(true);
        expect(validateManifest({ ...base, entryPoints: { taskPanel: { label: 'Notes', url: 'http://localhost:5000/' } } }).valid).toBe(true);
        const errorsOf = (taskPanel) => validateManifest({ ...base, entryPoints: { taskPanel } }).errors;
        expect(errorsOf('Notes')).toEqual(['entryPoints.taskPanel must be an object']);
        expect(errorsOf({ label: '' })[0]).toMatch(/label/);
        expect(errorsOf({ label: 'x'.repeat(41) })[0]).toMatch(/label/);
        expect(errorsOf({ label: 'Notes', url: 'javascript:alert(1)' })[0]).toMatch(/url/);
        expect(errorsOf({ label: 'Notes', url: 'http://notes.example.com' })[0]).toMatch(/url/);
        expect(errorsOf({ label: 'Notes', icon: 3 })[0]).toMatch(/icon/);
    });
});
