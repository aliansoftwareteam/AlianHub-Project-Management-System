require('./fixtures/mcpFlagsOff');
const crypto = require('crypto');
const verified = require('./fixtures/verifiedRequest');
const mockDb = require('./fixtures/fakeMongo').create();
const fakeMcpServer = require('./fixtures/fakeMcpServer');

/* Task 124: a built-in connector whose server address differs per connection, one that needs no sign-in, and one
 * reached by a pasted key. Nothing here is a real server, address or key. */

const mockRoles = {};
const mockWorld = { mcp: null, reached: [], registrations: [] };
const KEY = 'good-key-7f3a';
const ADDRESS_KEY = 'k-91c2';

const mockFetch = async (url, opts = {}) => {
    const target = new URL(url);
    const header = Object.entries(opts.headers || {}).find(([name]) => name.toLowerCase() === 'authorization');
    const bearer = header ? String(header[1]).replace(/^Bearer /, '') : '';
    mockWorld.reached.push({ host: target.hostname, authorization: header ? String(header[1]) : '' });
    const json = (status, body) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const serve = () => mockWorld.mcp.handle(fakeMcpServer.URL, opts);
    if (['mcp.one.test', 'mcp.two.test'].includes(target.hostname)) return bearer === KEY ? serve() : { status: 401, headers: {}, body: '' };
    if (target.hostname === 'mcp.open.test') return serve();
    if (target.hostname.endsWith('.keyed.test')) return target.searchParams.get('key') === ADDRESS_KEY ? serve() : { status: 401, headers: {}, body: '' };
    if (`${target.origin}${target.pathname}` === 'https://auth.org.test/register') {
        mockWorld.registrations.push(JSON.parse(opts.data));
        return json(201, { client_id: 'org-client' });
    }
    return json(404, {});
};

jest.mock('../Modules/Connectors/registry', () => {
    const actual = jest.requireActual('../Modules/Connectors/registry');
    return { ...actual.createRegistry({ dir: require('path').join(__dirname, 'fixtures', 'connectors-vars') }), createRegistry: actual.createRegistry, scopesIn: actual.scopesIn, SIGN_IN: actual.SIGN_IN };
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

const logger = require('../Config/loggerConfig');
const socketEmitter = require('../event/socketEventEmitter');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const ctrl = require('../Modules/Connectors/connectorsController');
const registry = require('../Modules/Connectors/registry');
const endpoint = require('../Modules/Connectors/endpoint');
const { validate } = require('../Modules/Connectors/validate');
const { resolveConnection } = require('../Modules/Connectors/resolveConnection');

const C = '6f0000000000000000000c24';
const MEMBER = '6f0000000000000000000a24';
const SESSION = '6e0000000000000000000024';
const ENV = {
    CONNECTORS: 'regional,openplain,zonekey,orgsso', SECRETS_STORE: 'true', SECRETS_KEY: crypto.randomBytes(24).toString('hex'), AGENT_TAINT_ROUTING: 'on',
    APIURL: 'http://localhost:4000/', WEBURL: 'http://localhost:8080', CORS_ORIGINS: '', JWT_SECRET: crypto.randomBytes(24).toString('hex'),
};
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));

const fixture = (id) => require(`./fixtures/connectors-vars/${id}`);
const rows = (type) => mockDb.store[type] || [];
const liveRow = (provider) => rows(SCHEMA_TYPE.CONNECTOR_CONNECTIONS).find((r) => r.userId === MEMBER && r.provider === provider && r.deletedStatusKey !== 1);
const res = () => {
    const r = { code: 200, body: null };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    r.json = r.send;
    r.set = () => r;
    return r;
};
const call = async (handler, { body = {}, params = {} } = {}) => {
    const r = res();
    await handler(verified({ headers: { companyid: C, origin: ENV.WEBURL }, uid: MEMBER, sessionId: SESSION, body, params, query: {} }), r);
    return r;
};
const connect = (provider, vars) => call(ctrl.connect, { params: { provider }, body: { vars } });
const paste = (provider, token, vars) => call(ctrl.saveToken, { params: { provider }, body: { token, vars } });
const reachedHosts = () => mockWorld.reached.map((entry) => entry.host);
const everythingKept = () => JSON.stringify([mockDb.store, [logger.info, logger.error, logger.warn].map((fn) => fn.mock.calls), socketEmitter.emit.mock.calls]);
const storeWithoutSecrets = () => JSON.stringify(Object.entries(mockDb.store).filter(([type]) => type !== SCHEMA_TYPE.SECRETS));

beforeEach(() => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockWorld.mcp = fakeMcpServer.create();
    mockWorld.reached = [];
    mockWorld.registrations = [];
    mockRoles[C] = { [MEMBER]: 3 };
});

afterAll(() => Object.keys(ENV).forEach((k) => { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; }));

