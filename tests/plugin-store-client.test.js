const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn((...args) => mockDb.crud(...args)) }));
jest.mock('../Modules/Plugins/helpers/version', () => ({ getAppVersion: () => '15.3.0' }));
jest.mock('../Config/instanceId', () => ({ getInstanceId: () => 'instance-1' }));
jest.mock('axios', () => ({ request: jest.fn() }));

let axios;
let client;
const ok = (data) => ({ status: 200, headers: {}, data: { status: true, data } });

beforeEach(() => {
    jest.resetModules();
    ['MARKETPLACE_STORE', 'MARKETPLACE_STORE_URL', 'MARKETPLACE_USAGE_REPORTS'].forEach((key) => delete process.env[key]);
    process.env.JWT_SECRET = 'test-secret';
    mockDb = fakeMongo.create();
    axios = require('axios');
    client = require('../Modules/Plugins/store/client');
});

describe('the store address', () => {
    it('is Alian\'s by default and may be another https address', () => {
        expect(client.baseUrl()).toBe('https://account.alianhub.com/api/marketplace/v1');
        expect(client.developerUrl()).toBe('https://account.alianhub.com/developer');
        process.env.MARKETPLACE_STORE_URL = 'https://store.example.com/api/';
        expect(client.baseUrl()).toBe('https://store.example.com/api');
    });

    it('is refused over http, except on this machine', () => {
        process.env.MARKETPLACE_STORE_URL = 'http://store.example.com/api';
        expect(client.isEnabled()).toBe(false);
        process.env.MARKETPLACE_STORE_URL = 'http://localhost:4010/api/marketplace/v1';
        expect(client.isEnabled()).toBe(true);
    });

    it('turns off the store, or only the usage counts', () => {
        process.env.MARKETPLACE_USAGE_REPORTS = 'false';
        expect([client.isEnabled(), client.reportsUsage()]).toEqual([true, false]);
        process.env.MARKETPLACE_USAGE_REPORTS = 'true';
        process.env.MARKETPLACE_STORE = 'False';
        expect([client.isEnabled(), client.reportsUsage(), client.developerUrl()]).toEqual([false, false, '']);
    });
});

describe('the server token', () => {
    it('is asked for once, kept sealed, and used after that', async () => {
        axios.request.mockResolvedValueOnce(ok({ serverId: 's1', token: 'ahs_one' }));
        axios.request.mockResolvedValue(ok({ id: 'r1' }));
        expect(await client.authorised('put', '/reviews', { rating: 5 })).toEqual({ id: 'r1' });
        await client.authorised('put', '/reviews', { rating: 4 });
        const calls = axios.request.mock.calls.map(([call]) => call);
        expect(calls.map((call) => call.url.split('/v1')[1])).toEqual(['/servers', '/reviews', '/reviews']);
        expect(calls[0].data).toEqual({ instanceId: 'instance-1', version: '15.3.0' });
        expect(calls[1].headers.Authorization).toBe('Bearer ahs_one');
        expect((await client.readState()).token).toMatch(/^enc:v1:/);
    });

    it('is asked for again when the store no longer knows it, and what depends on it is made again', async () => {
        axios.request
            .mockResolvedValueOnce(ok({ token: 'ahs_old' }))
            .mockResolvedValueOnce({ status: 401, headers: {}, data: { status: false, data: { code: 'unknown_server' } } })
            .mockResolvedValueOnce(ok({ token: 'ahs_new' }))
            .mockResolvedValueOnce(ok({ id: 'r1' }));
        await client.authorised('put', (token) => `/reviews/${token}`, (token) => ({ from: token }));
        const last = axios.request.mock.calls[3][0];
        expect(last).toMatchObject({ data: { from: 'ahs_new' }, headers: { Authorization: 'Bearer ahs_new' } });
        expect(last.url).toMatch(/\/reviews\/ahs_new$/);
    });

    it('is never sent to another store', async () => {
        axios.request.mockResolvedValueOnce(ok({ token: 'ahs_one' })).mockResolvedValueOnce(ok({}));
        await client.authorised('post', '/usage', {});
        process.env.MARKETPLACE_STORE_URL = 'https://store.example.com/api';
        axios.request.mockResolvedValueOnce(ok({ token: 'ahs_two' })).mockResolvedValueOnce(ok({}));
        await client.authorised('post', '/usage', {});
        const sentThere = axios.request.mock.calls.map(([call]) => call).filter((call) => call.url.startsWith('https://store.example.com'));
        expect(JSON.stringify(sentThere)).not.toContain('ahs_one');
        expect(sentThere[1].headers.Authorization).toBe('Bearer ahs_two');
    });

    it('does not follow a redirect, which would carry the token elsewhere', async () => {
        axios.request.mockResolvedValue(ok({ apps: [] }));
        await client.get('/catalog');
        expect(axios.request.mock.calls[0][0].maxRedirects).toBe(0);
    });
});
