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
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const ctrl = require('../Modules/Connectors/connectorsController');
const { resolveConnection } = require('../Modules/Connectors/resolveConnection');
const runner = require('../Modules/Connectors/toolRunner');
const writes = require('../Modules/Connectors/writes');
const connection = require('../Modules/Connectors/connection');
const fakeMcpServer = require('./fixtures/fakeMcpServer');
const chatGrants = require('../Modules/Connectors/chatGrants');
const migration = require('../migrations/089-connector-tool-permissions');
const { buildContext } = require('../migrations');

/* A member sets how each tool of their own connection may be used: Always allow, Allow for this chat, Needs approval or
 * Blocked. Nobody else may change it, and the permission holds at the moment a tool would be called. */

const C = '6f0000000000000000000c41';
const OWNER = '6f0000000000000000000a41';
const ADMIN = '6f0000000000000000000a42';
const MAYA = '6f0000000000000000000a43';
const RAVI = '6f0000000000000000000a44';
const P = 'notesmcp';
const SEARCH = 'notesmcp.notes.search';
const CREATE = 'notesmcp.note.create';
const NOTE = { title: 'Hi', body: 'There' };
const T = SCHEMA_TYPE.CONNECTOR_CONNECTIONS;
const ENV = {
    CONNECTORS: P, AGENT_TAINT_ROUTING: 'on', SECRETS_STORE: 'true', SECRETS_KEY: crypto.randomBytes(24).toString('hex'),
    CONNECTOR_NOTESMCP_CLIENT_ID: 'notes-client', CONNECTOR_NOTESMCP_CLIENT_SECRET: 'notes-client-secret', APIURL: 'http://localhost:4000/',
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
const rowOf = (id) => mockDb.store[T].find((r) => r._id === id);

/* A live connection with real handles in the secrets store, so a call that is let through really reaches the app. */
const connect = async (userId, extra = {}) => {
    const actor = { id: userId };
    const keep = (value) => store.create({ companyId: C, name: `notes connection of ${userId}`, kind: 'connector', value, actor }).then((out) => out.handle);
    return mockDb.seed(T, {
        companyId: C, userId, provider: P, status: 'connected', signIn: 'registered_app', kind: 'mcp', account: { id: `acc-${userId}`, label: `${userId}@notes.test` },
        handles: { refresh: await keep(`refresh-${userId}`), access: await keep(`access-${userId}`) }, accessExpiresAt: new Date(Date.now() + 3600 * 1000),
        products: ['notes'], scopes: [], deletedStatusKey: 0, ...extra,
    });
};
const read = (userId, { via = runner.VIA.MCP, key = SEARCH, input = { query: 'bank' } } = {}) => runner.read({ companyId: C, userId, via, callerId: 'oauth:claude', runId: null, key, input });
const admit = (userId, key = CREATE) => runner.admitWrite({ companyId: C, userId, key, input: NOTE });
const setTool = (uid, row, key, body, extra = {}) => call(ctrl.setTool, uid, { params: { id: row._id, key }, body, ...extra });
const chatRead = (userId, threadId) => runner.read({ companyId: C, userId, via: runner.VIA.CHAT, callerId: 'ask', key: SEARCH, input: { query: 'bank' }, threadId });
const thread = (ownerId) => mockDb.seed(SCHEMA_TYPE.ASK_THREADS, { ownerId, title: 'Notes', turns: [], turnCount: 0, lastTurnAt: new Date() });

beforeEach(() => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    server = fakeMcpServer.create();
    safeFetch.mockImplementation((url, opts) => server.handle(url, opts));
    mockRoles[C] = { [OWNER]: 1, [ADMIN]: 2, [MAYA]: 3, [RAVI]: 3 };
});

afterAll(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));

