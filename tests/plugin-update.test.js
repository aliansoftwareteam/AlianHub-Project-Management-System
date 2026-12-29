jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/version', () => ({ getAppVersion: () => '14.36.0' }));
jest.mock('../Modules/Plugins/registry/catalog', () => ({
    adjustInstallCount: jest.fn(),
    getPluginById: jest.fn(),
    entriesFor: jest.fn(),
    manifestOf: jest.requireActual('../Modules/Plugins/registry/catalog').manifestOf,
    isOffered: jest.requireActual('../Modules/Plugins/registry/catalog').isOffered,
}));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { myCache } = require('../Config/config');
const socketEmitter = require('../event/socketEventEmitter');
const catalog = require('../Modules/Plugins/registry/catalog');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const { addedPermissions, mergeConfig, settingsDefaults, updateOf } = require('../Modules/Plugins/helpers/updates');

const C = '6f0000000000000000000c01';

const installed = (overrides = {}) => ({
    pluginId: 'board',
    name: 'Board',
    version: '1.0.0',
    status: 'active',
    permissions: ['tasks:read'],
    config: { theme: 'dark' },
    ...overrides,
});

const entry = (overrides = {}) => ({
    pluginId: 'board',
    name: 'Board',
    latestVersion: '1.2.0',
    permissions: ['tasks:read', 'projects:read'],
    changelog: [
        { version: '1.0.0', changes: 'First release.' },
        { version: '1.2.0', date: '2026-12-01', changes: 'Adds a projects view.' },
        { version: '1.1.0', changes: 'Faster board.' },
        { version: '2.0.0', changes: 'Not out yet.' },
    ],
    settingsPanel: { label: 'Board', fields: [
        { key: 'theme', type: 'select', label: 'Theme', options: ['light', 'dark'], default: 'light' },
        { key: 'compact', type: 'boolean', label: 'Compact', default: false },
        { key: 'note', type: 'text', label: 'Note' },
    ] },
    ...overrides,
});

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(null);
});

describe('update helpers', () => {
    it('lists only the permissions an update adds', () => {
        expect(addedPermissions(['tasks:read'], ['tasks:read', 'projects:read', 'projects:read'])).toEqual(['projects:read']);
        expect(addedPermissions(['tasks:read', 'users:read'], ['tasks:read'])).toEqual([]);
        expect(addedPermissions(undefined, ['tasks:read'])).toEqual(['tasks:read']);
    });

    it('keeps what the admin set and gives new fields their default', () => {
        const panel = entry().settingsPanel;
        expect(settingsDefaults(panel)).toEqual({ theme: 'light', compact: false });
        expect(mergeConfig({ theme: 'dark', legacy: 1 }, panel)).toEqual({ theme: 'dark', compact: false, legacy: 1 });
        expect(mergeConfig(undefined, null)).toEqual({});
    });

    it('offers an update only for a newer semver, and says whether this AlianHub can take it', () => {
        expect(updateOf(installed(), entry(), '14.36.0')).toEqual({
            latestVersion: '1.2.0',
            changelog: [
                { version: '1.2.0', date: '2026-12-01', changes: 'Adds a projects view.' },
                { version: '1.1.0', date: '', changes: 'Faster board.' },
            ],
            minAppVersion: '',
            compatible: true,
            addedPermissions: ['projects:read'],
        });
        expect(updateOf(installed({ version: '1.2.0' }), entry(), '14.36.0')).toBeNull();
        expect(updateOf(installed({ version: '1.10.0' }), entry({ latestVersion: '1.9.0' }), '14.36.0')).toBeNull();
        expect(updateOf(installed(), entry({ latestVersion: 'next' }), '14.36.0')).toBeNull();
        expect(updateOf(installed(), undefined, '14.36.0')).toBeNull();
        expect(updateOf(installed(), entry({ minAppVersion: '99.0.0' }), '14.36.0')).toMatchObject({ compatible: false, minAppVersion: '99.0.0' });
    });
});

