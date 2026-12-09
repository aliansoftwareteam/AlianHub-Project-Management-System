require('./fixtures/mcpFlagsOff');
const crypto = require('crypto');
const verified = require('./fixtures/verifiedRequest');
const mockDb = require('./fixtures/fakeMongo').create();
const fakeMcpServer = require('./fixtures/fakeMcpServer');

/* A server reached at an address each person pastes, with its key in it, that names its own sign-in (Zoho's MCP
 * servers). The address goes to the secrets store before consent, so every way an attempt can end must retire it
 * unless the connection keeps it. Nothing here is a real server, address or key. */

const mockRoles = {};
const mockWorld = { mcp: null, account: 'acct-1', registrations: 0 };

const mockFetch = async (url, opts = {}) => {
    const target = new URL(url);
    const json = (status, body) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (target.hostname === 'acme.zone.test' && target.pathname.startsWith('/.well-known/oauth-protected-resource')) return json(200, { authorization_servers: ['https://mcp.zone.test'] });
    if (target.hostname === 'mcp.zone.test' && target.pathname.startsWith('/.well-known/oauth-authorization-server')) {
        return json(200, { authorization_endpoint: 'https://mcp.zone.test/authorize', token_endpoint: 'https://mcp.zone.test/token', registration_endpoint: 'https://mcp.zone.test/register', code_challenge_methods_supported: ['S256'] });
    }
    if (`${target.origin}${target.pathname}` === 'https://mcp.zone.test/register') {
        mockWorld.registrations += 1;
        return json(201, { client_id: `zone-client-${mockWorld.registrations}` });
    }
    if (`${target.origin}${target.pathname}` === 'https://mcp.zone.test/token') return json(200, { access_token: `at-${crypto.randomBytes(4).toString('hex')}`, token_type: 'Bearer', expires_in: 3600, user_id: mockWorld.account });
    if (target.hostname === 'acme.zone.test') return mockWorld.mcp.handle(fakeMcpServer.URL, opts);
    if (`${target.origin}${target.pathname}` === 'https://api.ahrefs.com/mcp/register') return json(201, { client_id: 'ahrefs-client' });
    if (`${target.origin}${target.pathname}` === 'https://ahrefs.com/oauth/token') return json(200, { access_token: 'ahrefs-at', token_type: 'Bearer', expires_in: 3600, user_id: 'ahrefs-user' });
    return json(404, {});
};

