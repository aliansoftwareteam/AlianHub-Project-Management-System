const mockDb = require('./fixtures/fakeMongo').create();
const mockMails = [];

jest.mock('../Config/cache/mark', () => ({ renew: jest.fn(async () => {}), current: jest.fn(async () => '') }));
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/service.js', () => ({ SendEmail: (subject, body, to, html, done) => { mockMails.push({ to, body }); done({ status: true }); } }));
jest.mock('../Modules/Auth/controller/loginSession', () => ({ finalizeSession: (req, res, uid, refuse, done) => done({ uid }) }));

const { createFakeRedis } = require('./support/fakeRedis');
const { dbCollections } = require('../Config/collections');
const cache = require('../Config/cache');
const { myCache } = require('../Config/config');
const { requestMagicLink, verifyMagicLink } = require('../Modules/Auth/controller/magicLink');
const { clearCache } = require('../Modules/Instance/controller');

const USER = '6f0000000000000000000a01';
const EMAIL = 'ana@example.com';
const fake = createFakeRedis();

const call = async (handler, req) => {
    const out = { code: 200 };
    const res = {
        status: (code) => { out.code = code; return res; },
        json: (body) => { out.body = body; return res; },
        send: (body) => { out.body = body; return res; },
        redirect: (to) => { out.to = to; return res; },
    };
    await handler(req, res);
    return out;
};
const ask = (email = EMAIL) => call(requestMagicLink, { body: { email } });
const open = (token) => call(verifyMagicLink, { query: { token } });
const tokenIn = (mail) => decodeURIComponent(/token=([^"&<\s]+)/.exec(mail.body)[1]);

beforeAll(() => fake.start());
afterAll(() => fake.stop());
beforeEach(() => {
    mockMails.length = 0;
    fake.rows.clear();
    mockDb.store[dbCollections.USERS] = [];
    mockDb.seed(dbCollections.USERS, { _id: USER, Employee_Email: EMAIL, isActive: true });
});
afterEach(async () => {
    await cache.disconnect();
    delete process.env.REDIS_URL;
    delete process.env.INSTANCE_ID;
    myCache.flushAll();
});

const onRedis = () => {
    Object.assign(process.env, { REDIS_URL: fake.url(), INSTANCE_ID: 'sign-in' });
    return cache.connect();
};

describe.each([['memory', async () => {}], ['redis', onRedis]])('login links on %s', (name, start) => {
    beforeEach(start);

    it('open once', async () => {
        await ask();
        const token = tokenIn(mockMails[0]);
        const opened = await Promise.all([open(token), open(token)]);
        expect(opened.map(({ to }) => /magic=(\w+)/.exec(to)[1]).sort()).toEqual(['invalid', 'ok']);
    });

    it('are sent three times to one address, and the fourth is refused', async () => {
        const codes = [];
        // eslint-disable-next-line no-await-in-loop
        for (let left = 4; left > 0; left -= 1) codes.push((await ask()).code);
        expect(codes).toEqual([200, 200, 200, 429]);
        expect(mockMails).toHaveLength(3);
    });
});

describe('login links kept in Redis', () => {
    beforeEach(onRedis);

    it('keep only a hash of the token in Redis', async () => {
        await ask();
        const token = tokenIn(mockMails[0]);
        expect([...fake.rows].some(([key, row]) => key.includes(token) || row.value.includes(token))).toBe(false);
        expect([...fake.rows.keys()].some((key) => /:auth:.*magic:[a-f0-9]{64}$/.test(key))).toBe(true);
    });

    it('open after the app restarted, once', async () => {
        await ask();
        const token = tokenIn(mockMails[0]);
        await cache.disconnect();
        await onRedis();
        expect((await open(token)).to).toContain('magic=ok');
        expect((await open(token)).to).toContain('magic=invalid');
    });

    it('ask the person to try again, send nothing, and open nobody\'s session', async () => {
        await fake.stop();
        const asked = await ask();
        expect(asked).toMatchObject({ code: 503, body: { status: false } });
        expect(mockMails).toHaveLength(0);
        expect((await open('any-token')).to).toContain('magic=retry');
        await fake.start();
    });
});

describe('clearing the saved copies from the Instance page', () => {
    it('drops the copies and keeps a login link that was sent', async () => {
        await onRedis();
        await ask();
        await cache.set('companyData_1', { a: 1 }, 60);
        const done = await call(clearCache, {});
        expect(done.body).toMatchObject({ status: true, data: { configured: true, connected: true } });
        expect(JSON.stringify(done.body)).not.toContain('redis://');
        expect(await cache.get('companyData_1')).toBeUndefined();
        expect((await open(tokenIn(mockMails[0]))).to).toContain('magic=ok');
    });

    it('says so when Redis is not reachable', async () => {
        await onRedis();
        await fake.stop();
        expect((await call(clearCache, {})).body.status).toBe(false);
        await fake.start();
    });
});