describe('a definition with an address per connection, no sign-in or a key', () => {
    it('is accepted when every address it can make is on its hosts', () => {
        ['regional', 'openplain', 'zonekey', 'orgsso'].forEach((id) => expect({ id, problems: validate(fixture(id)) }).toEqual({ id, problems: [] }));
    });

    it('refuses a choice, a template or a pattern host that is not on its hosts', () => {
        const regional = fixture('regional');
        expect(validate({ ...regional, mcp: { ...regional.mcp, vars: { site: { choices: ['one.test', 'evil.test'] } } } })).toContain('mcp.url host mcp.evil.test is not in egressHosts');
        expect(validate({ ...regional, mcp: { url: 'https://mcp.{site}/mcp' } })).toContain('mcp.url names {site}, which mcp.vars does not declare');
        expect(validate({ ...fixture('zonekey'), egressHosts: ['mcp.keyed.test'] })).toContain('mcp.vars.address needs a *. host pattern in egressHosts');
        expect(validate({ ...fixture('openplain'), egressHosts: ['*.open.test'] })).toContain('a *. host in egressHosts needs mcp.vars to fill it');
        expect(validate({ ...fixture('openplain'), egressHosts: ['*.test'] })).toContain('egressHosts entry *.test must be *. and at least two labels');
    });

    it('refuses a secret address on a connection that signs in, and a no-sign-in provider that declares a sign-in', () => {
        const orgsso = fixture('orgsso');
        expect(validate({ ...orgsso, mcp: { url: '{address}', vars: { address: { url: true, secret: true } } }, egressHosts: ['*.org.test', 'auth.org.test'] }))
            .toContain('a secret mcp.vars entry needs auth.none, auth.personalToken or auth.discover');
        expect(validate({ ...fixture('openplain'), auth: { none: true, authorizeUrl: 'https://mcp.open.test/authorize' } })).toContain('auth.none leaves out auth.authorizeUrl');
    });

    it('offers each the one way it signs in, and never OAuth to a key-only provider', () => {
        expect(registry.signIns('openplain', { companyApps: [] })).toEqual(['none']);
        expect(registry.signIns('zonekey', { companyApps: [] })).toEqual(['none']);
        expect(registry.signIns('regional', { companyApps: ['regional'] })).toEqual(['token']);
        expect(registry.signIns('orgsso', { companyApps: [] })).toEqual(['oauth']);
    });

    it('never lets a value change the host: no dot, slash, port, user or other site', () => {
        const orgsso = fixture('orgsso');
        expect(endpoint.resolve(orgsso, { org: 'acme' })).toEqual({ url: 'https://mcp.org.test/acme', hosts: ['mcp.org.test'] });
        ['acme/../x', 'evil.test', 'a b', 'a?x=1', 'a#b', ''].forEach((org) => expect(() => endpoint.resolve(orgsso, { org })).toThrow(endpoint.EndpointError));
        const zonekey = fixture('zonekey');
        expect(endpoint.resolve(zonekey, { address: `https://acme.keyed.test/mcp?key=${ADDRESS_KEY}` }).hosts).toEqual(['acme.keyed.test']);
        ['https://a.b.keyed.test/mcp', 'https://keyed.test/mcp', 'https://keyed.test.evil.test/mcp', 'http://acme.keyed.test/mcp', 'https://u@acme.keyed.test/mcp', 'https://acme.keyed.test:8443/mcp']
            .forEach((address) => expect(() => endpoint.resolve(zonekey, { address })).toThrow(endpoint.EndpointError));
        expect(() => endpoint.resolve(fixture('regional'), { site: 'evil.test' })).toThrow(endpoint.EndpointError);
    });
});