jest.mock('../Modules/Connectors/registry', () => {
    const actual = jest.requireActual('../Modules/Connectors/registry');
    return { ...actual.createRegistry({ dir: require('path').join(__dirname, 'fixtures', 'connectors-discover') }), createRegistry: actual.createRegistry, scopesIn: actual.scopesIn, SIGN_IN: actual.SIGN_IN };
});
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: jest.fn(async (companyId, uid) => { const roles = mockRoles[companyId] || {}; return uid in roles ? roles[uid] : null; }),
    isPrivileged: (roleType) => roleType === 1 || roleType === 2,
    evaluatePermission: jest.fn(async () => true), isWritable: (p) => p === true || p === 1 || p === 2, isReadable: (p) => p !== null && p !== undefined && p !== 0,
}));
jest.mock('../Modules/Agents/engine/safeFetch', () => ({
    ...jest.requireActual('../Modules/Agents/engine/safeFetch'),
    safeFetch: jest.fn((url, opts) => mockFetch(url, opts)),
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const store = require('../Config/secrets');
const ctrl = require('../Modules/Connectors/connectorsController');
const connection = require('../Modules/Connectors/connection');
const discovery = require('../Modules/Connectors/discovery');
const { resolveConnection } = require('../Modules/Connectors/resolveConnection');

const C = '6f0000000000000000000c25';
const MEMBER = '6f0000000000000000000a25';
const SESSION = '6e0000000000000000000025';
const ADDRESS = 'https://acme.zone.test/mcp?key=k-5d1e';
const ENV = {
    CONNECTORS: 'mailish,crmish,ahrefs', SECRETS_STORE: 'true', SECRETS_KEY: crypto.randomBytes(24).toString('hex'), AGENT_TAINT_ROUTING: 'on',
    APIURL: 'http://localhost:4000/', WEBURL: 'http://localhost:8080', CORS_ORIGINS: '', JWT_SECRET: crypto.randomBytes(24).toString('hex'),
};
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));

const T = SCHEMA_TYPE.CONNECTOR_CONNECTIONS;
const rowsOf = (provider) => (mockDb.store[T] || []).filter((r) => r.userId === MEMBER && r.provider === provider);
const liveRow = (provider) => rowsOf(provider).find((r) => r.deletedStatusKey !== 1);
const secretRow = (handle) => (mockDb.store[SCHEMA_TYPE.SECRETS] || []).find((r) => r.handle === handle);
const isRetired = (handle) => Boolean(secretRow(handle) && secretRow(handle).revokedAt);
const res = () => {
    const r = { code: 200, body: null };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    r.json = r.send;
    r.set = () => r;
    r.redirect = (code, url) => { r.code = code; r.location = url; return r; };
    return r;
};
const call = async (handler, { body = {}, params = {}, query = {}, sessionId = SESSION } = {}) => {
    const r = res();
    await handler(verified({ headers: { companyid: C, origin: ENV.WEBURL }, uid: MEMBER, sessionId, body, params, query }), r);
    return r;
};
const start = async (provider = 'mailish', vars = { address: ADDRESS }) => {
    const out = await call(ctrl.connect, { params: { provider }, body: { vars } });
    expect(out.code).toBe(200);
    const state = new URL(out.body.data.url).searchParams.get('state');
    return { state, handle: liveRow(provider).oauth.endpoint };
};
const finish = (provider, state, opts = {}) => call(ctrl.complete, { params: { provider }, body: { state, code: 'code-1' }, ...opts });

beforeEach(() => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    discovery.cache.clear();
    mockWorld.mcp = fakeMcpServer.create();
    mockWorld.account = 'acct-1';
    mockRoles[C] = { [MEMBER]: 3 };
});

afterAll(() => Object.keys(ENV).forEach((k) => { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; }));

describe('signing in at a pasted address', () => {
    it('keeps the address in the secrets store and on the connection once the sign-in completes', async () => {
        const { state, handle } = await start();
        expect(handle).toBeTruthy();
        expect(JSON.stringify(mockDb.store[T])).not.toContain('k-5d1e');
        const out = await finish('mailish', state);
        expect(out.code).toBe(200);
        const row = liveRow('mailish');
        expect(row).toMatchObject({ status: 'connected', account: expect.objectContaining({ id: 'acct-1' }) });
        expect(row.handles.endpoint).toBe(handle);
        expect(row.oauth).toBeUndefined();
        expect(isRetired(handle)).toBe(false);
    });

    it('reconnects to another account and keeps only the newest address', async () => {
        const first = await start();
        await finish('mailish', first.state);
        mockWorld.account = 'acct-2';
        const second = await start();
        expect((await finish('mailish', second.state)).code).toBe(200);
        expect(liveRow('mailish').account.id).toBe('acct-2');
        expect(liveRow('mailish').handles.endpoint).toBe(second.handle);
        expect(isRetired(first.handle)).toBe(true);
    });
});

describe('a grant with no refresh token', () => {
    it('is kept until its access token expires, then the connection is marked broken', async () => {
        const { state } = await start();
        await finish('mailish', state);
        const row = liveRow('mailish');
        expect(row.handles.refresh).toBeUndefined();
        const use = () => resolveConnection({ companyId: C, userId: MEMBER, provider: 'mailish' }).then((c) => c.getAccessToken());
        await expect(use()).resolves.toMatch(/^at-/);
        row.accessExpiresAt = new Date(Date.now() - 1000);
        await expect(use()).rejects.toBeTruthy();
        expect(liveRow('mailish').status).toBe('broken');
    });
});

