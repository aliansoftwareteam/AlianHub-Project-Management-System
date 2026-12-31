jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/version', () => ({ getAppVersion: () => '14.36.0' }));
jest.mock('../Modules/Plugins/registry/catalog', () => ({
    adjustInstallCount: jest.fn(),
    shippedManifests: jest.requireActual('../Modules/Plugins/registry/catalog').shippedManifests,
}));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { myCache } = require('../Config/config');
const socketEmitter = require('../event/socketEventEmitter');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { adjustInstallCount } = require('../Modules/Plugins/registry/catalog');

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
    it('deletes the app\'s saved data, company and personal', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', bundled: false });
        await lifecycle.uninstallPlugin(C, 'p');
        const dataCall = MongoDbCrudOpration.mock.calls.find(([, op]) => op.type === SCHEMA_TYPE.PLUGIN_DATA);
        expect(dataCall[1].data).toEqual([{ pluginId: 'p' }]);
        expect(dataCall[2]).toBe('deleteMany');
    });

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

    it('keeps the row of a shipped plugin that was installed from the registry, so seeding does not bring it back', async () => {
        MongoDbCrudOpration
            .mockResolvedValueOnce({ pluginId: 'alianhub-pdf-tools', bundled: false })
            .mockResolvedValueOnce({ modifiedCount: 1 })
            .mockResolvedValueOnce({ deletedCount: 0 });
        await lifecycle.uninstallPlugin(C, 'alianhub-pdf-tools');
        expect(MongoDbCrudOpration.mock.calls[1][1].data).toEqual([{ pluginId: 'alianhub-pdf-tools' }, { $set: { status: 'uninstalled' }, $unset: { webhookSecret: '' } }]);
        expect(MongoDbCrudOpration.mock.calls[1][2]).toBe('updateOne');
    });

    it('throws 404 for missing plugin', async () => {
        await expect(lifecycle.uninstallPlugin(C, 'gone')).rejects.toThrow(/not found/);
    });
});

describe('install count', () => {
    it('goes up on an install and on a reinstall', async () => {
        await lifecycle.installPlugin(C, validManifest(), USER);
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'test-plugin', status: 'uninstalled' });
        await lifecycle.installPlugin(C, validManifest(), USER);
        expect(adjustInstallCount.mock.calls).toEqual([['test-plugin', 1], ['test-plugin', 1]]);
    });

    it('goes down on an uninstall, but not for a plugin that was already uninstalled', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', bundled: false, status: 'active' });
        await lifecycle.uninstallPlugin(C, 'p');
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', bundled: true, status: 'uninstalled' });
        await lifecycle.uninstallPlugin(C, 'p');
        expect(adjustInstallCount.mock.calls).toEqual([['p', -1]]);
    });

    it('does not move for a refused install', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'test-plugin', status: 'active' });
        await expect(lifecycle.installPlugin(C, validManifest(), USER)).rejects.toThrow(/already installed/);
        expect(adjustInstallCount).not.toHaveBeenCalled();
    });
});

describe('bundled plugins', () => {
    const OTHER = '6f0000000000000000000c02';
    const THIRD = '6f0000000000000000000c03';
    const saves = () => MongoDbCrudOpration.mock.calls.filter(([, , method]) => method === 'save');

    it('ships PDF Tools as a valid app manifest with a sidebar entry', () => {
        const { validateManifest } = require('../Modules/Plugins/helpers/manifest');
        const pdf = lifecycle.bundledManifests().find((m) => m.id === 'alianhub-pdf-tools');
        expect(pdf).toMatchObject({ pluginType: 'app', bundled: true, sidebar: { icon: 'pdf_tools', label: 'Marketplace.plugin_pdf_tools' } });
        expect(validateManifest(pdf)).toEqual({ valid: true, errors: [] });
    });

    it('installs each shipped plugin a company does not have yet, once', async () => {
        await Promise.all([lifecycle.seedBundled(C), lifecycle.seedBundled(C)]);
        await lifecycle.seedBundled(C);
        expect(saves()).toHaveLength(lifecycle.bundledManifests().length);
        expect(saves()[0][1].data).toMatchObject({ pluginId: 'alianhub-pdf-tools', bundled: true, status: 'active', installedBy: 'system' });
    });

    it('leaves a plugin the company already has, uninstalled ones included', async () => {
        MongoDbCrudOpration.mockResolvedValue({ pluginId: 'alianhub-pdf-tools', status: 'uninstalled' });
        await lifecycle.seedBundled(OTHER);
        expect(saves()).toHaveLength(0);
    });

    it('tries again on the next list when the first run failed', async () => {
        MongoDbCrudOpration.mockRejectedValueOnce(new Error('db down'));
        await lifecycle.seedBundled(THIRD);
        expect(saves()).toHaveLength(0);
        await lifecycle.seedBundled(THIRD);
        expect(saves()).toHaveLength(1);
    });
});

describe('a public demo instance', () => {
    const { SEED_PLUGINS } = require('../Modules/Plugins/registry/seed');
    const savedIds = () => MongoDbCrudOpration.mock.calls.filter(([, , method]) => method === 'save').map(([, query]) => query.data.pluginId);
    const before = process.env.DEMO_MODE;

    afterEach(() => {
        if (before === undefined) delete process.env.DEMO_MODE;
        else process.env.DEMO_MODE = before;
    });

    it('installs every shipped app for each company, once, switched on', async () => {
        process.env.DEMO_MODE = 'true';
        for (const companyId of ['6f0000000000000000000d01', '6f0000000000000000000d02']) {
            MongoDbCrudOpration.mockClear();
            await lifecycle.seedBundled(companyId);
            await lifecycle.seedBundled(companyId);
            expect(savedIds().sort()).toEqual(SEED_PLUGINS.map((seed) => seed.pluginId).sort());
            const rows = MongoDbCrudOpration.mock.calls.filter(([, , method]) => method === 'save');
            expect(rows.every(([db, query]) => db === companyId && query.data.status === 'active')).toBe(true);
        }
    });

    it('keeps the apps a company already has', async () => {
        process.env.DEMO_MODE = 'true';
        MongoDbCrudOpration.mockImplementation(async (_, query, method) => (method === 'findOne' && query.data[0].pluginId === 'alianhub-image-tools'
            ? { pluginId: 'alianhub-image-tools', status: 'inactive' } : null));
        await lifecycle.seedBundled('6f0000000000000000000d03');
        expect(savedIds()).not.toContain('alianhub-image-tools');
        expect(savedIds()).toHaveLength(SEED_PLUGINS.length - 1);
    });

    it.each([['false'], ['']])('leaves the catalogue apps for an admin to install when DEMO_MODE is "%s"', async (mode) => {
        process.env.DEMO_MODE = mode;
        await lifecycle.seedBundled(`6f0000000000000000000d1${mode.length}`);
        expect(savedIds()).toEqual(lifecycle.bundledManifests().map((manifest) => manifest.id));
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
