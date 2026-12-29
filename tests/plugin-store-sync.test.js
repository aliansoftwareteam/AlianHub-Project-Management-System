const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn((...args) => mockDb.crud(...args)) }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/version', () => ({ getAppVersion: () => '15.3.0' }));
jest.mock('../Config/instanceId', () => ({ getInstanceId: () => 'instance-1' }));
jest.mock('axios', () => ({ request: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');

const COMPANY = '6f0000000000000000000c01';
let axios;
let catalog;
let lifecycle;
let blocks;
let sync;
let client;
let socketEmitter;

const manifest = (overrides = {}) => ({
    id: 'board', name: 'Board', version: '1.0.0', description: 'A board', pluginType: 'app',
    sidebar: { label: 'Board' }, appUrl: 'https://board.example.com', permissions: ['tasks:read'], ...overrides,
});
const app = (overrides = {}) => ({
    pluginId: 'board', manifest: manifest(), publishedAt: '2026-12-01T00:00:00.000Z', featured: false,
    developer: { name: 'Board Makers', website: 'https://board.example.com' }, rating: { average: 4.5, count: 12 }, activeInstalls: 30, ...overrides,
});
const answers = (data, headers = {}) => axios.request.mockResolvedValue({ status: 200, headers, data: { status: true, data: { apps: [], official: [], blocked: [], ...data } } });
const entry = (pluginId) => catalog.getPluginById(pluginId);
const offeredIds = async () => (await catalog.searchPlugins()).map((row) => row.pluginId).filter((id) => !id.startsWith('alianhub-'));

beforeEach(() => {
    jest.resetModules();
    delete process.env.MARKETPLACE_STORE;
    delete process.env.MARKETPLACE_STORE_URL;
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANIES, { _id: COMPANY });
    axios = require('axios');
    socketEmitter = require('../event/socketEventEmitter');
    catalog = require('../Modules/Plugins/registry/catalog');
    lifecycle = require('../Modules/Plugins/helpers/lifecycle');
    blocks = require('../Modules/Plugins/store/blocks');
    client = require('../Modules/Plugins/store/client');
    sync = require('../Modules/Plugins/store/sync');
});

describe('syncCatalog', () => {
    it('offers an approved app with its developer, rating and installs', async () => {
        answers({ apps: [app()] });
        await sync.syncCatalog();
        expect(await offeredIds()).toEqual(['board']);
        expect(await entry('board')).toMatchObject({
            source: 'store', latestVersion: '1.0.0', author: 'Board Makers', developer: { name: 'Board Makers', website: 'https://board.example.com' },
            rating: { average: 4.5, count: 12 }, storeInstalls: 30, installCount: 0,
        });
        expect(axios.request.mock.calls[0][0].url).toBe('https://account.alianhub.com/api/marketplace/v1/catalog');
    });

    it('takes a new version and keeps this server\'s own install count', async () => {
        answers({ apps: [app()] });
        await sync.syncCatalog();
        await catalog.adjustInstallCount('board', 1);
        answers({ apps: [app({ manifest: manifest({ version: '1.1.0' }) })] });
        await sync.syncCatalog();
        expect(await entry('board')).toMatchObject({ latestVersion: '1.1.0', installCount: 1 });
    });

    it('never replaces an app this server ships or its owner published', async () => {
        await catalog.publishPlugin({ id: 'board', name: 'Our own board', version: '9.0.0' });
        const pdf = await entry('alianhub-pdf-tools');
        answers({ apps: [app(), app({ pluginId: 'alianhub-pdf-tools', manifest: manifest({ id: 'alianhub-pdf-tools' }) })] });
        await sync.syncCatalog();
        expect(await entry('board')).toMatchObject({ name: 'Our own board', source: 'owner' });
        expect(await entry('alianhub-pdf-tools')).toMatchObject({ name: pdf.name, source: 'seed' });
    });

    it.each([
        ['breaks the manifest rules', app({ manifest: manifest({ permissions: ['everything'] }) })],
        ['names one app and describes another', app({ manifest: manifest({ id: 'other' }) })],
        ['takes an official name', app({ pluginId: 'alianhub-new', manifest: manifest({ id: 'alianhub-new' }) })],
        ['runs on this machine', app({ manifest: manifest({ appUrl: 'http://localhost:4000' }) })],
        ['shows a screenshot from this server', app({ manifest: manifest({ screenshots: [{ url: '/api/v1/logout' }] }) })],
        ['has no manifest', { pluginId: 'board' }],
    ])('refuses an app that %s', async (_why, bad) => {
        answers({ apps: [bad] });
        await sync.syncCatalog();
        expect(await offeredIds()).toEqual([]);
    });

    it('is not fooled by a second id or version inside the manifest', async () => {
        answers({ apps: [app({ manifest: manifest({ pluginId: 'alianhub-pdf-tools', latestVersion: '99.0.0' }) })] });
        await sync.syncCatalog();
        expect((await entry('alianhub-pdf-tools')).source).toBe('seed');
        expect(await entry('board')).toMatchObject({ latestVersion: '1.0.0' });
    });

    it('drops a developer website that is not https', async () => {
        answers({ apps: [app({ developer: { name: 'X', website: 'javascript:alert(1)' } })] });
        await sync.syncCatalog();
        expect((await entry('board')).developer.website).toBe('');
    });

    it('stops offering an app that left the catalog, without touching the companies that have it', async () => {
        answers({ apps: [app()] });
        await sync.syncCatalog();
        await lifecycle.installPlugin(COMPANY, manifest(), 'u1');
        answers({ apps: [] });
        await sync.syncCatalog();
        expect(await offeredIds()).toEqual([]);
        expect(await lifecycle.getPlugin(COMPANY, 'board')).toMatchObject({ status: 'active' });
        await expect(lifecycle.updatePlugin(COMPANY, 'board')).rejects.toMatchObject({ code: 'not_offered' });
    });

    it('shows the store\'s rating on an app that ships with AlianHub', async () => {
        answers({ official: [{ pluginId: 'alianhub-pdf-tools', rating: { average: 4, count: 3 }, activeInstalls: 9 }] });
        await sync.syncCatalog();
        expect(await entry('alianhub-pdf-tools')).toMatchObject({ rating: { average: 4, count: 3 }, storeInstalls: 9, source: 'seed' });
    });

    it('asks only for what changed, and for everything again after an upgrade', async () => {
        answers({ apps: [app()] }, { etag: '"v1"' });
        await sync.syncCatalog();
        axios.request.mockResolvedValue({ status: 304, headers: {}, data: '' });
        expect(await sync.syncCatalog()).toEqual({ unchanged: true });
        expect(axios.request.mock.calls[1][0].headers['If-None-Match']).toBe('"v1"');
        expect(await offeredIds()).toEqual(['board']);
        await client.writeState({ etagFor: '15.2.0 https://account.alianhub.com/api/marketplace/v1' });
        await sync.syncCatalog();
        expect(axios.request.mock.calls[2][0].headers['If-None-Match']).toBeUndefined();
    });

    it('keeps the last copy when the store cannot be read', async () => {
        answers({ apps: [app()] });
        await sync.syncCatalog();
        axios.request.mockRejectedValue(new Error('timeout'));
        await expect(sync.syncCatalog()).rejects.toThrow('timeout');
        axios.request.mockResolvedValue({ status: 502, headers: {}, data: 'bad gateway' });
        await expect(sync.syncCatalog()).rejects.toMatchObject({ statusCode: 502 });
        axios.request.mockResolvedValue({ status: 200, headers: {}, data: { status: true, data: {} } });
        await expect(sync.syncCatalog()).rejects.toThrow('no app list');
        expect(await offeredIds()).toEqual(['board']);
    });

    it('never contacts a store that is turned off, and offers none of its apps', async () => {
        answers({ apps: [app()] });
        await sync.syncCatalog();
        axios.request.mockClear();
        process.env.MARKETPLACE_STORE = 'false';
        expect(await sync.syncCatalog()).toEqual({ skipped: true });
        expect(axios.request).not.toHaveBeenCalled();
        expect(await offeredIds()).toEqual([]);
    });
});

describe('a blocked app', () => {
    const block = async () => {
        answers({ apps: [app()] });
        await sync.syncCatalog();
        await lifecycle.installPlugin(COMPANY, manifest(), 'u1');
        socketEmitter.emit.mockClear();
        answers({ apps: [], blocked: [{ pluginId: 'board', reason: 'It leaks data', blockedAt: '2026-12-20T00:00:00.000Z' }] });
        await sync.syncCatalog();
    };

    it('stops for the companies that have it, says why, and is no longer offered', async () => {
        await block();
        expect(await offeredIds()).toEqual([]);
        expect(await lifecycle.getPlugin(COMPANY, 'board')).toMatchObject({ status: 'blocked', blockedReason: 'It leaks data' });
        expect((await lifecycle.listPlugins(COMPANY))[0]).toMatchObject({ pluginId: 'board', status: 'blocked' });
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', expect.objectContaining({ companyId: COMPANY, data: { action: 'block_changed', pluginId: 'board' } }));
    });

    it('cannot be activated or installed, but can be uninstalled', async () => {
        await block();
        await expect(lifecycle.activatePlugin(COMPANY, 'board')).rejects.toMatchObject({ code: 'blocked' });
        await lifecycle.uninstallPlugin(COMPANY, 'board');
        await expect(lifecycle.installPlugin(COMPANY, manifest(), 'u1')).rejects.toMatchObject({ code: 'blocked' });
    });

    it('runs again as it was when the block is lifted', async () => {
        await block();
        answers({ apps: [app()], blocked: [] });
        await sync.syncCatalog();
        expect(blocks.isBlocked('board')).toBe(false);
        expect(await lifecycle.getPlugin(COMPANY, 'board')).toMatchObject({ status: 'active' });
        expect(await offeredIds()).toEqual(['board']);
    });
});