describe('Ahrefs, which issues no refresh token', () => {
    it('connects through its own definition, keeps the access token alone, and is marked broken once it expires', async () => {
        const started = await call(ctrl.connect, { params: { provider: 'ahrefs' }, body: {} });
        expect(started.code).toBe(200);
        const consent = new URL(started.body.data.url);
        expect(consent.origin + consent.pathname).toBe('https://app.ahrefs.com/web/oauth/authorize');
        expect((await finish('ahrefs', consent.searchParams.get('state'))).code).toBe(200);
        const row = liveRow('ahrefs');
        expect(row.status).toBe('connected');
        expect(Object.keys(row.handles)).toEqual(['access']);
        const use = () => resolveConnection({ companyId: C, userId: MEMBER, provider: 'ahrefs' }).then((c) => c.getAccessToken());
        await expect(use()).resolves.toBe('ahrefs-at');
        row.accessExpiresAt = new Date(Date.now() - 1000);
        await expect(use()).rejects.toBeTruthy();
        expect(liveRow('ahrefs').status).toBe('broken');
    });
});

describe('an attempt that never completes retires the address it kept', () => {
    it('when the person cancels at the provider', async () => {
        const { state, handle } = await start();
        const out = await call(ctrl.callback, { params: { provider: 'mailish' }, query: { state, error: 'access_denied' } });
        expect(out.location).toContain('result=error');
        expect(isRetired(handle)).toBe(true);
    });

    it('when the completion is refused before the exchange', async () => {
        const { state, handle } = await start();
        const out = await finish('mailish', state, { sessionId: '6e00000000000000000000ff' });
        expect(out.code).toBe(400);
        expect(isRetired(handle)).toBe(true);
    });

    it('when the member is removed mid-attempt', async () => {
        const { handle } = await start();
        await connection.endForMember(C, MEMBER);
        expect(isRetired(handle)).toBe(true);
        expect(liveRow('mailish')).toBeUndefined();
    });

    it('when the person disconnects an attempt that holds nothing else', async () => {
        const { handle } = await start();
        const out = await call(ctrl.disconnect, { params: { id: String(liveRow('mailish')._id) }, body: {} });
        expect(out.code).toBe(200);
        expect(isRetired(handle)).toBe(true);
    });
});

describe('an address shared by two apps of one server', () => {
    it('is offered to the other app as known without reading the stored address', async () => {
        const { state } = await start();
        await finish('mailish', state);
        const resolve = jest.spyOn(store, 'resolve');
        const listed = await call(ctrl.list);
        const crm = listed.body.data.providers.find((p) => p.provider === 'crmish');
        expect(crm.vars).toEqual([expect.objectContaining({ name: 'address', known: true })]);
        expect(resolve).not.toHaveBeenCalled();
        resolve.mockRestore();
    });

    it('is reused for the other app with no address given', async () => {
        const first = await start();
        await finish('mailish', first.state);
        const out = await call(ctrl.connect, { params: { provider: 'crmish' }, body: {} });
        expect(out.code).toBe(200);
    });

    it('is asked for again when the app that holds it is broken', async () => {
        const first = await start();
        await finish('mailish', first.state);
        liveRow('mailish').status = 'broken';
        const out = await call(ctrl.connect, { params: { provider: 'crmish' }, body: {} });
        expect(out.code).toBe(400);
        const listed = await call(ctrl.list);
        expect(listed.body.data.providers.find((p) => p.provider === 'crmish').vars[0].known).toBeUndefined();
    });

    it('is asked for again once the app that held it is disconnected', async () => {
        const first = await start();
        await finish('mailish', first.state);
        expect((await call(ctrl.disconnect, { params: { id: String(liveRow('mailish')._id) }, body: {} })).code).toBe(200);
        expect(isRetired(first.handle)).toBe(true);
        const out = await call(ctrl.connect, { params: { provider: 'crmish' }, body: {} });
        expect(out.code).toBe(400);
        const listed = await call(ctrl.list);
        expect(listed.body.data.providers.find((p) => p.provider === 'crmish').vars[0].known).toBeUndefined();
    });
});
