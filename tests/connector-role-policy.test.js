const crypto = require('crypto');

const mockDb = require('./fixtures/fakeMongo').create();
const mockRoles = {};

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0 } }));
jest.mock('../Modules/Agents/permissions', () => ({ holderMay: jest.fn(async () => ({ allowed: true, reason: '', permission: null })), REASON: 'permission_denied' }));
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: jest.fn(async (companyId, uid) => { const roles = mockRoles[companyId] || {}; return uid in roles ? roles[uid] : null; }),
    isPrivileged: (roleType) => roleType === 1 || roleType === 2,
    evaluatePermission: jest.fn(async () => true), isWritable: (p) => p === true || p === 1 || p === 2, isReadable: (p) => p !== null && p !== undefined && p !== 0,
}));
jest.mock('../Modules/Inbox/helpers/workspaceNotice', () => ({ ownersAndAdmins: jest.fn(async () => []), sendNotice: jest.fn(async () => {}), clearAnswered: jest.fn(async () => {}) }));
jest.mock('../Modules/Connectors/tools', () => {
    const real = jest.requireActual('../Modules/Connectors/tools');
    return { ...real, ...real.make(require('path').join(__dirname, 'fixtures', 'connectors-mcp')) };
});
jest.mock('../Modules/Connectors/registry', () => {
    const actual = jest.requireActual('../Modules/Connectors/registry');
    return { ...actual.createRegistry({ dir: require('path').join(__dirname, 'fixtures', 'connectors-mcp') }), createRegistry: actual.createRegistry, SIGN_IN: actual.SIGN_IN };
});
jest.mock('../Modules/Agents/engine/safeFetch', () => ({
    ...jest.requireActual('../Modules/Agents/engine/safeFetch'),
    safeFetch: jest.fn(),
}));

const verified = require('./fixtures/verifiedRequest');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const store = require('../Config/secrets');
const { sendNotice } = require('../Modules/Inbox/helpers/workspaceNotice');
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const ctrl = require('../Modules/Connectors/connectorsController');
const connection = require('../Modules/Connectors/connection');
const policy = require('../Modules/Connectors/connectPolicy');
const runner = require('../Modules/Connectors/toolRunner');
const fakeMcpServer = require('./fixtures/fakeMcpServer');
const migration = require('../migrations/090-connector-connect-approvals');
const { buildContext } = require('../migrations');

const entries = (kind) => ((mockDb.store[SCHEMA_TYPE.SETTINGS] || []).find((doc) => doc.name === policy.DOC) || { settings: [] }).settings.filter((e) => e.kind === kind);

/* An owner or admin decides who may connect each app: Always allow, Needs approval or Block, for the Member and Guest
 * roles and for one person. Owners and admins are never held to it (task 116). */

const C = '6f0000000000000000000c51';
const OWNER = '6f0000000000000000000a51';
const ADMIN = '6f0000000000000000000a52';
const MAYA = '6f0000000000000000000a53';
const RAVI = '6f0000000000000000000a54';
const P = 'notesmcp';
const CUSTOM = 'custom_6f0000000000000000000e51';
const SEARCH = 'notesmcp.notes.search';
const T = SCHEMA_TYPE.CONNECTOR_CONNECTIONS;
const ENV = {
    CONNECTORS: P, AGENT_TAINT_ROUTING: 'on', SECRETS_STORE: 'true', SECRETS_KEY: crypto.randomBytes(24).toString('hex'),
    CONNECTOR_NOTESMCP_CLIENT_ID: 'notes-client', CONNECTOR_NOTESMCP_CLIENT_SECRET: 'notes-client-secret', APIURL: 'http://localhost:4000/',
    JWT_SECRET: 'test-signing-key',
};
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));

