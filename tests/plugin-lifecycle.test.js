jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/version', () => ({ getAppVersion: () => '14.36.0' }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { myCache } = require('../Config/config');
const socketEmitter = require('../event/socketEventEmitter');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');

const C = '6f0000000000000000000c01';
const USER = '6f0000000000000000000001';

const validManifest = (overrides = {}) => ({
    id: 'test-plugin',
    name: 'Test Plugin',
    version: '1.0.0',
    permissions: ['tasks:read'],
    category: 'tools',
    ...overrides,
});

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(null);
});

describe('installPlugin', () => {
    it('inserts a new plugin document and clears cache', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        const result = await lifecycle.installPlugin(C, validManifest(), USER);
        expect(result.pluginId).toBe('test-plugin');
        expect(result.status).toBe('active');
        expect(result.installedBy).toBe(USER);
        expect(myCache.del).toHaveBeenCalled();
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', expect.objectContaining({
            module: 'plugins',
            data: expect.objectContaining({ action: 'installed' }),
        }));
    });

    it('rejects an invalid manifest', async () => {
        await expect(lifecycle.installPlugin(C, { id: 'BAD' }, USER)).rejects.toThrow(/Invalid manifest/);
    });

    it('rejects when minAppVersion exceeds current version', async () => {
        await expect(lifecycle.installPlugin(C, validManifest({ minAppVersion: '99.0.0' }), USER))
            .rejects.toThrow(/requires AlianHub/);
    });

    it('rejects duplicate install', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'test-plugin', status: 'active' });
        await expect(lifecycle.installPlugin(C, validManifest(), USER)).rejects.toThrow(/already installed/);
    });

    it('re-activates an uninstalled plugin', async () => {
        MongoDbCrudOpration
            .mockResolvedValueOnce({ pluginId: 'test-plugin', status: 'uninstalled', toObject: () => ({ pluginId: 'test-plugin', status: 'uninstalled' }) })
            .mockResolvedValueOnce({ modifiedCount: 1 });
        const result = await lifecycle.installPlugin(C, validManifest(), USER);
        expect(result.status).toBe('active');
    });
});

describe('activatePlugin', () => {
    it('sets status to active', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', status: 'inactive', toObject: () => ({ pluginId: 'p', status: 'inactive' }) });
        const result = await lifecycle.activatePlugin(C, 'p');
        expect(result.status).toBe('active');
    });

    it('returns immediately if already active', async () => {
        const existing = { pluginId: 'p', status: 'active' };
        MongoDbCrudOpration.mockResolvedValueOnce(existing);
        const result = await lifecycle.activatePlugin(C, 'p');
        expect(result).toBe(existing);
        expect(MongoDbCrudOpration).toHaveBeenCalledTimes(1);
    });

    it('throws 404 for missing plugin', async () => {
        await expect(lifecycle.activatePlugin(C, 'gone')).rejects.toThrow(/not found/);
    });
});

describe('deactivatePlugin', () => {
    it('sets status to inactive and emits event', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', status: 'active', toObject: () => ({ pluginId: 'p', status: 'active' }) });
        const result = await lifecycle.deactivatePlugin(C, 'p');
        expect(result.status).toBe('inactive');
        expect(socketEmitter.emit).toHaveBeenCalled();
    });

    it('throws 404 for missing plugin', async () => {
        await expect(lifecycle.deactivatePlugin(C, 'gone')).rejects.toThrow(/not found/);
    });
});

describe('uninstallPlugin', () => {
    it('soft-deletes a bundled plugin', async () => {
        MongoDbCrudOpration
            .mockResolvedValueOnce({ pluginId: 'p', bundled: true })
            .mockResolvedValueOnce({ modifiedCount: 1 })
            .mockResolvedValueOnce({ deletedCount: 0 });
        const result = await lifecycle.uninstallPlugin(C, 'p');
        expect(result.removed).toBe(true);
        const updateCall = MongoDbCrudOpration.mock.calls[1];
        expect(updateCall[2]).toBe('updateOne');
    });

    it('hard-deletes a non-bundled plugin', async () => {
        MongoDbCrudOpration
            .mockResolvedValueOnce({ pluginId: 'p', bundled: false })
            .mockResolvedValueOnce({ deletedCount: 1 })
            .mockResolvedValueOnce({ deletedCount: 0 });
        const result = await lifecycle.uninstallPlugin(C, 'p');
        expect(result.removed).toBe(true);
        const deleteCall = MongoDbCrudOpration.mock.calls[1];
        expect(deleteCall[2]).toBe('deleteOne');
    });

    it('throws 404 for missing plugin', async () => {
        await expect(lifecycle.uninstallPlugin(C, 'gone')).rejects.toThrow(/not found/);
    });
});

describe('listPlugins', () => {
    it('returns cached result when available', async () => {
        const cached = [{ pluginId: 'a' }];
        myCache.get.mockReturnValueOnce(cached);
        const result = await lifecycle.listPlugins(C);
        expect(result).toBe(cached);
        expect(MongoDbCrudOpration).not.toHaveBeenCalled();
    });

    it('queries the DB and caches on miss', async () => {
        myCache.get.mockReturnValueOnce(undefined);
        MongoDbCrudOpration.mockResolvedValueOnce([{ pluginId: 'b' }]);
        const result = await lifecycle.listPlugins(C);
        expect(result).toEqual([{ pluginId: 'b' }]);
        expect(myCache.set).toHaveBeenCalledWith(expect.any(String), [{ pluginId: 'b' }], 300);
    });
});

describe('updatePluginConfig', () => {
    it('stores new config and emits event', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', config: {}, toObject: () => ({ pluginId: 'p', config: {} }) });
        const result = await lifecycle.updatePluginConfig(C, 'p', { theme: 'dark' });
        expect(result.config).toEqual({ theme: 'dark' });
        expect(socketEmitter.emit).toHaveBeenCalled();
    });

    it('throws 404 for missing plugin', async () => {
        await expect(lifecycle.updatePluginConfig(C, 'gone', {})).rejects.toThrow(/not found/);
    });
});
