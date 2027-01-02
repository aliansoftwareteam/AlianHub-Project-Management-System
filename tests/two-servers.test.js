const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../Config/cache/mark', () => ({ renew: jest.fn(async () => {}), current: jest.fn(async () => '') }));
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));

jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
jest.mock('../Modules/SSO/provisioning', () => ({ ssoSignInUser: async ({ identity }) => identity.email, SSO_NOT_ALLOWED: 'not_allowed' }));
jest.mock('../Modules/SSO/ssoSession', () => ({
    finalizeSsoSession: (req, res, uid) => res.redirect(`signed-in:${uid}`),
    ssoFailed: (res, reason) => res.redirect(`failed:${reason}`),
}));
jest.mock('openid-client', () => ({
    generators: { state: () => `state-${Math.random()}`, nonce: () => 'nonce', codeVerifier: () => 'verifier', codeChallenge: () => 'challenge' },
    Issuer: class {
        constructor() {
            this.Client = class {
                authorizationUrl({ state }) { return state; }

                async callback(uri, params, checks) {
                    if (checks.nonce !== 'nonce' || checks.code_verifier !== 'verifier') throw new Error('the checks were lost');
                    return { claims: () => ({ sub: 's1', email: 'ana@example.com', email_verified: true }) };
                }
            };
        }
    },
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { createFakeRedis } = require('./support/fakeRedis');

const C = '6f00000000000000000a0c01';
const CALLER = '6f00000000000000000a0011';
const CALLEE = '6f00000000000000000a0012';
const CHAT = '6f00000000000000000a0e01';
const REAL_URL = process.env.TEST_REDIS_URL || '';
const fake = createFakeRedis();

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const until = async (check) => {
    for (let left = 200; left > 0; left -= 1) {
        // eslint-disable-next-line no-await-in-loop
        if (await check()) return;
        // eslint-disable-next-line no-await-in-loop
        await pause(20);
    }
    throw new Error('it did not happen in time');
};

/* One server of the install: its own copy of every module, on the shared Redis and database. */
const boot = async () => {
    const server = {};
    jest.isolateModules(() => {
        server.cache = require('../Config/cache');
        server.relay = require('../Config/cache/relay');
        server.emitter = require('../event/socketEventEmitter');
        server.anyServer = require('../event/anyServer');
        server.calls = require('../socket/controller/callSocket');
        server.sse = require('../Modules/AIProjectGenerator/sseEmitter');
        server.progress = require('../Modules/Company/eventController');
        server.plans = require('../Modules/AIProjectGenerator/planStash');
        server.oidc = require('../Modules/SSO/oidc');
        server.once = require('../Config/cache/oncePerInstall').oncePerInstall;
        server.instance = require('../Config/instanceState');
        server.retiring = require('../middlewares/mongoConnector/retiring');
    });
    await server.cache.connect();
    await server.relay.connect(server.cache.redisUrl());
    server.stop = async () => {
        server.calls.__internals.reset();
        server.relay.disconnect();
        await server.cache.disconnect();
    };
    return server;
};

const person = (server, uid) => {
    const handlers = {};
    const heard = [];
    const socket = {
        id: `s-${uid.slice(-2)}-${Math.random()}`,
        user: { uid, aud: C },
        identity: { companyId: C, uid },
        nsp: { name: `/userid_${C}_${uid}` },
        rooms: new Set(),
        join: (room) => socket.rooms.add(room),
        leave: (room) => socket.rooms.delete(room),
        on: (event, handler) => { handlers[event] = handler; },
        emit: (event, payload) => heard.push({ event, payload }),
    };
    const namespace = { to: () => ({ emit: (event, payload) => heard.push({ event, payload }) }) };
    server.calls.callSocketHandler({ socket, namespace });
    return {
        send: (event, payload) => handlers[event](payload),
        got: (event) => heard.filter((entry) => entry.event === event).map(({ payload }) => payload),
    };
};

const stream = () => {
    const written = [];
    const closing = [];
    return { written, close: () => closing.forEach((handler) => handler()), req: (params) => ({ params, query: {}, on: (event, handler) => { if (event === 'close') closing.push(handler); }, setTimeout: () => {}, socket: { setTimeout: () => {} } }), res: { write: (text) => written.push(text), end: () => {}, on: () => {}, setHeader: () => {}, writeHead: () => {}, flushHeaders: () => {}, setTimeout: () => {} } };
};

let one;
let two;
let install = 0;

beforeAll(() => fake.start());
afterAll(() => fake.stop());

beforeEach(async () => {
    jest.resetModules();
    process.env.REDIS_URL = REAL_URL || fake.url();
    process.env.INSTANCE_ID = `two-${process.pid}-${install += 1}`;
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    [CALLER, CALLEE].forEach((userId) => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType: 3, status: 2, isDelete: false }));
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: CHAT, mainChat: true, AssigneeUserId: [CALLER, CALLEE], ProjectID: 'p', sprintId: 's', deletedStatusKey: 0 });
    [one, two] = [await boot(), await boot()];
    await until(async () => (await one.relay.hasOtherServers()) && (await two.relay.hasOtherServers()));
}, 30000);

