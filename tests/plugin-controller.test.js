jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/version', () => ({ getAppVersion: () => '14.36.0' }));
jest.mock('../Modules/Plugins/registry/catalog', () => ({ adjustInstallCount: jest.fn(), getPluginById: jest.fn(), manifestOf: jest.requireActual('../Modules/Plugins/registry/catalog').manifestOf, isOffered: jest.requireActual('../Modules/Plugins/registry/catalog').isOffered }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { myCache } = require('../Config/config');
const controller = require('../Modules/Plugins/controller');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const catalog = require('../Modules/Plugins/registry/catalog');
const { SCHEMA_TYPE } = require('../Config/schemaType');

const C = '6f0000000000000000000c01';
const USER = '6f0000000000000000000001';

const reply = () => {
    const res = { statusCode: 200 };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; return res; };
    return res;
};

const req = (overrides = {}) => ({
    headers: { companyid: C },
    uid: USER,
    params: {},
    body: {},
    ...overrides,
});

beforeEach(() => {
    jest.clearAllMocks();
    myCache.get.mockReturnValue(undefined);
    MongoDbCrudOpration.mockResolvedValue(null);
    jest.spyOn(lifecycle, 'seedBundled').mockResolvedValue();
});

describe('list', () => {
    it('returns installed plugins', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce([{ pluginId: 'a' }]);
        const res = reply();
        await controller.list(req(), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data).toEqual([{ pluginId: 'a' }]);
    });
});

describe('detail', () => {
    it('returns a single plugin', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'a', name: 'Alpha' });
        const res = reply();
        await controller.detail(req({ params: { pluginId: 'a' } }), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.name).toBe('Alpha');
    });

    it('counts the projects that keep their own setting for a per-project plugin, leaving out the hook log', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'a', projectToggle: true }).mockResolvedValueOnce(3);
        const res = reply();
        await controller.detail(req({ params: { pluginId: 'a' } }), res);
        expect(res.body.data.projectSettings).toBe(3);
        expect(MongoDbCrudOpration).toHaveBeenCalledWith(C, expect.objectContaining({
            type: SCHEMA_TYPE.PLUGIN_SETTINGS,
            data: [{ pluginId: 'a', projectId: { $ne: '_hook_log' } }],
        }), 'countDocuments');
    });

    it('does not count project settings for a plugin without a per-project toggle', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'a', projectToggle: false });
        const res = reply();
        await controller.detail(req({ params: { pluginId: 'a' } }), res);
        expect(res.body.data.projectSettings).toBe(0);
        expect(MongoDbCrudOpration.mock.calls.some(([, op]) => op.type === SCHEMA_TYPE.PLUGIN_SETTINGS)).toBe(false);
    });

    it('counts the items the app saved, so the uninstall dialog can say they go too', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'a', projectToggle: false }).mockResolvedValueOnce(12);
        const res = reply();
        await controller.detail(req({ params: { pluginId: 'a' } }), res);
        expect(res.body.data.dataItems).toBe(12);
        expect(MongoDbCrudOpration).toHaveBeenLastCalledWith(C, { type: SCHEMA_TYPE.PLUGIN_DATA, data: [{ pluginId: 'a' }] }, 'countDocuments');
    });

    it('returns 404 for unknown plugin', async () => {
        const res = reply();
        await controller.detail(req({ params: { pluginId: 'nope' } }), res);
        expect(res.statusCode).toBe(404);
        expect(res.body.status).toBe(false);
    });
});

describe('install', () => {
    it('installs from a valid manifest body', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(null).mockResolvedValueOnce({ insertedId: '1' });
        const res = reply();
        await controller.install(req({
            body: { manifest: { id: 'new-plugin', name: 'New', version: '1.0.0' } },
        }), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.pluginId).toBe('new-plugin');
    });

    it('installs a registry plugin by id from the catalog\'s own manifest', async () => {
        catalog.getPluginById.mockResolvedValueOnce({ pluginId: 'reg-plugin', name: 'Registry', latestVersion: '2.1.0', category: 'tools', permissions: ['tasks:read'], pluginType: 'feature' });
        const res = reply();
        await controller.install(req({ body: { pluginId: 'reg-plugin' } }), res);
        expect(catalog.getPluginById).toHaveBeenCalledWith('reg-plugin');
        expect(res.body.data).toMatchObject({ pluginId: 'reg-plugin', name: 'Registry', version: '2.1.0', permissions: ['tasks:read'] });
    });

    it('returns 404 for an id the registry does not list', async () => {
        catalog.getPluginById.mockResolvedValueOnce(null);
        const res = reply();
        await controller.install(req({ body: { pluginId: 'nope' } }), res);
        expect(res.statusCode).toBe(404);
    });

    it('returns 400 for bad manifest', async () => {
        const res = reply();
        await controller.install(req({ body: { manifest: { id: 'BAD' } } }), res);
        expect(res.statusCode).toBe(400);
        expect(res.body.status).toBe(false);
    });
});

describe('activate', () => {
    it('activates an inactive plugin', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', status: 'inactive', toObject: () => ({ pluginId: 'p', status: 'inactive' }) });
        const res = reply();
        await controller.activate(req({ params: { pluginId: 'p' } }), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.status).toBe('active');
    });
});

describe('deactivate', () => {
    it('deactivates an active plugin', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', status: 'active', toObject: () => ({ pluginId: 'p', status: 'active' }) });
        const res = reply();
        await controller.deactivate(req({ params: { pluginId: 'p' } }), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.status).toBe('inactive');
    });
});

describe('uninstall', () => {
    it('uninstalls and returns removed: true', async () => {
        MongoDbCrudOpration
            .mockResolvedValueOnce({ pluginId: 'p', bundled: false })
            .mockResolvedValueOnce({ deletedCount: 1 })
            .mockResolvedValueOnce({ deletedCount: 0 });
        const res = reply();
        await controller.uninstall(req({ params: { pluginId: 'p' } }), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.removed).toBe(true);
    });

    it('returns 404 for missing plugin', async () => {
        const res = reply();
        await controller.uninstall(req({ params: { pluginId: 'gone' } }), res);
        expect(res.statusCode).toBe(404);
    });
});

describe('updateConfig', () => {
    it('updates and returns new config', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'p', config: {}, toObject: () => ({ pluginId: 'p', config: {} }) });
        const res = reply();
        await controller.updateConfig(req({ params: { pluginId: 'p' }, body: { config: { key: 'val' } } }), res);
        expect(res.body.status).toBe(true);
        expect(res.body.data.config).toEqual({ key: 'val' });
    });
});
