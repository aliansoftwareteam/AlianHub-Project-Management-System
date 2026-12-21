const { createApi, companyIdsFromToken } = require('../agents-app/main/helpers/api');

const COMPANY = '6f00000000000000000000c1';
const OTHER = '6f00000000000000000000c2';
const LOCAL = 'http://localhost:4000';

const jwtFor = (payload) => `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;
const ACCESS = jwtFor({ uid: 'u1', aud: `${COMPANY},${OTHER}` });
const ACCESS_2 = jwtFor({ uid: 'u1', aud: COMPANY, n: 2 });

const memorySecrets = (start = {}) => {
    let session = { accessToken: null, refreshToken: null, userId: null, ...start };
    return {
        setSession: jest.fn((next) => { session = { ...session, ...next }; return { persisted: true }; }),
        accessToken: () => session.accessToken,
        refreshToken: () => session.refreshToken,
        userId: () => session.userId,
    };
};

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

const route = (handlers) => jest.fn(async (url, options) => {
    const key = `${options.method} ${url.replace(LOCAL, '')}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`unexpected ${key}`);
    return typeof handler === 'function' ? handler(options) : handler;
});

describe('the session token', () => {
    it('names the workspaces in its audience', () => {
        expect(companyIdsFromToken(ACCESS)).toEqual([COMPANY, OTHER]);
        expect(companyIdsFromToken('not-a-token')).toEqual([]);
    });
});

describe('signing in', () => {
    it('trades the code and verifier for a session through the tracker endpoint', async () => {
        const secrets = memorySecrets();
        const fetchImpl = route({ 'POST /api/v1/auth/loginAuthTracker': reply(200, { uid: 'u1', accessToken: ACCESS, refreshToken: 'r1' }) });
        const api = createApi({ fetchImpl, secrets, workspace: () => LOCAL });
        expect(await api.exchangeCode({ code: 'c1', userId: 'u1', verifier: 'v1' })).toEqual({ ok: true, userId: 'u1', persisted: true });
        expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ code: 'c1', userId: 'u1', codeVerifier: 'v1' });
        expect(secrets.setSession).toHaveBeenCalledWith({ accessToken: ACCESS, refreshToken: 'r1', userId: 'u1' });
    });

    it('reports a refused code', async () => {
        const fetchImpl = route({ 'POST /api/v1/auth/loginAuthTracker': reply(400, { message: 'Invalid' }) });
        const api = createApi({ fetchImpl, secrets: memorySecrets(), workspace: () => LOCAL });
        expect(await api.exchangeCode({ code: 'c', userId: 'u', verifier: 'v' })).toEqual({ ok: false });
    });
});

describe('registering this computer', () => {
    const body = { installId: 'i'.repeat(32), name: 'DESK-1', appVersion: '0.1.0' };

    it('posts the install id with the session and workspace headers', async () => {
        const secrets = memorySecrets({ accessToken: ACCESS, refreshToken: 'r1', userId: 'u1' });
        const fetchImpl = route({ 'POST /api/v2/agents/computers': reply(200, { status: true, data: { computer: { _id: 'pc1', name: 'DESK-1' } } }) });
        const api = createApi({ fetchImpl, secrets, workspace: () => LOCAL });
        expect(await api.registerComputer(body)).toEqual({ outcome: 'ok', computer: { _id: 'pc1', name: 'DESK-1' } });
        const [, options] = fetchImpl.mock.calls[0];
        expect(options.headers.Authorization).toBe(`Bearer ${ACCESS}`);
        expect(options.headers.companyid).toBe(COMPANY);
        expect(JSON.parse(options.body)).toEqual(body);
    });

    it('says when the computer was removed', async () => {
        const fetchImpl = route({ 'POST /api/v2/agents/computers': reply(410, { status: false }) });
        const api = createApi({ fetchImpl, secrets: memorySecrets({ accessToken: ACCESS, refreshToken: 'r1' }), workspace: () => LOCAL });
        expect((await api.registerComputer(body)).outcome).toBe('removed');
    });

    it('renews an expired access token once and keeps the rotated refresh token', async () => {
        const secrets = memorySecrets({ accessToken: ACCESS, refreshToken: 'r1', userId: 'u1' });
        let calls = 0;
        const fetchImpl = route({
            'POST /api/v2/agents/computers': () => (calls++ === 0 ? reply(401, {}) : reply(200, { data: { computer: { _id: 'pc1' } } })),
            'POST /api/v2/generateToken': (options) => {
                expect(options.headers['refresh-token']).toBe('r1');
                return reply(200, { token: ACCESS_2, refreshToken: 'r2' });
            },
        });
        const api = createApi({ fetchImpl, secrets, workspace: () => LOCAL });
        expect((await api.registerComputer(body)).outcome).toBe('ok');
        expect(secrets.refreshToken()).toBe('r2');
        expect(fetchImpl.mock.calls[2][1].headers.Authorization).toBe(`Bearer ${ACCESS_2}`);
    });

    it('signs out when the session has ended on the server', async () => {
        const fetchImpl = route({
            'POST /api/v2/agents/computers': reply(401, {}),
            'POST /api/v2/generateToken': reply(400, { isLogout: true }),
        });
        const api = createApi({ fetchImpl, secrets: memorySecrets({ accessToken: ACCESS, refreshToken: 'r1' }), workspace: () => LOCAL });
        expect((await api.registerComputer(body)).outcome).toBe('signedOut');
    });

    it('treats no answer as a failure, not a sign-out', async () => {
        const fetchImpl = jest.fn().mockRejectedValue(new TypeError('fetch failed'));
        const api = createApi({ fetchImpl, secrets: memorySecrets({ accessToken: ACCESS, refreshToken: 'r1' }), workspace: () => LOCAL });
        expect((await api.registerComputer(body)).outcome).toBe('failed');
    });
});

