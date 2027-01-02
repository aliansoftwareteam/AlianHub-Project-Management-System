jest.mock('../Config/cache/mark', () => ({ renew: jest.fn(async () => {}), current: jest.fn(async () => '') }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));

const mongoose = require('mongoose');
const Redis = require('ioredis');
const cache = require('../Config/cache');
const logger = require('../Config/loggerConfig');
const { myCache } = require('../Config/config');
const { createFakeRedis } = require('./support/fakeRedis');

const REAL_URL = process.env.TEST_REDIS_URL || '';
const A = '6f0000000000000000000a01';
const B = '6f0000000000000000000b02';
const fake = createFakeRedis();
const instance = `test-${process.pid}`;

const until = async (check) => {
    for (let left = 200; left > 0; left -= 1) {
        // eslint-disable-next-line no-await-in-loop
        if (await check()) return;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => { setTimeout(resolve, 25); });
    }
    throw new Error('it did not happen in time');
};

const connect = (url) => {
    process.env.REDIS_URL = url;
    process.env.INSTANCE_ID = instance;
    return cache.connect();
};

beforeAll(() => fake.start());
afterAll(() => fake.stop());
afterEach(async () => {
    if (cache.isShared()) await cache.clearInstance().catch(() => {});
    await cache.disconnect();
    delete process.env.REDIS_URL;
    myCache.flushAll();
});

const DRIVERS = [
    ['memory', async () => {}],
    ['redis', () => connect(REAL_URL || fake.url())],
];

describe.each(DRIVERS)('the cache on %s', (name, open) => {
    beforeEach(open);

    it('is kept where it should be', () => {
        expect(cache.isShared()).toBe(name === 'redis');
    });

    it('answers what was stored, with its dates, ids, maps and sets', async () => {
        const stored = {
            _id: new mongoose.Types.ObjectId(A), at: new Date('2026-01-02T03:04:05Z'), none: null, list: [1, { two: 2 }],
            map: new Map([['a', new Set(['x'])]]), $ah: 'date',
        };
        await cache.set('k', stored, 60);
        const read = await cache.get('k');
        expect(read).toEqual(stored);
        expect(read._id).toBeInstanceOf(mongoose.Types.ObjectId);
        expect(read.at).toBeInstanceOf(Date);
    });

    it('answers a stored document whose Map field reads and prints as the document\'s did', async () => {
        const Plan = mongoose.models.CachePlan || mongoose.model('CachePlan', new mongoose.Schema({ features: { type: Map, of: Object } }));
        const document = new Plan({ features: { users: null, chat: true, limits: { a: 1 } } });
        await cache.set('k', document, 60);
        const read = await cache.get('k');
        expect(read.features.get('chat')).toBe(true);
        expect(JSON.parse(JSON.stringify(read))).toEqual(JSON.parse(JSON.stringify(document)));
    });

    it.each([[false], [null], [0], [''], [[]]])('tells a stored %p from nothing stored', async (value) => {
        expect(await cache.get('k')).toBeUndefined();
        await cache.set('k', value, 60);
        expect(await cache.get('k')).toEqual(value);
        expect(await cache.has('k')).toBe(true);
    });

    it('refuses a value without an expiry', async () => {
        await expect(cache.set('k', 1)).rejects.toThrow('needs an expiry');
        await expect(cache.set('k', 1, 0)).rejects.toThrow('needs an expiry');
        await expect(cache.durable('lock').claim('k', 1)).rejects.toThrow('needs an expiry');
        await expect(cache.durable('auth').increment('k')).rejects.toThrow('needs an expiry');
    });

    it('forgets a value when its time is up', async () => {
        await cache.set('k', 1, 0.05);
        expect(await cache.expiresAt('k')).toBeGreaterThan(Date.now() - 1000);
        await until(async () => (await cache.get('k')) === undefined);
    });

    it('clears one key, several, a prefix, and what contains a word', async () => {
        await Promise.all(['a:1', 'a:2', 'b:a:3', 'c*d', 'cxd', 'e'].map((key) => cache.set(key, 1, 60)));
        expect(await cache.del(['e', 'missing'])).toBe(1);
        await cache.delMatching('c*d');
        expect((await cache.keysMatching('')).sort()).toEqual(['a:1', 'a:2', 'b:a:3', 'cxd']);
        await cache.delByPrefix('a:');
        expect((await cache.keysMatching('a:'))).toEqual(['b:a:3']);
        await cache.delMatching('a:');
        expect(await cache.keysMatching('')).toEqual(['cxd']);
    });

    it('keeps one company out of another company\'s entries', async () => {
        await cache.set(`rules:${A}`, 'of A', 60);
        await cache.set(`rules:${B}`, 'of B', 60);
        await cache.delMatching(A);
        expect(await cache.get(`rules:${A}`)).toBeUndefined();
        expect(await cache.get(`rules:${B}`)).toBe('of B');
    });

    it('gives a value taken by several at once to one of them', async () => {
        const auth = cache.durable('auth');
        await auth.set('state', { nonce: 'n' }, 60);
        const taken = await Promise.all([auth.take('state'), auth.take('state'), auth.take('state')]);
        expect(taken.filter(Boolean)).toEqual([{ nonce: 'n' }]);
    });

    it('gives a claim to one, and lets only its holder extend or release it', async () => {
        const lock = cache.durable('lock');
        const got = await Promise.all(['x', 'y', 'z'].map((who) => lock.claim('job', who, 60)));
        expect(got.filter(Boolean)).toHaveLength(1);
        const holder = ['x', 'y', 'z'][got.indexOf(true)];
        expect(await lock.release('job', 'someone')).toBe(false);
        expect(await lock.extend('job', 'someone', 60)).toBe(false);
        expect(await lock.extend('job', holder, 600)).toBe(true);
        expect(await lock.expiresAt('job')).toBeGreaterThan(Date.now() + 500000);
        expect(await lock.release('job', holder)).toBe(true);
        expect(await lock.claim('job', 'next', 60)).toBe(true);
    });

    it('counts within one window that does not move with each count', async () => {
        const auth = cache.durable('auth');
        const first = await auth.increment('sent', 60);
        expect(first.count).toBe(1);
        const second = await auth.increment('sent', 600);
        expect(second.count).toBe(2);
        expect(Math.abs(second.resetAt - first.resetAt)).toBeLessThan(1000);
        await auth.decrement('sent');
        expect((await auth.increment('sent', 60)).count).toBe(2);
        await auth.decrement('never');
        expect((await auth.increment('never', 60)).count).toBe(1);
    });

    it('clears everything when a backup is restored', async () => {
        await cache.set('k', 1, 60);
        await cache.durable('auth').set('s', 1, 60);
        await cache.clearInstance();
        expect(await cache.has('k')).toBe(false);
        expect(await cache.durable('auth').has('s')).toBe(false);
    });
});