describe('updatePlugin', () => {
    const update = (accepted) => lifecycle.updatePlugin(C, 'board', { acceptedPermissions: accepted });

    it('refuses until the added permissions are accepted, and writes nothing', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed());
        catalog.getPluginById.mockResolvedValue(entry());
        await expect(update([])).rejects.toMatchObject({ statusCode: 409, code: 'permissions_changed', data: { addedPermissions: ['projects:read'] } });
        expect(MongoDbCrudOpration).toHaveBeenCalledTimes(1);
        expect(socketEmitter.emit).not.toHaveBeenCalled();
    });

    it('moves to the new version, merges config, clears the cache and tells other tabs', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed());
        catalog.getPluginById.mockResolvedValue(entry());
        const { plugin, changelog } = await update(['projects:read']);
        expect(changelog.map((item) => item.version)).toEqual(['1.2.0', '1.1.0']);
        expect(plugin).toMatchObject({ version: '1.2.0', previousVersion: '1.0.0', permissions: ['tasks:read', 'projects:read'], config: { theme: 'dark', compact: false } });
        const [, write, method] = MongoDbCrudOpration.mock.calls[1];
        expect(method).toBe('updateOne');
        expect(write.data[0]).toEqual({ pluginId: 'board' });
        expect(write.data[1].$set).toMatchObject({ version: '1.2.0', config: { theme: 'dark', compact: false } });
        expect(write.data[1].$set).not.toHaveProperty('status');
        expect(myCache.del).toHaveBeenCalled();
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', expect.objectContaining({ module: 'plugins', data: expect.objectContaining({ action: 'updated' }) }));
    });

    it('needs no acceptance when no permission is added', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed());
        catalog.getPluginById.mockResolvedValue(entry({ permissions: ['tasks:read'] }));
        await expect(update([])).resolves.toMatchObject({ plugin: { version: '1.2.0' } });
    });

    it('refuses a version this AlianHub is too old for', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed());
        catalog.getPluginById.mockResolvedValue(entry({ minAppVersion: '99.0.0' }));
        await expect(update(['projects:read'])).rejects.toMatchObject({ statusCode: 400, code: 'incompatible' });
    });

    it('says when there is nothing to update', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed({ version: '1.2.0' }));
        catalog.getPluginById.mockResolvedValue(entry());
        await expect(update([])).rejects.toMatchObject({ statusCode: 409, code: 'up_to_date' });
    });

    it('refuses a new version whose manifest is no longer valid', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed());
        catalog.getPluginById.mockResolvedValue(entry({ appUrl: 'javascript:alert(1)' }));
        await expect(update(['projects:read'])).rejects.toMatchObject({ statusCode: 400 });
    });

    it('404s for a plugin that is not installed or not in the registry', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce(installed({ status: 'uninstalled' }));
        await expect(update([])).rejects.toMatchObject({ statusCode: 404 });
        MongoDbCrudOpration.mockResolvedValueOnce(installed());
        catalog.getPluginById.mockResolvedValue(null);
        await expect(update([])).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe('withUpdates', () => {
    it('marks each installed plugin with the update the registry offers', async () => {
        catalog.entriesFor.mockResolvedValue([entry()]);
        const [board, other] = await lifecycle.withUpdates([installed(), installed({ pluginId: 'other' })]);
        expect(board.update).toMatchObject({ latestVersion: '1.2.0', addedPermissions: ['projects:read'] });
        expect(other.update).toBeNull();
        expect(catalog.entriesFor).toHaveBeenCalledWith(['board', 'other']);
    });

    it('leaves the list alone when the registry cannot be read', async () => {
        catalog.entriesFor.mockRejectedValue(new Error('down'));
        const list = [installed()];
        await expect(lifecycle.withUpdates(list)).resolves.toBe(list);
    });

    it('does not ask the registry for an empty list', async () => {
        await expect(lifecycle.withUpdates([])).resolves.toEqual([]);
        expect(catalog.entriesFor).not.toHaveBeenCalled();
    });
});