let server;
const res = () => {
    const r = { code: 200, body: null };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    return r;
};
const call = async (handler, uid, { body = {}, params = {}, apiToken } = {}) => {
    const r = res();
    await handler(verified({ headers: { companyid: C }, uid, sessionId: `6e00000000000000000000${uid.slice(-2)}`, body, params, query: {}, ...(apiToken ? { apiToken } : {}) }), r);
    return r;
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
const audits = (action) => (mockDb.store[SCHEMA_TYPE.AUDIT_LOGS] || []).filter((row) => row.action === action);
const setRole = (uid, roleType, setting, extra = {}) => call(ctrl.setRolePolicy, uid, { params: { provider: P }, body: { roleType, setting }, ...extra });
const setPerson = (uid, userId, setting) => call(ctrl.setPersonPolicy, uid, { params: { provider: P, userId }, body: { setting } });
const start = (userId) => connection.start({ companyId: C, userId, sessionId: 's1', provider: P, origin: 'http://localhost:8080' });
const read = (userId) => runner.read({ companyId: C, userId, via: runner.VIA.MCP, callerId: 'oauth:claude', runId: null, key: SEARCH, input: { query: 'bank' } });

const connect = async (userId, provider = P) => {
    const actor = { id: userId };
    const keep = (value) => store.create({ companyId: C, name: `notes connection of ${userId}`, kind: 'connector', value, actor }).then((out) => out.handle);
    return mockDb.seed(T, {
        companyId: C, userId, provider, status: 'connected', signIn: 'registered_app', kind: 'mcp', account: { id: `acc-${userId}`, label: `${userId}@notes.test` },
        handles: { refresh: await keep(`refresh-${userId}`), access: await keep(`access-${userId}`) }, accessExpiresAt: new Date(Date.now() + 3600 * 1000),
        products: ['notes'], scopes: [], deletedStatusKey: 0,
    });
};

beforeEach(() => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    server = fakeMcpServer.create();
    safeFetch.mockImplementation((url, opts) => server.handle(url, opts));
    mockRoles[C] = { [OWNER]: 1, [ADMIN]: 2, [MAYA]: 3, [RAVI]: 3 };
    Object.entries(mockRoles[C]).forEach(([userId, roleType]) => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, {
        companyId: C, userId, roleType, status: 2, isDelete: false, userEmail: `${userId.slice(-2)}@team.test`, designation: 1,
    }));
});

afterAll(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));

describe('who changes the setting', () => {
    it('is for an owner or admin: a member and an API token are refused', async () => {
        const out = await setRole(MAYA, 3, 'block');
        expect(out.code).toBe(403);
        expect(out.body.code).toBe('not_manager');
        expect((await setRole(ADMIN, 3, 'block', { apiToken: { _id: 'tok' } })).code).toBe(403);
        expect((await call(ctrl.policies, MAYA)).code).toBe(403);
        expect(entries('policy')).toEqual([]);
    });

    it('lets an owner list and change the settings like an admin', async () => {
        expect((await setRole(OWNER, 3, 'block')).body.data).toEqual({ provider: P, roleType: 3, setting: 'block' });
        expect((await call(ctrl.policies, OWNER)).body.data.apps.find((app) => app.provider === P).roles[3]).toBe('block');
        expect((await setPerson(OWNER, MAYA, 'allow')).body.data).toMatchObject({ userId: MAYA, own: 'allow' });
    });

    it('keeps everything in the company\'s existing settings collection, creating no collection of its own', async () => {
        await setRole(ADMIN, 3, 'block');
        await call(ctrl.requestConnect, RAVI, { params: { provider: P } });
        expect(Object.keys(mockDb.store).filter((type) => /role_polic|connect_request/.test(type))).toEqual([]);
        expect(mockDb.store[SCHEMA_TYPE.SETTINGS].filter((doc) => doc.name === policy.DOC)).toHaveLength(1);
    });

    it('takes the three settings for Member and Guest, clears one with null, refuses anything else, and records it', async () => {
        for (const [roleType, setting] of [[3, 'block'], [0, 'allow']]) {
            // eslint-disable-next-line no-await-in-loop
            expect((await setRole(ADMIN, roleType, setting)).body.data).toEqual({ provider: P, roleType, setting });
        }
        expect((await setRole(ADMIN, 2, 'block')).body.code).toBe('bad_role');
        expect((await setRole(ADMIN, 1, 'block')).body.code).toBe('bad_role');
        expect((await setRole(ADMIN, 3, 'sometimes')).body.code).toBe('bad_setting');
        const listed = (await call(ctrl.policies, ADMIN)).body.data.apps.find((app) => app.provider === P);
        expect(listed).toMatchObject({ provider: P, default: 'allow', roles: { 3: 'block', 0: 'allow' } });
        await setRole(ADMIN, 3, null);
        expect((await call(ctrl.policies, ADMIN)).body.data.apps.find((app) => app.provider === P).roles[3]).toBeNull();
        await settle();
        expect(audits('connector.role_policy_changed')).toHaveLength(3);
    });
});

describe('the "Add custom apps" entry', () => {
    it('stands first among the apps, Needs approval by default for every role, and is set like any app', async () => {
        const [first] = (await call(ctrl.policies, ADMIN)).body.data.apps;
        expect(first).toMatchObject({ provider: policy.ADD_CUSTOM, default: 'approval', addsApps: true });
        const out = await call(ctrl.setPersonPolicy, ADMIN, { params: { provider: policy.ADD_CUSTOM, userId: MAYA }, body: { setting: 'approval' } });
        expect(out.body.data).toMatchObject({ own: 'approval', applies: 'approval', source: 'person' });
        const people = (await call(ctrl.policyPeople, ADMIN, { params: { provider: policy.ADD_CUSTOM } })).body.data.people;
        expect(people.find((p) => p.userId === RAVI)).toMatchObject({ own: null, source: 'default', applies: 'approval' });
    });

    it('is no app to connect, so nobody asks to connect it', async () => {
        expect((await call(ctrl.requestConnect, MAYA, { params: { provider: policy.ADD_CUSTOM } })).code).toBe(404);
    });
});

