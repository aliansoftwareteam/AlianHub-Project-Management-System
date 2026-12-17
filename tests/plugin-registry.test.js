const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: jest.fn((...args) => mockDb.crud(...args)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { SEED_PLUGINS } = require('../Modules/Plugins/registry/seed');

let catalog;
let MongoDbCrudOpration;

const rows = () => mockDb.crud(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.PLUGIN_REGISTRY, data: [{}] }, 'find');
const countOf = async (pluginId) => (await catalog.getPluginById(pluginId)).installCount;

beforeEach(() => {
    jest.resetModules();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.PLUGIN_REGISTRY, { pluginId: 'time-track', name: 'Time Tracking', description: 'Track hours', category: 'productivity', tags: ['time'], featured: false, installCount: 4, latestVersion: '1.0.0' });
    ({ MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries'));
    catalog = require('../Modules/Plugins/registry/catalog');
});

describe('the catalog lives in the instance database', () => {
    it('seeds the shipped entries on first read, once, without resetting a count', async () => {
        mockDb.seed(SCHEMA_TYPE.PLUGIN_REGISTRY, { pluginId: 'alianhub-pdf-tools', name: 'Old name', installCount: 7, latestVersion: '0.9.0' });
        await Promise.all([catalog.searchPlugins(), catalog.getPluginById('time-track')]);
        await catalog.searchPlugins();

        const pdf = (await rows()).find((r) => r.pluginId === 'alianhub-pdf-tools');
        expect(pdf).toMatchObject({ name: 'PDF Tools', installCount: 7, sidebar: SEED_PLUGINS[0].sidebar });
        const seedWrites = MongoDbCrudOpration.mock.calls.filter(([, , method]) => method === 'updateOne');
        expect(seedWrites).toHaveLength(SEED_PLUGINS.length);
        expect(MongoDbCrudOpration.mock.calls.every(([db]) => db === SCHEMA_TYPE.GOLBAL)).toBe(true);
    });

    it('starts a newly seeded entry at zero installs', async () => {
        expect(await countOf('alianhub-pdf-tools')).toBe(0);
    });
});

describe('searchPlugins', () => {
    it('returns every entry without filters, featured first', async () => {
        const results = await catalog.searchPlugins();
        expect(results.map((p) => p.pluginId)).toEqual(['alianhub-data-tools', 'alianhub-developer-tools', 'alianhub-image-tools', 'alianhub-pdf-tools', 'alianhub-text-tools', 'time-track', 'alianhub-time-tracking']);
    });

    it('matches the name, description or a tag, ignoring case', async () => {
        expect((await catalog.searchPlugins({ search: 'PDF' })).map((p) => p.pluginId)).toEqual(['alianhub-pdf-tools']);
        expect((await catalog.searchPlugins({ search: 'hours' })).map((p) => p.pluginId)).toEqual(['time-track', 'alianhub-time-tracking']);
        expect((await catalog.searchPlugins({ search: 'watermark' })).map((p) => p.pluginId)).toEqual(['alianhub-image-tools', 'alianhub-pdf-tools']);
    });

    it('treats the search as text, not as a pattern', async () => {
        expect(await catalog.searchPlugins({ search: '.*' })).toEqual([]);
    });

    it('filters by category and by featured, and combines them with the search', async () => {
        expect((await catalog.searchPlugins({ category: 'tools' })).map((p) => p.pluginId)).toEqual(['alianhub-image-tools', 'alianhub-pdf-tools', 'alianhub-text-tools']);
        expect((await catalog.searchPlugins({ featured: true })).map((p) => p.pluginId)).toEqual(['alianhub-data-tools', 'alianhub-developer-tools', 'alianhub-image-tools', 'alianhub-pdf-tools', 'alianhub-text-tools']);
        expect(await catalog.searchPlugins({ search: 'pdf', category: 'productivity' })).toEqual([]);
    });
});

describe('getPluginById', () => {
    it('returns an entry by id, or null', async () => {
        expect((await catalog.getPluginById('time-track')).name).toBe('Time Tracking');
        expect(await catalog.getPluginById('nope')).toBeNull();
    });
});

describe('publishPlugin', () => {
    it('adds a new entry that later reads find', async () => {
        const entry = await catalog.publishPlugin({ id: 'new-one', name: 'New', version: '1.0.0' });
        expect(entry).toMatchObject({ pluginId: 'new-one', latestVersion: '1.0.0', installCount: 0 });
        expect((await catalog.searchPlugins({ search: 'new' })).map((p) => p.pluginId)).toEqual(['new-one']);
    });

    it('updates an existing entry and keeps its install count', async () => {
        await catalog.publishPlugin({ id: 'time-track', name: 'Time Tracking v2', version: '2.0.0' });
        expect(await catalog.getPluginById('time-track')).toMatchObject({ name: 'Time Tracking v2', latestVersion: '2.0.0', installCount: 4 });
    });

    it('rejects an invalid manifest', async () => {
        await expect(catalog.publishPlugin({ id: 'BAD' })).rejects.toThrow(/Invalid manifest/);
    });
});

describe('adjustInstallCount', () => {
    it('counts installs up and uninstalls down, never below zero', async () => {
        await catalog.adjustInstallCount('time-track', 1);
        expect(await countOf('time-track')).toBe(5);
        await catalog.adjustInstallCount('alianhub-pdf-tools', -1);
        expect(await countOf('alianhub-pdf-tools')).toBe(0);
    });

    it('ignores a plugin the registry does not list, and swallows a failed write', async () => {
        await catalog.adjustInstallCount('not-listed', 1);
        expect((await rows()).some((r) => r.pluginId === 'not-listed')).toBe(false);
        MongoDbCrudOpration.mockRejectedValueOnce(new Error('db down'));
        await expect(catalog.adjustInstallCount('time-track', 1)).resolves.toBeUndefined();
    });
});

describe('manifestOf', () => {
    it('turns a registry entry into a manifest the validator accepts', async () => {
        const { validateManifest } = require('../Modules/Plugins/helpers/manifest');
        const manifest = catalog.manifestOf(await catalog.getPluginById('alianhub-pdf-tools'));
        expect(manifest).toMatchObject({ id: 'alianhub-pdf-tools', version: '1.1.0', pluginType: 'app' });
        expect(validateManifest(manifest).valid).toBe(true);
    });
});