describe('the sign of life', () => {
    it.each([
        [200, 'ok'],
        [404, 'unknown'],
        [410, 'removed'],
    ])('answers %i with %s', async (status, outcome) => {
        const fetchImpl = route({ 'POST /api/v2/agents/computers/pc1/alive': reply(status, {}) });
        const api = createApi({ fetchImpl, secrets: memorySecrets({ accessToken: ACCESS, refreshToken: 'r1' }), workspace: () => LOCAL });
        expect(await api.sendAlive('pc1', '0.1.0')).toEqual({ outcome });
        expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ appVersion: '0.1.0' });
    });
});

describe('agents, choices and stop', () => {
    const AGENT = '6f00000000000000000000a1';
    const signedIn = (handlers) => {
        const fetchImpl = route(handlers);
        return { fetchImpl, api: createApi({ fetchImpl, secrets: memorySecrets({ accessToken: ACCESS, refreshToken: 'r1' }), workspace: () => LOCAL }) };
    };

    it('lists the agents for this PC and switches one on', async () => {
        const agent = { _id: AGENT, name: 'Writer', mine: true, on: true, heldBack: null };
        const { api, fetchImpl } = signedIn({
            'GET /api/v2/agents/on-computer?computerId=pc1': reply(200, { status: true, data: { agents: [agent] } }),
            [`PUT /api/v2/agents/computers/pc1/agents/${AGENT}`]: reply(200, { status: true, data: { agent: { ...agent, on: false } } }),
        });
        expect(await api.agentsOnComputer('pc1')).toEqual({ outcome: 'ok', agents: [agent] });
        expect(await api.switchAgent('pc1', AGENT, false)).toEqual({ outcome: 'ok', agent: { ...agent, on: false } });
        expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ on: false });
    });

    it('reads and saves what an agent may do; "Ask me about everything" is one call', async () => {
        const choices = { agentId: AGENT, kinds: [{ kind: 'comment', choice: 'ask', locked: false }] };
        const { api, fetchImpl } = signedIn({
            [`GET /api/v2/agents/${AGENT}/choices`]: reply(200, { status: true, data: choices }),
            [`PUT /api/v2/agents/${AGENT}/choices`]: reply(200, { status: true, data: choices }),
        });
        expect(await api.getChoices(AGENT)).toEqual({ outcome: 'ok', choices });
        await api.saveChoices(AGENT, { choices: { comment: 'never' } });
        await api.saveChoices(AGENT, { askAll: true });
        expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ choices: { comment: 'never' } });
        expect(JSON.parse(fetchImpl.mock.calls[2][1].body)).toEqual({ askAll: true });
    });

    it('says when the person may not see or change the choices, or the agent is off here', async () => {
        const { api } = signedIn({
            [`GET /api/v2/agents/${AGENT}/choices`]: reply(403, { status: false }),
            'POST /api/v2/agents/runs/r1/take': reply(403, { status: false, message: 'This agent is switched off on this computer.' }),
        });
        expect(await api.getChoices(AGENT)).toEqual({ outcome: 'refused', choices: null });
        expect((await api.takeRun('r1', 'pc1')).outcome).toBe('refused');
    });

    it('stops a job the same way as Stop in AlianHub', async () => {
        const { api } = signedIn({ 'POST /api/v2/agents/runs/r1/stop': reply(200, { status: true }) });
        expect(await api.stopRun('r1')).toEqual({ outcome: 'ok' });
    });
});
