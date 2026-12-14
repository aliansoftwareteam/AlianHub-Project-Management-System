jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { createPluginApi, hasPermission } = require('../Modules/Plugins/helpers/pluginApi');

const C = '6f0000000000000000000c01';

const plugin = (perms) => ({
    pluginId: 'test-plugin',
    permissions: perms,
    config: { theme: 'dark' },
});

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue([]);
});

describe('hasPermission', () => {
    it('returns true when plugin has the permission', () => {
        expect(hasPermission(plugin(['tasks:read']), 'tasks:read')).toBe(true);
    });

    it('returns false when plugin lacks the permission', () => {
        expect(hasPermission(plugin(['tasks:read']), 'tasks:write')).toBe(false);
    });

    it('handles missing permissions array', () => {
        expect(hasPermission({ pluginId: 'x' }, 'tasks:read')).toBe(false);
    });
});

describe('createPluginApi', () => {
    it('getTasks succeeds with tasks:read permission', async () => {
        const api = createPluginApi(C, plugin(['tasks:read']));
        await api.getTasks({ status: 'open' });
        expect(MongoDbCrudOpration).toHaveBeenCalledWith(C, expect.objectContaining({ type: expect.any(String) }), 'find');
    });

    it('getTasks throws 403 without tasks:read', async () => {
        const api = createPluginApi(C, plugin([]));
        await expect(api.getTasks()).rejects.toThrow(/lacks permission/);
    });

    it('getProjects requires projects:read', async () => {
        const api = createPluginApi(C, plugin([]));
        await expect(api.getProjects()).rejects.toThrow(/lacks permission: projects:read/);
    });

    it('getUsers requires users:read', async () => {
        const api = createPluginApi(C, plugin(['users:read']));
        await api.getUsers();
        expect(MongoDbCrudOpration).toHaveBeenCalled();
    });

    it('getComments requires comments:read', async () => {
        const api = createPluginApi(C, plugin([]));
        await expect(api.getComments()).rejects.toThrow(/lacks permission: comments:read/);
    });

    it('getSettings requires settings:read', async () => {
        const api = createPluginApi(C, plugin([]));
        await expect(api.getSettings()).rejects.toThrow(/lacks permission: settings:read/);
    });

    it('getConfig returns plugin config without permission check', () => {
        const api = createPluginApi(C, plugin([]));
        expect(api.getConfig()).toEqual({ theme: 'dark' });
    });

    it('exposes the pluginId', () => {
        const api = createPluginApi(C, plugin([]));
        expect(api.pluginId).toBe('test-plugin');
    });
});