describe('a server that needs no sign-in', () => {
    it('connects after one listing, holds no token, and is called without Authorization', async () => {
        const out = await connect('openplain');
        expect(out.code).toBe(200);
        expect(out.body.data.connection).toMatchObject({ provider: 'openplain', connected: true, signIn: 'no_sign_in' });
        expect(liveRow('openplain')).toMatchObject({ signIn: 'no_sign_in', handles: {}, status: 'connected' });
        expect(mockWorld.mcp.requests.every((request) => request.authorization === '')).toBe(true);

        const conn = await resolveConnection({ companyId: C, userId: MEMBER, provider: 'openplain' });
        await expect(conn.getAccessToken()).resolves.toBeNull();
        await expect(endpoint.fixedOr(registry.get('openplain'), { companyId: C, connectionId: conn.connectionId })).resolves.toEqual({ url: 'https://mcp.open.test/mcp', hosts: ['mcp.open.test'] });
    });

    it('lists its tools on its page and ends like any other connection', async () => {
        await connect('openplain');
        const row = liveRow('openplain');
        const listed = await call(ctrl.connectionTools, { params: { id: String(row._id) } });
        expect(listed.code).toBe(200);
        expect(listed.body.data.tools.map((tool) => tool.tool)).toEqual(expect.arrayContaining(['search_notes', 'create_note']));

        const ended = await call(ctrl.disconnect, { params: { id: String(row._id) } });
        expect(ended.code).toBe(200);
        expect(liveRow('openplain')).toBeUndefined();
        expect(socketEmitter.emit).toHaveBeenCalledWith('update', expect.objectContaining({ data: expect.objectContaining({ provider: 'openplain', change: 'disconnected' }) }));
    });

    it('keeps an address that carries a key in the secrets store, never on the row, a log or an event', async () => {
        const out = await connect('zonekey', { address: `https://acme.keyed.test/mcp?key=${ADDRESS_KEY}` });
        expect(out.code).toBe(200);
        expect(out.body.data.connection.vars).toBeUndefined();
        expect(liveRow('zonekey').handles.endpoint).toEqual(expect.any(String));
        expect(storeWithoutSecrets()).not.toContain(ADDRESS_KEY);
        expect(everythingKept()).not.toContain(`key=${ADDRESS_KEY}`);

        const conn = await resolveConnection({ companyId: C, userId: MEMBER, provider: 'zonekey' });
        await expect(endpoint.fixedOr(registry.get('zonekey'), { companyId: C, connectionId: conn.connectionId })).resolves.toEqual({ url: `https://acme.keyed.test/mcp?key=${ADDRESS_KEY}`, hosts: ['acme.keyed.test'] });
    });

    it('refuses an address off its hosts without contacting it, and one whose server refuses', async () => {
        for (const address of ['https://evil.test/mcp', 'https://a.b.keyed.test/mcp', 'http://acme.keyed.test/mcp']) {
            // eslint-disable-next-line no-await-in-loop
            const out = await connect('zonekey', { address });
            expect({ address, code: out.code, reason: out.body.code }).toEqual({ address, code: 400, reason: 'bad_vars' });
        }
        expect(reachedHosts()).toEqual([]);
        const refused = await connect('zonekey', { address: 'https://acme.keyed.test/mcp?key=wrong' });
        expect(refused.code).toBe(400);
        expect(refused.body.code).toBe('server_refused');
        expect(liveRow('zonekey')).toBeUndefined();
    });
});

describe('a server reached by a pasted key at the address the member chose', () => {
    it('checks the key at that site before keeping it, sends it as a Bearer token, and never logs it', async () => {
        const out = await paste('regional', KEY, { site: 'two.test' });
        expect(out.code).toBe(200);
        expect(out.body.data).toMatchObject({ provider: 'regional', connected: true, signIn: 'personal_token', vars: { site: 'two.test' } });
        expect(reachedHosts().every((host) => host === 'mcp.two.test')).toBe(true);
        expect(mockWorld.mcp.requests.every((request) => request.authorization === `Bearer ${KEY}`)).toBe(true);
        expect(storeWithoutSecrets()).not.toContain(KEY);
        expect(JSON.stringify([logger.info, logger.error, logger.warn].map((fn) => fn.mock.calls))).not.toContain(KEY);

        const conn = await resolveConnection({ companyId: C, userId: MEMBER, provider: 'regional' });
        await expect(conn.getAccessToken()).resolves.toBe(KEY);
        await expect(endpoint.fixedOr(registry.get('regional'), { companyId: C, connectionId: conn.connectionId })).resolves.toEqual({ url: 'https://mcp.two.test/mcp', hosts: ['mcp.two.test'] });
    });

    it('refuses a key the server does not accept, and a site it does not name, keeping nothing', async () => {
        const wrong = await paste('regional', 'not-the-key', { site: 'one.test' });
        expect(wrong.code).toBe(400);
        expect(wrong.body.code).toBe('token_refused');
        mockWorld.reached = [];
        const elsewhere = await paste('regional', KEY, { site: 'evil.test' });
        expect(elsewhere.code).toBe(400);
        expect(elsewhere.body.code).toBe('bad_vars');
        expect(reachedHosts()).toEqual([]);
        expect(liveRow('regional')).toBeUndefined();
    });

    it('is not started through OAuth', async () => {
        const out = await connect('regional', { site: 'one.test' });
        expect(out.code).toBe(409);
        expect(out.body.code).toBe('token_only');
    });
});

describe('a server that signs in by OAuth at an address per organisation', () => {
    it('keeps the organisation on the attempt and refuses one that is not a name', async () => {
        const bad = await connect('orgsso', { org: 'evil.test/x' });
        expect(bad.code).toBe(400);
        expect(bad.body.code).toBe('bad_vars');
        const out = await connect('orgsso', { org: 'acme' });
        expect(out.code).toBe(200);
        expect(out.body.data.url).toMatch(/^https:\/\/auth\.org\.test\/authorize\?/);
        expect(liveRow('orgsso').oauth.vars).toEqual({ org: 'acme' });
    });
});