afterEach(async () => {
    if (one.cache.isShared()) await one.cache.clearInstance();
    await Promise.all([one.stop(), two.stop()]);
    delete process.env.REDIS_URL;
    delete process.env.INSTANCE_ID;
});

describe('live updates', () => {
    it('reach the browsers of the other server once, and never what acts on a change', async () => {
        const [screensOne, screensTwo, actsOnTwo] = [[], [], []];
        one.anyServer.onAnyServer('task:update', (change) => screensOne.push(change));
        two.anyServer.onAnyServer('task:update', (change) => screensTwo.push(change));
        two.emitter.on('task:update', (change) => actsOnTwo.push(change));

        one.emitter.emit('update', { module: 'task', data: { _id: 't1', at: new Date(5) } });
        await until(() => screensTwo.length);
        await pause(50);

        expect(screensOne).toHaveLength(1);
        expect(screensTwo).toEqual([{ module: 'task', data: { _id: 't1', at: new Date(5) } }]);
        expect(actsOnTwo).toEqual([]);
    });
});

describe('a call between two servers', () => {
    const ring = async () => {
        const caller = person(one, CALLER);
        const callee = person(two, CALLEE);
        await caller.send('call:invite', { chatId: CHAT });
        await until(() => callee.got('call:incoming').length);
        return { caller, callee, callId: callee.got('call:incoming')[0].callId };
    };

    it('rings, is answered, carries signals both ways and is written once', async () => {
        const { caller, callee, callId } = await ring();
        const otherTab = person(one, CALLEE);
        expect(caller.got('call:ringing')).toEqual([{ callId, devices: 1, to: CALLEE }]);

        await callee.send('call:accept', { callId });
        await until(() => caller.got('call:accepted').length && otherTab.got('call:takenElsewhere').length);
        expect(callee.got('call:takenElsewhere')).toEqual([]);

        await caller.send('call:signal', { callId, kind: 'offer', payload: 1 });
        await callee.send('call:signal', { callId, kind: 'answer', payload: 2 });
        await until(() => callee.got('call:signal').length && caller.got('call:signal').length);

        await Promise.all([caller.send('call:end', { callId }), callee.send('call:end', { callId })]);
        await until(() => caller.got('call:ended').length && callee.got('call:ended').length);
        await pause(50);
        expect(caller.got('call:ended')).toHaveLength(1);
        expect(mockDb.store[SCHEMA_TYPE.COMMENTS]).toHaveLength(1);
        expect([one, two].map((server) => server.calls.__internals.calls.size)).toEqual([0, 0]);

        await caller.send('call:invite', { chatId: CHAT });
        await until(() => callee.got('call:incoming').length === 2);
    });

    it('keeps an answered call alive past its expiry, from either server', async () => {
        const { caller, callee, callId } = await ring();
        await callee.send('call:accept', { callId });
        await until(() => caller.got('call:accepted').length);
        for (const server of [one, two]) {
            const store = server.cache.durable('call');
            // eslint-disable-next-line no-await-in-loop
            expect(await store.extend(`call:${callId}`, await store.get(`call:${callId}`), 5)).toBe(true);
            // eslint-disable-next-line no-await-in-loop
            await server.calls.__internals.keepAlive();
            // eslint-disable-next-line no-await-in-loop
            expect(await store.expiresAt(`call:${callId}`) - Date.now()).toBeGreaterThan(100000);
        }
    });

    it('refuses a second call to a person who is busy on the other server', async () => {
        const { callee } = await ring();
        await callee.send('call:invite', { chatId: CHAT });
        expect(callee.got('call:error')).toEqual([expect.objectContaining({ code: 'BUSY_SELF' })]);
    });

    it('stops ringing there when the caller gives up here', async () => {
        const { caller, callee, callId } = await ring();
        await caller.send('call:cancel', { callId });
        await until(() => callee.got('call:cancelled').length);
        await callee.send('call:accept', { callId });
        expect(callee.got('call:accepted')).toEqual([]);
    });

    it('is still answered and hung up here after the other server stopped', async () => {
        const { caller, callee, callId } = await ring();
        await callee.send('call:accept', { callId });
        await until(() => caller.got('call:accepted').length);
        await one.stop();
        await callee.send('call:end', { callId });
        expect(callee.got('call:ended')).toHaveLength(1);
        expect(mockDb.store[SCHEMA_TYPE.COMMENTS]).toHaveLength(1);
        await one.cache.connect();
    });
});