describe('the tools of one\'s own connection', () => {
    it('lists each tool with its read or write and its permission: reads Always allow and writes Needs approval by default', async () => {
        const row = await connect(MAYA);
        const out = await call(ctrl.connectionTools, MAYA, { params: { id: row._id } });
        expect(out.code).toBe(200);
        expect(out.body.data).toMatchObject({ provider: P, status: 'ok', connectionId: String(row._id) });
        expect(out.body.data.tools.map(({ key, access, permission }) => ({ key, access, permission }))).toEqual([
            { key: SEARCH, access: 'read', permission: 'allow' },
            { key: 'notesmcp.notes.archive', access: 'read', permission: 'allow' },
            { key: CREATE, access: 'write', permission: 'approval' },
        ]);
    });

    it('is shown to its owner only', async () => {
        const row = await connect(MAYA);
        for (const uid of [RAVI, OWNER, ADMIN]) {
            // eslint-disable-next-line no-await-in-loop
            expect((await call(ctrl.connectionTools, uid, { params: { id: row._id } })).code).toBe(404);
        }
        expect((await call(ctrl.connectionTools, MAYA, { params: { id: row._id }, apiToken: { _id: 'tok' } })).code).toBe(403);
    });
});

describe('setting a whole group at once', () => {
    const setMany = (uid, row, body) => call(ctrl.setTools, uid, { params: { id: row._id }, body });

    it('saves every named tool for the owner only', async () => {
        const row = await connect(MAYA);
        const saved = await setMany(MAYA, row, { keys: [SEARCH, 'notesmcp.notes.archive'], permission: 'blocked' });
        expect(saved.code).toBe(200);
        expect(saved.body.data.tools.map((tool) => tool.permission)).toEqual(['blocked', 'blocked']);
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'tool_blocked' });
        expect((await setMany(RAVI, row, { keys: [SEARCH], permission: 'allow' })).code).toBe(404);
        expect((await setMany(MAYA, row, { keys: [], permission: 'allow' })).code).toBe(400);
    });

    it('saves a group in one write to the connection and keeps no entry for a default level', async () => {
        const row = await connect(MAYA);
        const writesTo = jest.spyOn(connection, 'setToolPermissions');
        const audited = audits('connector.tool_permission_changed').length;
        const saved = await setMany(MAYA, row, { keys: [SEARCH, CREATE], permission: 'approval' });
        expect(saved.code).toBe(200);
        expect(saved.body.data.tools.map((tool) => tool.permission)).toEqual(['approval', 'approval']);
        expect(writesTo).toHaveBeenCalledTimes(1);
        expect(rowOf(row._id).toolPermissions).toEqual([{ key: SEARCH, permission: 'approval' }]);
        await settle();
        expect(audits('connector.tool_permission_changed').length - audited).toBe(2);
        writesTo.mockRestore();
    });

    it('changes nothing when one named tool is not the app\'s', async () => {
        const row = await connect(MAYA);
        expect((await setMany(MAYA, row, { keys: [SEARCH, 'notesmcp.nothing'], permission: 'blocked' })).code).toBe(404);
        expect(rowOf(row._id).toolPermissions || []).toEqual([]);
    });
});

describe('an "Allow for this chat" that cannot be kept', () => {
    it('is logged, and the sent change still stands', async () => {
        const logger = require('../Config/loggerConfig');
        const levelOf = jest.spyOn(runner, 'connectionOf').mockRejectedValueOnce(Object.assign(new Error('down'), { name: 'MongoServerError' }));
        logger.warn.mockClear();
        await writes.grantChat(C, { askThreadId: '6f00000000000000000000b1', connectionOwner: MAYA }, [{ action: CREATE, params: {} }], [{ ok: true }]);
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(CREATE));
        levelOf.mockRestore();
    });
});

describe('the tools on a connector\'s page', () => {
    it('lists the catalog tools with what they do and their default level before any connection', async () => {
        const out = await call(ctrl.detail, MAYA, { params: { provider: P } });
        expect(out.code).toBe(200);
        expect(out.body.data.toolsFrom).toBe('catalog');
        const byKey = Object.fromEntries(out.body.data.tools.map((tool) => [tool.key, tool]));
        expect(byKey[SEARCH]).toMatchObject({ access: 'read', permission: 'allow' });
        expect(byKey[CREATE]).toMatchObject({ access: 'write', permission: 'approval' });
        expect(byKey[SEARCH].description).toBeTruthy();
    });
});

