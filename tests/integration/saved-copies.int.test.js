const crypto = require('node:crypto');
const net = require('node:net');
const path = require('node:path');
const Redis = require('ioredis');
const { STATE_DIR, resolveMongoUrl } = require('../../e2e/support/env');
const { createApiClient } = require('../../e2e/support/api');
const { createProject, createTask, createWorkspace, inviteMember, login, readState, uniqueSuffix } = require('../../e2e/support/fixtures');
const { startServer } = require('../../e2e/support/server');
const { createFakeRedis } = require('../support/fakeRedis');

/* Where the member list is answered from: Redis, this server's memory or the database. TEST_REDIS_URL names a real Redis. */

const BOOT_TIMEOUT_MS = 240000;
const DAY_MS = 24 * 60 * 60 * 1000;
const OTHER_LISTS = [
    ['teams', '/api/v1/teams'],
    ['roles', '/api/v1/setting/roles'],
    ['designations', '/api/v1/setting/designation'],
    ['custom fields', '/api/v1/customField?global=false'],
    ['currencies', '/api/v1/currency'],
    ['task statuses', '/api/v1/setting/taskStatus'],
    ['task types', '/api/v1/setting/taskType'],
    ['task status templates', '/api/v1/templates/taskStatus'],
    ['task type templates', '/api/v1/templates/taskType'],
];
const state = readState();
const prefix = `saved${process.pid}`;

const waitFor = async (check, timeoutMs = 20000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const value = await check();
        if (value || Date.now() > deadline) return value;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => { setTimeout(resolve, 200); });
    }
};

/* Stands between the server and Redis, so Redis can go away without stopping one that others may use. */
const createGate = (target) => {
    const open = new Set();
    let port = 0;
    let listener = null;
    const up = () => new Promise((resolve) => {
        listener = net.createServer((near) => {
            const far = net.connect(Number(target.port || 6379), target.hostname);
            [[near, far], [far, near]].forEach(([from, to]) => {
                open.add(from);
                from.on('error', () => {});
                from.on('close', () => { open.delete(from); to.destroy(); });
                from.pipe(to);
            });
        });
        listener.listen(port, '127.0.0.1', () => { port = listener.address().port; resolve(); });
    });
    const down = () => new Promise((resolve) => {
        listener.close(resolve);
        open.forEach((socket) => socket.destroy());
    });
    const url = () => {
        const through = new URL(target.href);
        through.hostname = '127.0.0.1';
        through.port = String(port);
        return through.href;
    };
    return { up, down, url };
};

const createHost = (name, env, jwt = crypto.randomBytes(32).toString('hex')) => {
    const host = { server: null, api: null };
    const start = async () => {
        host.server = await startServer({
            mongoUrl: resolveMongoUrl(), logFile: path.join(STATE_DIR, `saved-copies-${name}.log`), port: host.server?.port, env: { ...env, JWT_SECRET: jwt },
        });
    };
    host.start = async () => {
        await start();
        const { accessToken } = await login(host.server.baseURL, state.users.owner.email, state.password);
        host.api = createApiClient({ baseURL: host.server.baseURL, accessToken, companyId: state.companyId });
    };
    host.restart = async () => {
        await host.server.stop();
        await start();
        host.api = createApiClient({ baseURL: host.server.baseURL, accessToken: host.api.accessToken, companyId: state.companyId });
    };
    host.members = async () => {
        const res = await host.api.get('/api/v1/members');
        expect(res.status).toBe(200);
        return {
            saved: res.headers.get('fromcache') === 'true',
            expires: Number(res.headers.get('cacheexpiretime')),
            userIds: res.body.data.map((row) => String(row.userId)),
        };
    };
    host.clear = async () => expect((await host.api.post('/api/v2/instance/cache/clear', {})).status).toBe(200);
    host.cacheStatus = async () => (await host.api.get('/api/v2/instance/health')).body.data.cache;
    host.addMember = async () => (await host.invite()).userId;
    host.invite = () => inviteMember({
        baseURL: host.server.baseURL, ownerApi: host.api, companyId: state.companyId, role: 'member',
        email: `saved.${uniqueSuffix()}@e2e.alianhub.test`, firstName: 'Sam', lastName: 'Saved',
    });
    return host;
};