describe('the setting that applies', () => {
    it('defaults to Always allow for a built-in and a custom app alike', async () => {
        expect(await policy.settingFor({ companyId: C, userId: MAYA, provider: P })).toMatchObject({ setting: 'allow', source: 'default' });
        expect(await policy.settingFor({ companyId: C, userId: MAYA, provider: CUSTOM })).toMatchObject({ setting: 'allow', source: 'default' });
    });

    it('never holds an owner or an admin', async () => {
        await setRole(ADMIN, 3, 'block');
        expect(await policy.refusalFor({ companyId: C, userId: ADMIN, provider: CUSTOM })).toBe('');
        expect(await policy.refusalFor({ companyId: C, userId: OWNER, provider: P })).toBe('');
        expect(await policy.settingFor({ companyId: C, userId: OWNER, provider: P })).toMatchObject({ setting: 'allow', source: 'admin' });
    });

    it('takes a person\'s own setting over their role\'s, and goes back to the role\'s with null; an admin has none', async () => {
        await setRole(ADMIN, 3, 'block');
        expect((await setPerson(ADMIN, MAYA, 'allow')).body.data).toMatchObject({ userId: MAYA, own: 'allow', applies: 'allow', source: 'person' });
        expect(await policy.refusalFor({ companyId: C, userId: MAYA, provider: P })).toBe('');
        expect(await policy.refusalFor({ companyId: C, userId: RAVI, provider: P })).toBe('role_blocked');
        expect((await setPerson(ADMIN, MAYA, null)).body.data).toMatchObject({ own: null, applies: 'block', source: 'role' });
        expect((await setPerson(ADMIN, ADMIN, 'block')).body.code).toBe('admin_locked');
        expect((await setPerson(OWNER, OWNER, 'block')).body.code).toBe('admin_locked');
        expect((await setPerson(MAYA, RAVI, 'allow')).code).toBe(403);
    });

    it('lists every member for an app with their own setting, the one that applies and where they stand', async () => {
        await connect(RAVI);
        await setRole(ADMIN, 3, 'approval');
        await setPerson(ADMIN, MAYA, 'block');
        const people = (await call(ctrl.policyPeople, ADMIN, { params: { provider: P } })).body.data.people;
        const of = (id) => people.find((p) => p.userId === id);
        expect(of(MAYA)).toMatchObject({ roleType: 3, own: 'block', applies: 'block', source: 'person', connected: false, locked: false });
        expect(of(RAVI)).toMatchObject({ own: null, applies: 'approval', source: 'role', connected: true });
        expect(of(ADMIN)).toMatchObject({ locked: true, applies: 'allow' });
        expect(of(OWNER)).toMatchObject({ locked: true, applies: 'allow', source: 'admin' });
    });
});

describe('Block', () => {
    it('refuses a new connection, also through the API, and stops one already held until it is lifted', async () => {
        await connect(MAYA);
        expect((await read(MAYA)).text).toContain('Found 2 notes');
        await setRole(ADMIN, 3, 'block');
        await expect(start(MAYA)).rejects.toMatchObject({ code: 'role_blocked' });
        expect((await call(ctrl.connect, MAYA, { params: { provider: P }, body: {} })).body.code).toBe('role_blocked');
        const calls = server.calls.length;
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'role_blocked' });
        expect(server.calls).toHaveLength(calls);
        expect(mockDb.store[T].filter((row) => row.userId === MAYA)).toHaveLength(1);
        await setRole(ADMIN, 3, 'allow');
        expect((await read(MAYA)).text).toContain('Found 2 notes');
    });

    it('shows on the person\'s own list as not allowed', async () => {
        await setRole(ADMIN, 3, 'block');
        expect((await connection.list(C, MAYA)).allowed[P]).toEqual({ setting: 'block', may: false });
    });
});