describe('setting a tool\'s permission', () => {
    it('keeps the owner\'s choice on the connection, answers the tool as it is now and records it', async () => {
        const row = await connect(MAYA);
        const out = await setTool(MAYA, row, SEARCH, { permission: 'blocked' });
        expect(out.code).toBe(200);
        expect(out.body.data).toMatchObject({ key: SEARCH, permission: 'blocked' });
        expect(rowOf(row._id).toolPermissions).toEqual([{ key: SEARCH, permission: 'blocked' }]);
        await settle();
        expect(audits('connector.tool_permission_changed')).toEqual([
            expect.objectContaining({ actorId: MAYA, entityId: P, meta: expect.objectContaining({ tool: SEARCH, permission: 'blocked' }) }),
        ]);

        await setTool(MAYA, row, SEARCH, { permission: 'allow' });
        expect(rowOf(row._id).toolPermissions).toEqual([]);
    });

    it('cannot be changed by another member, an owner or an admin', async () => {
        const row = await connect(MAYA);
        for (const uid of [RAVI, OWNER, ADMIN]) {
            // eslint-disable-next-line no-await-in-loop
            expect((await setTool(uid, row, SEARCH, { permission: 'blocked' })).code).toBe(404);
        }
        expect(rowOf(row._id).toolPermissions).toBeUndefined();
        expect(audits('connector.tool_permission_changed')).toEqual([]);
    });

    it('takes each of the four levels, and refuses a tool the app does not have, a level that is not one and nothing to change', async () => {
        const row = await connect(MAYA);
        for (const permission of ['allow', 'chat', 'approval', 'blocked']) {
            // eslint-disable-next-line no-await-in-loop
            expect((await setTool(MAYA, row, CREATE, { permission })).body.data).toMatchObject({ permission });
        }
        await setTool(MAYA, row, CREATE, { permission: 'approval' });
        expect((await setTool(MAYA, row, 'notesmcp.notes.delete', { permission: 'blocked' })).body.code).toBe('unknown_tool');
        expect((await setTool(MAYA, row, SEARCH, { permission: 'sometimes' })).body.code).toBe('bad_permission');
        expect((await setTool(MAYA, row, SEARCH, {})).body.code).toBe('nothing_to_change');
        expect((await setTool(MAYA, row, SEARCH, { access: 'write' })).body.code).toBe('nothing_to_change');
        expect(rowOf(row._id).toolPermissions).toEqual([]);
    });

    it('refuses a connection that is gone, and an API token', async () => {
        const row = await connect(MAYA);
        expect((await call(ctrl.setTool, MAYA, { params: { id: '6f00000000000000000000ff', key: SEARCH }, body: { permission: 'blocked' } })).code).toBe(404);
        expect((await setTool(MAYA, row, SEARCH, { permission: 'blocked' }, { apiToken: { _id: 'tok' } })).code).toBe(403);
    });
});

describe('what a permission does when a tool would be called', () => {
    it('Blocked: refused in plain words, and the app is never contacted', async () => {
        await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'blocked' }] });
        const refused = await read(MAYA).catch((error) => error);
        expect(refused).toMatchObject({ code: 'tool_blocked', deterministic: true });
        expect(refused.message).toContain('You blocked this Notes tool');
        expect(server.calls).toEqual([]);
    });

    it('Blocked: a write is refused before it can be filed', async () => {
        await connect(MAYA, { toolPermissions: [{ key: CREATE, permission: 'blocked' }] });
        await expect(admit(MAYA)).rejects.toMatchObject({ code: 'tool_blocked' });
    });

    it('Needs approval: a direct call is refused so it is filed instead, and filing it gives it an approval card', async () => {
        await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'approval' }] });
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'needs_approval' });
        expect(server.calls).toEqual([]);
        expect(writes.isWrite(SEARCH)).toBe(false);
        const [marked] = await writes.markApprovalReads(C, MAYA, [{ action: SEARCH, params: { query: 'bank' } }]);
        expect(marked).toMatchObject({ approval: true });
        expect(writes.hasWrite([marked])).toBe(true);
        const [filed] = await writes.prepareChanges(C, MAYA, [marked]);
        expect(filed.card).toMatchObject({ provider: P, tool: SEARCH });
    });

    it('Always allow: a read is no write, and a filer cannot mark it as one or take the mark off', async () => {
        await connect(MAYA);
        await connect(RAVI, { toolPermissions: [{ key: SEARCH, permission: 'approval' }] });
        expect(writes.hasWrite([{ action: SEARCH, params: { query: 'bank' } }])).toBe(false);
        const [mine] = await writes.markApprovalReads(C, MAYA, [{ action: SEARCH, params: { query: 'bank' }, approval: true }]);
        expect(mine).not.toHaveProperty('approval');
        const [theirs] = await writes.markApprovalReads(C, RAVI, [{ action: SEARCH, params: { query: 'bank' }, approval: false }]);
        expect(theirs).toMatchObject({ approval: true });
    });

    it('Always allow: a write is never run as a read, by the person\'s own client or by an agent', async () => {
        await connect(MAYA, { toolPermissions: [{ key: CREATE, permission: 'allow' }] });
        await expect(read(MAYA, { key: CREATE, input: NOTE })).rejects.toMatchObject({ code: 'tool_off' });
        const agentRead = runner.read({
            companyId: C, userId: MAYA, via: runner.VIA.AGENT, callerId: 'agent-1', runId: 'run-1', agentConnectors: [{ provider: P, tools: [CREATE] }], key: CREATE, input: NOTE,
        });
        await expect(agentRead).rejects.toMatchObject({ code: 'tool_off' });
        expect(server.calls).toEqual([]);
    });

    it('stays as it was for another tool, and for another member', async () => {
        await connect(MAYA, { toolPermissions: [{ key: CREATE, permission: 'blocked' }] });
        await connect(RAVI);
        expect((await read(MAYA)).text).toContain('Found 2 notes');
        expect((await read(RAVI)).text).toContain('Found 2 notes');
    });

    it('reaches the caller of a connection with the rest of it', async () => {
        await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'blocked' }] });
        const found = await resolveConnection({ companyId: C, userId: MAYA, provider: P });
        expect(found.toolPermissions).toEqual([{ key: SEARCH, permission: 'blocked' }]);
        expect(Object.keys(found).sort()).toEqual(['connectionId', 'getAccessToken', 'scopes', 'toolPermissions']);
    });
});