describe('with REDIS_URL set', () => {
    const fake = createFakeRedis();
    let gate;
    let redis;
    let host;
    const secret = crypto.randomBytes(32).toString('hex');

    const keysOf = (pattern) => redis.keys(`${prefix}:*:cache:*${pattern}*`);
    const membersKey = async () => (await keysOf(`company_users:${state.companyId}`))[0];

    beforeAll(async () => {
        await fake.start();
        const target = new URL(process.env.TEST_REDIS_URL || fake.url());
        redis = new Redis(target.href);
        gate = createGate(target);
        await gate.up();
        host = createHost('redis', { REDIS_URL: gate.url(), REDIS_KEY_PREFIX: prefix }, secret);
        await host.start();
    }, BOOT_TIMEOUT_MS);

    afterAll(async () => {
        await host?.server?.stop();
        await gate?.down();
        const left = await redis.keys(`${prefix}:*`);
        if (left.length) await redis.del(...left);
        redis.disconnect();
        await fake.stop();
    }, 60000);

    it('says on the Instance page that Redis is connected', async () => {
        expect(await host.cacheStatus()).toMatchObject({ configured: true, connected: true });
    });

    it('never shows the address of Redis on that page', async () => {
        const { body } = await host.api.get('/api/v2/instance/health');
        expect(JSON.stringify(body)).not.toMatch(/rediss?:\/\//);
    });

    it('lets only the instance owner see that page or clear the copies', async () => {
        const { email } = await host.invite();
        const { accessToken } = await login(host.server.baseURL, email);
        const member = createApiClient({ baseURL: host.server.baseURL, accessToken, companyId: state.companyId });
        await host.members();
        expect((await member.get('/api/v2/instance/health')).status).toBe(403);
        expect((await member.post('/api/v2/instance/cache/clear', {})).status).toBe(403);
        expect(await membersKey()).toBeDefined();
    });

    it('reads the members from the database first and keeps a copy in Redis for a day', async () => {
        await host.clear();
        expect(await membersKey()).toBeUndefined();
        expect((await host.members()).saved).toBe(false);
        const left = await redis.pttl(await membersKey());
        expect(left).toBeGreaterThan(DAY_MS - 60000);
        expect(left).toBeLessThanOrEqual(DAY_MS);
    });

    it('answers the next read from that copy', async () => {
        const read = await host.members();
        expect(read.saved).toBe(true);
        expect(Math.abs(read.expires - (Date.now() + await redis.pttl(await membersKey())))).toBeLessThan(2000);
    });

    it('answers from what Redis holds, not from a copy of its own', async () => {
        const key = await membersKey();
        const [text, left] = [await redis.get(key), await redis.pttl(key)];
        await redis.del(key);
        expect((await host.members()).saved).toBe(false);
        await redis.set(key, text, 'PX', left);
        expect((await host.members()).saved).toBe(true);
    });

    it('drops the copy when a member is added, and shows the new member at once', async () => {
        await host.members();
        const added = await host.addMember();
        expect((await host.members()).userIds).toContain(added);
    });

    it('drops the copy when a member is removed', async () => {
        const { userId, companyUserId } = await host.invite();
        const active = async () => (await host.api.get('/api/v1/members')).body.data.some((row) => String(row.userId) === userId && !row.isDelete);
        expect(await active()).toBe(true);
        expect((await host.api.put('/api/v1/members', { id: companyUserId, data: { isDelete: true, isTrackerUser: false } })).body.status).toBe(true);
        expect(await active()).toBe(false);
    });

    it('reads the database again when the copy has run out', async () => {
        await host.members();
        const key = await membersKey();
        await redis.set(key, await redis.get(key), 'PX', 50);
        await waitFor(async () => !(await membersKey()));
        expect((await host.members()).saved).toBe(false);
        expect(await redis.pttl(await membersKey())).toBeGreaterThan(DAY_MS - 60000);
    });

    it('reads the database when the copy is damaged, and replaces it', async () => {
        const { userIds } = await host.members();
        await redis.set(await membersKey(), (await redis.get(await membersKey())).slice(0, -5), 'PX', DAY_MS);
        const read = await host.members();
        expect(read.saved).toBe(false);
        expect(read.userIds).toEqual(userIds);
        expect((await host.members()).saved).toBe(true);
    });

    it('gives the same members to many reads at once after a clear', async () => {
        const { userIds } = await host.members();
        await host.clear();
        const reads = await Promise.all(Array.from({ length: 20 }, () => host.members()));
        reads.forEach((read) => expect(read.userIds).toEqual(userIds));
    });

    it.each(OTHER_LISTS)('keeps the %s too', async (_name, url) => {
        await host.clear();
        const first = await host.api.get(url);
        const second = await host.api.get(url);
        expect([first.status, second.status]).toEqual([200, 200]);
        expect(second.headers.get('fromcache')).toBe('true');
        expect(second.body).toEqual(first.body);
    });

    it('keeps the members of another company apart', async () => {
        const { email } = state.users.owner;
        const otherId = await createWorkspace(host.server.baseURL, { email, name: `Other ${uniqueSuffix()}` });
        const { accessToken } = await login(host.server.baseURL, email);
        const other = createApiClient({ baseURL: host.server.baseURL, accessToken, companyId: otherId });
        const { userIds } = await host.members();
        const read = async () => (await other.get('/api/v1/members'));
        await read();
        const saved = await read();
        expect(saved.headers.get('fromcache')).toBe('true');
        expect(saved.body.data.length).toBe(1);
        expect(userIds.length).toBeGreaterThan(1);
        expect((await keysOf(`company_users:${otherId}`)).length).toBe(1);
        expect((await host.members()).userIds).toEqual(userIds);
    }, BOOT_TIMEOUT_MS);

    it('leaves the keys of other programs in the same Redis alone when the copies are cleared', async () => {
        const foreign = `other-program:${prefix}`;
        await redis.set(foreign, 'theirs', 'PX', 600000);
        await host.clear();
        expect(await redis.get(foreign)).toBe('theirs');
        await redis.del(foreign);
    });

    it('never keeps tasks or passwords', async () => {
        const uid = state.users.owner.userId || state.users.owner.uid;
        const name = `not kept ${uniqueSuffix()}`;
        const project = await createProject(host.api, { assigneeIds: [uid], createdBy: uid });
        const task = await createTask(host.api, { project, name, user: { userId: uid, role: 'owner' }, companyOwnerId: uid });
        expect(task._id).toBeTruthy();
        const texts = await Promise.all((await keysOf('')).map((key) => redis.get(key)));
        expect(texts.length).toBeGreaterThan(0);
        expect(texts.filter((text) => text?.includes(name))).toEqual([]);
        expect(texts.filter((text) => /\$2[aby]\$\d\d\$/.test(text || ''))).toEqual([]);
    });

    it('still has the copy after the server restarts', async () => {
        await host.members();
        const before = await host.members();
        await host.restart();
        const after = await host.members();
        expect(after.saved).toBe(true);
        expect(Math.abs(after.expires - before.expires)).toBeLessThan(2000);
    }, BOOT_TIMEOUT_MS);

    it('empties Redis of copies when they are cleared, and signs nobody out', async () => {
        await host.members();
        await host.clear();
        expect(await membersKey()).toBeUndefined();
        expect((await host.members()).saved).toBe(false);
        expect((await host.members()).saved).toBe(true);
    });

    describe('with a second server', () => {
        let second;
        beforeAll(async () => {
            second = createHost('redis-second', { REDIS_URL: gate.url(), REDIS_KEY_PREFIX: prefix }, secret);
            await second.start();
        }, BOOT_TIMEOUT_MS);
        afterAll(async () => { await second?.server?.stop(); }, 60000);

        it('answers there from the copy made here', async () => {
            await host.clear();
            expect((await host.members()).saved).toBe(false);
            expect((await second.members()).saved).toBe(true);
        });

        it('shows here a member added there', async () => {
            await host.members();
            const added = await second.addMember();
            expect((await host.members()).userIds).toContain(added);
        });

        it('clears for both when one clears', async () => {
            await host.members();
            await second.clear();
            expect((await host.members()).saved).toBe(false);
        });
    });

    describe('with a second server that reads its version differently', () => {
        let second;
        beforeAll(async () => {
            // Without git it goes by package.json, as a server that starts while the machine is busy does.
            second = createHost('redis-other-version', { REDIS_URL: gate.url(), REDIS_KEY_PREFIX: prefix, GIT_DIR: path.join(STATE_DIR, 'no-git') }, secret);
            await second.start();
        }, BOOT_TIMEOUT_MS);
        afterAll(async () => { await second?.server?.stop(); }, 60000);

        it('shows on each a member added on the other', async () => {
            await second.members();
            const addedHere = await host.addMember();
            expect((await second.members()).userIds).toContain(addedHere);
            await host.members();
            const addedThere = await second.addMember();
            expect((await host.members()).userIds).toContain(addedThere);
        });
    });

    it('does not show the copy from before the app ran without Redis', async () => {
        const env = { REDIS_URL: gate.url(), REDIS_KEY_PREFIX: `${prefix}off` };
        const switched = createHost('redis-off-and-on', env, secret);
        await switched.start();
        try {
            await switched.members();
            expect((await switched.members()).saved).toBe(true);
            env.REDIS_URL = '';
            await switched.restart();
            const added = await switched.addMember();
            env.REDIS_URL = gate.url();
            await switched.restart();
            const read = await switched.members();
            expect(read.saved).toBe(false);
            expect(read.userIds).toContain(added);
        } finally {
            await switched.server.stop();
            const left = await redis.keys(`${prefix}off:*`);
            if (left.length) await redis.del(...left);
        }
    }, BOOT_TIMEOUT_MS * 2);

    describe('while Redis is out of reach', () => {
        let added;
        beforeAll(async () => {
            await host.members();
            await gate.down();
            await waitFor(async () => !(await host.cacheStatus()).connected);
        }, 60000);

        it('says so, and reads the database every time instead of using its memory', async () => {
            expect(await host.cacheStatus()).toMatchObject({ configured: true, connected: false });
            expect([(await host.members()).saved, (await host.members()).saved]).toEqual([false, false]);
        });

        it('still signs people in with a password and saves changes', async () => {
            const { accessToken } = await login(host.server.baseURL, state.users.owner.email, state.password);
            expect(accessToken).toBeTruthy();
            added = await host.addMember();
            expect((await host.members()).userIds).toContain(added);
        });

        it('connects again by itself, without the copy from before the change', async () => {
            expect((await redis.get(await membersKey())) || '').not.toContain(added);
            await gate.up();
            expect(await waitFor(async () => (await host.cacheStatus()).connected, 40000)).toBe(true);
            expect((await host.members()).userIds).toContain(added);
            expect(await waitFor(async () => (await host.members()).saved)).toBe(true);
            expect((await host.members()).userIds).toContain(added);
        }, 90000);
    });

    it('starts while Redis is out of reach, and uses it once it is there', async () => {
        await gate.down();
        await host.restart();
        expect((await host.members()).saved).toBe(false);
        expect((await host.cacheStatus()).connected).toBe(false);
        await gate.up();
        expect(await waitFor(async () => (await host.cacheStatus()).connected, 40000)).toBe(true);
        expect(await waitFor(async () => (await host.members()).saved)).toBe(true);
    }, BOOT_TIMEOUT_MS);
});

describe('without REDIS_URL', () => {
    let host;

    beforeAll(async () => {
        host = createHost('memory', { REDIS_URL: '' });
        await host.start();
    }, BOOT_TIMEOUT_MS);

    afterAll(async () => { await host?.server?.stop(); }, 60000);

    it('says on the Instance page that Redis is not used', async () => {
        expect(await host.cacheStatus()).toEqual({ configured: false });
    });

    it('reads the database when its memory has no copy, then answers from memory', async () => {
        await host.clear();
        expect((await host.members()).saved).toBe(false);
        expect((await host.members()).saved).toBe(true);
    });

    it('empties its memory when the copies are cleared, and signs nobody out', async () => {
        await host.members();
        expect((await host.members()).saved).toBe(true);
        await host.clear();
        expect((await host.members()).saved).toBe(false);
    });

    it('shows a member added after the copy was kept', async () => {
        const added = await host.addMember();
        expect((await host.members()).userIds).toContain(added);
    });

    it('starts empty after a restart, so the first read is from the database', async () => {
        await host.members();
        expect((await host.members()).saved).toBe(true);
        await host.restart();
        expect((await host.members()).saved).toBe(false);
        expect((await host.members()).saved).toBe(true);
    }, BOOT_TIMEOUT_MS);
});