describe('Needs approval', () => {
    it('refuses to connect until an admin approves the person\'s request, which reaches the admins only', async () => {
        await setRole(ADMIN, 3, 'approval');
        await expect(start(MAYA)).rejects.toMatchObject({ code: 'approval_needed' });
        expect((await connection.list(C, MAYA)).allowed[P]).toEqual({ setting: 'approval', may: false, request: '' });

        const asked = await call(ctrl.requestConnect, MAYA, { params: { provider: P } });
        expect(asked.body.data).toEqual({ provider: P, request: 'pending' });
        expect(sendNotice).toHaveBeenCalledWith(C, [OWNER, ADMIN], expect.objectContaining({ key: 'connector_connect_request', from: MAYA, changeData: expect.objectContaining({ requestId: expect.stringMatching(/^[a-f0-9]{24}$/) }) }));
        const fromNotice = sendNotice.mock.calls[0][2].changeData.requestId;
        expect((await call(ctrl.requestConnect, MAYA, { params: { provider: P } })).body.data.request).toBe('pending');
        expect(entries('request')).toHaveLength(1);

        const [waiting] = (await call(ctrl.connectRequests, ADMIN)).body.data.requests;
        expect(waiting).toMatchObject({ id: fromNotice, userId: MAYA, provider: P });
        expect((await call(ctrl.decideRequest, MAYA, { params: { id: waiting.id }, body: { decision: 'approve' } })).code).toBe(403);
        const decided = await call(ctrl.decideRequest, ADMIN, { params: { id: waiting.id }, body: { decision: 'approve' } });
        expect(decided.body.data).toMatchObject({ status: 'approved', userId: MAYA });
        expect(sendNotice).toHaveBeenLastCalledWith(C, [MAYA], expect.objectContaining({ key: 'connector_connect_decided', from: ADMIN, changeData: expect.objectContaining({ status: 'approved' }) }));
        expect((await call(ctrl.decideRequest, ADMIN, { params: { id: waiting.id }, body: { decision: 'decline' } })).body.code).toBe('request_decided');

        expect((await start(MAYA)).url).toEqual(expect.any(String));
        await settle();
        expect(audits('connector.connect_requested')).toHaveLength(1);
        expect(audits('connector.connect_approved')).toHaveLength(1);
    });

    it('keeps an approval for good, while Block still wins when it is set', async () => {
        await setRole(ADMIN, 3, 'approval');
        await call(ctrl.requestConnect, MAYA, { params: { provider: P } });
        const [waiting] = (await call(ctrl.connectRequests, ADMIN)).body.data.requests;
        await call(ctrl.decideRequest, ADMIN, { params: { id: waiting.id }, body: { decision: 'approve' } });
        await setRole(ADMIN, 3, 'allow');
        await setRole(ADMIN, 3, 'approval');
        expect(await policy.refusalFor({ companyId: C, userId: MAYA, provider: P })).toBe('');
        await setPerson(ADMIN, MAYA, 'block');
        expect(await policy.refusalFor({ companyId: C, userId: MAYA, provider: P })).toBe('role_blocked');
    });

    it('tells a declined person, who may ask again', async () => {
        await setRole(ADMIN, 3, 'approval');
        await call(ctrl.requestConnect, MAYA, { params: { provider: P } });
        const [waiting] = (await call(ctrl.connectRequests, ADMIN)).body.data.requests;
        await call(ctrl.decideRequest, ADMIN, { params: { id: waiting.id }, body: { decision: 'decline' } });
        expect(sendNotice).toHaveBeenLastCalledWith(C, [MAYA], expect.objectContaining({ changeData: expect.objectContaining({ status: 'declined' }) }));
        expect((await connection.list(C, MAYA)).allowed[P]).toMatchObject({ may: false, request: 'declined' });
        expect((await call(ctrl.requestConnect, MAYA, { params: { provider: P } })).body.data.request).toBe('pending');
    });

    it('is refused for a blocked person and changes nothing for an allowed one', async () => {
        await setRole(ADMIN, 3, 'block');
        expect((await call(ctrl.requestConnect, MAYA, { params: { provider: P } })).body.code).toBe('role_blocked');
        await setRole(ADMIN, 3, 'allow');
        expect((await call(ctrl.requestConnect, MAYA, { params: { provider: P } })).body.data.request).toBe('approved');
        expect(entries('request')).toEqual([]);
    });
});

describe('migration 090', () => {
    const quiet = { info: jest.fn(), error: jest.fn() };
    const ctx = () => buildContext({ MongoDbCrudOpration: mockDb.crud, SCHEMA_TYPE, logger: quiet, listCompanies: async () => [{ _id: C }] });

    it('records everyone already connected to a custom app as approved, leaves built-in apps alone, and runs once', async () => {
        await connect(MAYA, CUSTOM);
        await connect(RAVI, P);
        expect(await migration.approveCompany(ctx(), C)).toEqual({ approved: 1 });
        expect(entries('request')).toEqual([expect.objectContaining({ userId: MAYA, provider: CUSTOM, status: 'approved', decidedBy: 'migration' })]);
        expect(await migration.approveCompany(ctx(), C)).toEqual({ approved: 0 });
        expect(await policy.refusalFor({ companyId: C, userId: MAYA, provider: CUSTOM })).toBe('');
        expect(await policy.refusalFor({ companyId: C, userId: RAVI, provider: CUSTOM })).toBe('');
    });
});