describe('Allow for this chat', () => {
    it('asks every time from a person\'s own MCP client and from an agent run, which have no chat', async () => {
        await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'chat' }] });
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'needs_approval' });
        const [marked] = await writes.markApprovalReads(C, MAYA, [{ action: SEARCH, params: { query: 'bank' } }]);
        expect(marked).toMatchObject({ approval: true });
        expect(server.calls).toEqual([]);
    });

    it('asks the first time in an Ask thread, then runs there once its owner approved it, and nowhere else', async () => {
        const row = await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'chat' }] });
        const mine = await thread(MAYA);
        const other = await thread(MAYA);
        await expect(chatRead(MAYA, mine._id)).rejects.toMatchObject({ code: 'needs_approval' });

        const proposal = { askThreadId: mine._id, connectionOwner: MAYA };
        await writes.grantChat(C, proposal, [{ action: SEARCH, approval: true, params: { query: 'bank', connectionId: String(row._id) } }], [{ ok: true }]);
        expect((await chatRead(MAYA, mine._id)).text).toContain('Found 2 notes');
        await expect(chatRead(MAYA, other._id)).rejects.toMatchObject({ code: 'needs_approval' });
        await expect(chatRead(MAYA, '')).rejects.toMatchObject({ code: 'needs_approval' });
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'needs_approval' });
    });

    it('is not granted by an approval that failed, or for a tool at another level', async () => {
        const row = await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'approval' }] });
        const mine = await thread(MAYA);
        const change = { action: SEARCH, approval: true, params: { query: 'bank', connectionId: String(row._id) } };
        await writes.grantChat(C, { askThreadId: mine._id, connectionOwner: MAYA }, [change], [{ ok: true }]);
        expect(await chatGrants.granted({ companyId: C, userId: MAYA, threadId: mine._id, key: SEARCH, connectionId: String(row._id) })).toBe(false);

        await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'chat' });
        await writes.grantChat(C, { askThreadId: mine._id, connectionOwner: MAYA }, [change], [{ ok: false }]);
        expect(await chatGrants.granted({ companyId: C, userId: MAYA, threadId: mine._id, key: SEARCH, connectionId: String(row._id) })).toBe(false);
    });

    it('ends when the owner changes the tool\'s level, and is never another person\'s', async () => {
        const row = await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'chat' }] });
        const mine = await thread(MAYA);
        await chatGrants.grant({ companyId: C, userId: MAYA, threadId: mine._id, key: SEARCH, connectionId: String(row._id) });
        expect(await chatGrants.granted({ companyId: C, userId: RAVI, threadId: mine._id, key: SEARCH, connectionId: String(row._id) })).toBe(false);
        expect((await chatRead(MAYA, mine._id)).text).toContain('Found 2 notes');

        await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'allow' });
        await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'chat' });
        await expect(chatRead(MAYA, mine._id)).rejects.toMatchObject({ code: 'needs_approval' });
    });

    it('chosen in a chat is that chat\'s approval: it runs there at once, and only for a chat of the caller\'s own', async () => {
        const row = await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'blocked' }] });
        const mine = await thread(MAYA);
        const another = await thread(MAYA);
        const ravis = await thread(RAVI);
        expect((await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'approval', threadId: mine._id })).body.code).toBe('bad_thread');
        expect((await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'chat', threadId: 'not-a-chat' })).body.code).toBe('bad_thread');
        const refused = await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'chat', threadId: ravis._id });
        expect([refused.code, refused.body.code]).toEqual([404, 'thread_not_found']);
        await expect(chatRead(MAYA, mine._id)).rejects.toMatchObject({ code: 'tool_blocked' });

        expect((await setTool(MAYA, rowOf(row._id), SEARCH, { permission: 'chat', threadId: mine._id })).body.data).toMatchObject({ permission: 'blocked', allowedInChat: true });
        expect(rowOf(row._id).toolPermissions).toEqual([{ key: SEARCH, permission: 'blocked' }]);
        expect((await chatRead(MAYA, mine._id)).text).toContain('Found 2 notes');
        await expect(chatRead(MAYA, another._id)).rejects.toMatchObject({ code: 'tool_blocked' });
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'tool_blocked' });
        const lookup = require('../Modules/Connectors/available');
        const here = await lookup.available({ companyId: C, userId: MAYA, provider: P, purpose: lookup.PURPOSE.ASK, threadId: mine._id });
        const elsewhere = await lookup.available({ companyId: C, userId: MAYA, provider: P, purpose: lookup.PURPOSE.ASK, threadId: another._id });
        expect(here.apps[0].tools.map((t) => t.key)).toContain(SEARCH);
        expect(here.apps[0].blocked.map((t) => t.key)).not.toContain(SEARCH);
        expect(elsewhere.apps[0].tools.map((t) => t.key)).not.toContain(SEARCH);
        expect(elsewhere.apps[0].blocked.map((t) => t.key)).toContain(SEARCH);
    });

    it('ends with a new connection, since the grant names the one it was given on', async () => {
        await connect(MAYA, { toolPermissions: [{ key: SEARCH, permission: 'chat' }] });
        const mine = await thread(MAYA);
        await chatGrants.grant({ companyId: C, userId: MAYA, threadId: mine._id, key: SEARCH, connectionId: '6f00000000000000000000ee' });
        await expect(chatRead(MAYA, mine._id)).rejects.toMatchObject({ code: 'needs_approval' });
    });
});

