const fs = require('fs');
const path = require('path');

jest.mock('../Config/cache/mark', () => ({ renew: jest.fn(async () => {}), current: jest.fn(async () => '') }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));

const { createFakeRedis } = require('./support/fakeRedis');
const cache = require('../Config/cache');
const { clearSavedCopies, changingData, NOT_CLEARED } = require('../scripts/lib/savedCopies');

const fake = createFakeRedis();
const warn = jest.fn();

/* What the running server had saved before the script came along. */
const saved = async () => {
    await cache.connect();
    await cache.set('companyData_1', { name: 'old' }, 60);
    await cache.durable('auth').set('link', 'kept', 60);
    await cache.disconnect();
};
const held = async () => {
    await cache.connect();
    const found = [await cache.get('companyData_1'), await cache.durable('auth').get('link')];
    await cache.disconnect();
    return found;
};

beforeAll(() => fake.start());
afterAll(() => fake.stop());
beforeEach(() => {
    warn.mockClear();
    fake.rows.clear();
    Object.assign(process.env, { REDIS_URL: fake.url(), INSTANCE_ID: 'scripts' });
});
afterEach(async () => {
    await cache.disconnect();
    delete process.env.REDIS_URL;
    delete process.env.INSTANCE_ID;
});

describe('a script that changed the database', () => {
    it('clears the saved copies in Redis and leaves sign-ins alone', async () => {
        await saved();
        expect(await changingData(async () => 'done', { warn })).toBe('done');
        expect(await held()).toEqual([undefined, 'kept']);
        expect(warn).not.toHaveBeenCalled();
    });

    it('clears them after a change that failed halfway, and still reports the failure', async () => {
        await saved();
        await expect(changingData(async () => { throw new Error('halfway'); }, { warn })).rejects.toThrow('halfway');
        expect((await held())[0]).toBeUndefined();
    });

    it('connects to nothing without REDIS_URL', async () => {
        delete process.env.REDIS_URL;
        const connect = jest.spyOn(cache, 'connect');
        expect(await clearSavedCopies({ warn })).toBe(false);
        expect(connect).not.toHaveBeenCalled();
        connect.mockRestore();
    });

    it('says what to do when Redis is out of reach, without its address', async () => {
        process.env.REDIS_URL = 'redis://:hunter2@127.0.0.1:1';
        expect(await clearSavedCopies({ warn })).toBe(false);
        expect(warn.mock.calls).toEqual([[NOT_CLEARED]]);
    });

    it.each([
        'migrate.js', 'seed-scale.js', 'clear-api-tokens.js', 'toggle-api-token.js', 'secrets-reencrypt.js', 'storage-migrate.js',
        'demo/seedDemoTeam.js', 'demo/unseedDemoTeam.js', 'demo/industries/seedIndustries.js',
    ])('is %s, and it clears them', (file) => {
        expect(fs.readFileSync(path.join(__dirname, '../scripts', file), 'utf8')).toMatch(/changingData\(/);
    });
});