describe('with Redis', () => {
    const url = () => REAL_URL || fake.url();

    it('still has the data, the sign-ins and the counts after a restart of the app', async () => {
        await connect(url());
        await cache.set('k', 'kept', 60);
        await cache.durable('auth').set('magic', 'kept', 60);
        await cache.durable('rate').increment('ip', 60);
        await cache.disconnect();
        await connect(url());
        expect(await cache.get('k')).toBe('kept');
        expect(await cache.durable('auth').take('magic')).toBe('kept');
        expect((await cache.durable('rate').increment('ip', 60)).count).toBe(2);
    });

    it('leaves the keys of another install alone', async () => {
        const other = new Redis(url());
        await other.set('ah:another-install:cache:1:k', 'theirs');
        await connect(url());
        await cache.set('k', 'ours', 60);
        await cache.clearInstance();
        expect(await other.get('ah:another-install:cache:1:k')).toBe('theirs');
        await other.del('ah:another-install:cache:1:k');
        other.disconnect();
    });

    it('drops cached data another version left, and keeps sign-ins', async () => {
        const buildInfo = require('../Config/buildInfo');
        const ready = jest.spyOn(buildInfo, 'ready');
        ready.mockResolvedValue({ version: '1.0.0' });
        await connect(url());
        await cache.set('k', 'old shape', 60);
        await cache.durable('auth').set('s', 'kept', 60);
        await cache.disconnect();
        ready.mockResolvedValue({ version: '2.0.0' });
        await connect(url());
        expect(await cache.get('k')).toBeUndefined();
        expect(await cache.durable('auth').get('s')).toBe('kept');
        await cache.disconnect();
        ready.mockResolvedValue({ version: '1.0.0' });
        await connect(url());
        expect(await cache.get('k')).toBeUndefined();
        ready.mockRestore();
    });

    it('drops the copies kept before the app ran without Redis, and only then', async () => {
        const mark = require('../Config/cache/mark');
        const { connectShared } = require('../Config/cache/boot');
        let value = 'first';
        mark.current.mockImplementation(async () => value);
        mark.renew.mockImplementation(async () => { value += '+'; });
        await connect(url());
        await cache.set('k', 'before the change', 60);
        await cache.durable('auth').set('s', 'kept', 60);
        await cache.disconnect();
        await connect(url());
        expect(await cache.get('k')).toBe('before the change');
        await cache.disconnect();

        process.env.REDIS_URL = '';
        await connectShared();
        expect(cache.isShared()).toBe(false);
        await connect(url());
        expect(await cache.get('k')).toBeUndefined();
        expect(await cache.durable('auth').get('s')).toBe('kept');
        mark.current.mockImplementation(async () => '');
        mark.renew.mockImplementation(async () => {});
    });

    describe('with a server of another version running beside it', () => {
        const openVersion = async (version) => {
            let server;
            jest.isolateModules(() => { server = require('../Config/cache'); });
            const ready = jest.spyOn(require('../Config/buildInfo'), 'ready').mockResolvedValue({ version });
            process.env.REDIS_URL = url();
            process.env.INSTANCE_ID = instance;
            await server.connect();
            ready.mockRestore();
            return server;
        };
        let older;
        let newer;

        beforeAll(async () => {
            older = await openVersion('1.0.0');
            newer = await openVersion('2.0.0');
        }, 60000);
        afterEach(() => newer.clearInstance());
        afterAll(() => Promise.all([older.disconnect(), newer.disconnect()]));

        it.each([
            ['its key', (server) => server.del('members:a')],
            ['a prefix', (server) => server.delByPrefix('members:')],
            ['a word in it', (server) => server.delMatching('bers:a')],
            ['clearing everything', (server) => server.clearCached()],
        ])('clears the other one\'s copy too, by %s', async (_how, clear) => {
            await older.set('members:a', 'before the change', 60);
            await clear(newer);
            expect(await older.get('members:a')).toBeUndefined();
            await newer.set('members:a', 'before the change', 60);
            await clear(older);
            expect(await newer.get('members:a')).toBeUndefined();
        });

        it('never reads what the other one stored', async () => {
            await older.set('k', 'old shape', 60);
            expect(await newer.get('k')).toBeUndefined();
            expect(await newer.get('k', { nearSeconds: 5 })).toBeUndefined();
            expect(await newer.has('k')).toBe(false);
            expect(await older.get('k')).toBe('old shape');
            await newer.set('k', 'new shape', 60);
            expect(await newer.get('k')).toBe('new shape');
            expect(await older.get('k')).toBeUndefined();
        });

        it('shares sign-ins with it', async () => {
            await older.durable('auth').set('state', 'kept', 60);
            expect(await newer.durable('auth').take('state')).toBe('kept');
        });
    });

    it('answers from its own copy for a few seconds, and drops that copy with the key', async () => {
        await connect(url());
        const other = new Redis(url());
        await cache.set('role', 3, 60);
        expect(await cache.get('role', { nearSeconds: 0.3 })).toBe(3);
        const [name] = (await other.keys(`*${instance}*:role`));
        await other.set(name, (await other.get(name)).replace(/3$/, '1'));
        expect(await cache.get('role', { nearSeconds: 0.3 })).toBe(3);
        await until(async () => (await cache.get('role', { nearSeconds: 0.3 })) === 1);
        await cache.del('role');
        expect(await cache.get('role', { nearSeconds: 0.3 })).toBeUndefined();
        other.disconnect();
    });

    it('says whether Redis is there and never its address', async () => {
        expect(await cache.status()).toEqual({ configured: false });
        await connect(url());
        const status = await cache.status();
        expect(status).toMatchObject({ configured: true, connected: true, usedBytes: expect.any(Number) });
        expect(JSON.stringify(status)).not.toContain('127.0.0.1');
    });
});