describe('migration 089', () => {
    const quiet = { info: jest.fn(), error: jest.fn() };
    const ctx = () => buildContext({ MongoDbCrudOpration: mockDb.crud, SCHEMA_TYPE, logger: quiet, listCompanies: async () => [{ _id: C }] });

    it('turns every tool a member had turned off into Blocked, keeps choices already made, and runs once', async () => {
        const row = await connect(MAYA, { toolsOff: [SEARCH, CREATE], toolPermissions: [{ key: CREATE, permission: 'allow' }] });
        const other = await connect(RAVI);
        expect(await migration.moveCompany(ctx(), C)).toEqual({ moved: 1 });
        expect(rowOf(row._id).toolPermissions).toEqual([{ key: CREATE, permission: 'allow' }, { key: SEARCH, permission: 'blocked' }]);
        expect(rowOf(row._id).toolsOff).toBeUndefined();
        expect(rowOf(other._id).toolPermissions).toBeUndefined();
        expect(await migration.moveCompany(ctx(), C)).toEqual({ moved: 0 });
        await expect(read(MAYA)).rejects.toMatchObject({ code: 'tool_blocked' });
    });

    it('writes an old built-in MCP key as the server tool it called, so it matches when that tool is listed', async () => {
        const row = await connect(MAYA, { toolsOff: ['notion.pages.search', 'github.pull_request.read', 'github.pull_request.checks'] });
        await migration.moveCompany(ctx(), C);
        expect(rowOf(row._id).toolPermissions).toEqual([
            { key: 'notion.notion-search', permission: 'blocked' },
            { key: 'github.pull_request_read', permission: 'blocked' },
        ]);
    });
});