describe('progress of a long request', () => {
    it('reaches a stream open on the other server', async () => {
        const { written, req, res } = stream();
        two.progress.handleEvents(req({ id: 'e1' }), res);
        one.progress.emitListener('e1', { step: 40 });
        await until(() => written.length);
        expect(written).toEqual(['data: {"data":{"step":40}}\n\n']);
    });

    it('is replayed to an AI build stream that opens on the other server after it began', async () => {
        const { written, req, res, close } = stream();
        one.sse.emit('job1', { step: 'first' });
        await pause(60);
        two.sse.handleEvents(req({ jobId: 'job1' }), res);
        await until(() => written.join('').includes('first'));
        await pause(60);
        one.sse.emit('job1', { step: 'second' });
        await until(() => written.join('').includes('second'));
        expect(written.join('').split('first')).toHaveLength(2);
        expect(written.join('').split('second')).toHaveLength(2);
        close();
    });
});

describe('what was started before a restart', () => {
    const restart = async () => {
        await one.stop();
        one = await boot();
    };
    const redirected = (handler, query) => new Promise((resolve) => { handler({ query, headers: {} }, { redirect: resolve }); });

    it('is a single sign-on that completes after it, once', async () => {
        mockDb.seed(SCHEMA_TYPE.SSO_CONFIGS, { deletedStatusKey: 0, isEnabled: true, provider: 'oidc', oidc: { issuer: 'https://idp.example' } });
        const state = await redirected(one.oidc.oidcInitiate, { companyId: C });
        await restart();
        const answers = await Promise.all([one, two].map(({ oidc }) => redirected(oidc.oidcCallback, { state, code: 'c' })));
        expect(answers.sort()).toEqual(['failed:state', 'signed-in:ana@example.com']);
    });

    it('is an AI plan that is still there to build, for one of two builds', async () => {
        const planId = await one.plans.rememberPlan({ uid: CALLER, companyId: C, plan: { name: 'Launch' } });
        await restart();
        expect((await one.plans.storedPlan({ uid: CALLER, companyId: C, planId })).plan).toEqual({ name: 'Launch' });
        const claims = await Promise.all([one, two].map(({ plans }) => plans.claimPlan({ uid: CALLER, planId })));
        expect(claims.filter(Boolean)).toHaveLength(1);
    });
});

describe('scheduled jobs', () => {
    it('run on one server for each time they are due', async () => {
        const run = jest.fn(async () => {});
        const due = new Date('2026-01-01T10:00:00Z');
        const next = new Date('2026-01-01T10:01:00Z');
        await Promise.all([one.once('job', due, run), two.once('job', new Date(due.getTime() + 40), run)]);
        expect(run).toHaveBeenCalledTimes(1);
        await Promise.all([one.once('job', next, run), two.once('job', next, run)]);
        expect(run).toHaveBeenCalledTimes(2);
    });

    it('run once for a job whose minute differs per server', async () => {
        const run = jest.fn(async () => {});
        await one.once('daily', new Date(), run, { everySeconds: 3600 });
        await two.once('daily', new Date(Date.now() + 1800000), run, { everySeconds: 3600 });
        expect(run).toHaveBeenCalledTimes(1);
    });
});

describe('what a server keeps for itself', () => {
    it('follows maintenance, a job that ran and a company being deleted on the other server', async () => {
        one.instance.setMaintenanceMode(true);
        one.instance.recordCronRun('nightly');
        one.retiring.markRetiring(C);
        await until(() => two.instance.state.maintenance && two.instance.state.cron.nightly && two.retiring.isRetiring(C));
        one.instance.setMaintenanceMode(false);
        one.retiring.clearRetiring(C);
        await until(() => !two.instance.state.maintenance && !two.retiring.isRetiring(C));
    });
});