describe('when Redis goes away', () => {
    it('misses on cached data, refuses sign-in state, and clears the cached data before reading it again', async () => {
        await connect(fake.url());
        await cache.set('k', 'before', 60);
        await cache.durable('auth').set('s', 'kept', 60);

        await fake.stop();
        await until(async () => (await cache.get('k')) === undefined);
        await expect(cache.del('k')).resolves.toBe(0);
        await expect(cache.set('k', 'lost', 60)).resolves.toBeUndefined();
        await expect(cache.delMatching('k')).resolves.toBe(0);
        const refused = await cache.durable('auth').take('s').catch((error) => error);
        expect(cache.isUnavailable(refused)).toBe(true);
        expect(await cache.status()).toEqual({ configured: true, connected: false });

        await fake.start();
        await until(async () => (await cache.status()).connected);
        await until(async () => { await cache.set('again', 1, 60); return (await cache.get('again')) === 1; });
        expect(await cache.get('k')).toBeUndefined();
        expect(await cache.durable('auth').take('s')).toBe('kept');
    }, 20000);

    it('starts without it, and uses it once it is there', async () => {
        await fake.stop();
        await connect(fake.url());
        expect(await cache.get('k')).toBeUndefined();
        await fake.start();
        await until(async () => { await cache.set('late', 1, 60); return (await cache.get('late')) === 1; });
    }, 20000);

    it('does not hang on a Redis that stopped answering', async () => {
        await connect(fake.url());
        await cache.set('k', 'before', 60);
        fake.silence(true);
        expect(await cache.get('k')).toBeUndefined();
        await cache.del('k');
        fake.silence(false);
        await until(async () => { await cache.set('again', 1, 60); return (await cache.get('again')) === 1; });
        expect(await cache.get('k')).toBeUndefined();
    }, 20000);

    it('never writes the password to the log', async () => {
        const [host] = fake.url().replace('redis://', '').split('/');
        await fake.stop();
        await connect(`redis://someone:hunter2@${host}`);
        await fake.start();
        expect(logger.warn.mock.calls.length).toBeGreaterThan(0);
        expect(JSON.stringify([...logger.warn.mock.calls, ...logger.info.mock.calls, ...logger.error.mock.calls])).not.toContain('hunter2');
    }, 20000);
});
