const crypto = require('crypto');

const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0 } }));
jest.mock('../Modules/Agents/permissions', () => ({ holderMay: jest.fn(async () => ({ allowed: true, reason: '', permission: null })), REASON: 'permission_denied' }));
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: jest.fn(async () => 3),
    isPrivileged: (roleType) => roleType === 1 || roleType === 2,
    evaluatePermission: jest.fn(async () => true), isWritable: (p) => p === true, isReadable: (p) => p !== null && p !== undefined && p !== 0 && p !== false,
}));
jest.mock('../Modules/Inbox/helpers/workspaceNotice', () => ({ ownersAndAdmins: jest.fn(async () => []), sendNotice: jest.fn(async () => {}), clearAnswered: jest.fn(async () => {}) }));
jest.mock('../Modules/Connectors/registry', () => {
    const actual = jest.requireActual('../Modules/Connectors/registry');
    return { ...actual.createRegistry({ dir: require('path').join(__dirname, 'fixtures', 'connectors-live') }), createRegistry: actual.createRegistry, SIGN_IN: actual.SIGN_IN };
});
jest.mock('../Modules/Agents/engine/safeFetch', () => ({
    ...jest.requireActual('../Modules/Agents/engine/safeFetch'),
    safeFetch: jest.fn(),
}));
jest.mock('../Modules/AICore/llmProvider', () => ({ ...jest.requireActual('../Modules/AICore/llmProvider'), getProvider: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const store = require('../Config/secrets');
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const { evaluatePermission } = require('../Config/permissionGuard');
const { getProvider } = require('../Modules/AICore/llmProvider');
const egressContext = require('../Modules/Agents/engine/egressContext');
const lookup = require('../Modules/Connectors/available');
const connectionTools = require('../Modules/Connectors/connectionTools');
const runner = require('../Modules/Connectors/toolRunner');
const agentConnectors = require('../Modules/Agents/agentConnectors');
const askConnectors = require('../Modules/AI/askConnectors');
const fakeMcpServer = require('./fixtures/fakeMcpServer');

/* Ask and agents learn a person's usable connector tools from one lookup (task 111). */

const C = '6f0000000000000000000c81';
const MAYA = '6f0000000000000000000a81';
const P = 'notesmcp';
const SLOW = 'slowmcp';
const SEARCH = 'notesmcp.search_notes';
const ARCHIVE = 'notesmcp.archive_notes';
const ENV = {
    CONNECTORS: `${P},${SLOW}`, AGENT_TAINT_ROUTING: 'on', SECRETS_STORE: 'true', SECRETS_KEY: crypto.randomBytes(24).toString('hex'),
    CONNECTOR_NOTESMCP_CLIENT_ID: 'notes-client', CONNECTOR_NOTESMCP_CLIENT_SECRET: 'notes-client-secret',
    CONNECTOR_SLOWMCP_CLIENT_ID: 'slow-client', CONNECTOR_SLOWMCP_CLIENT_SECRET: 'slow-client-secret',
};
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));

let server;

// A new live tool waits for its owner's approval, so the owner's choices are carried in as the member would have set them.
const OWNER_CHOSE = Object.freeze([{ key: SEARCH, permission: 'allow' }, { key: ARCHIVE, permission: 'allow' }]);

const connect = async (provider = P, { toolPermissions = OWNER_CHOSE } = {}) => {
    const actor = { id: MAYA };
    const keep = (value) => store.create({ companyId: C, name: `${provider} connection`, kind: 'connector', value, actor }).then((out) => out.handle);
    return mockDb.seed(SCHEMA_TYPE.CONNECTOR_CONNECTIONS, {
        companyId: C, userId: MAYA, provider, status: 'connected', signIn: 'registered_app', kind: 'mcp', account: { id: 'acc-maya', label: 'maya@notes.test' },
        handles: { refresh: await keep('refresh-maya'), access: await keep('access-maya') }, accessExpiresAt: new Date(Date.now() + 3600 * 1000),
        products: ['notes'], scopes: [], deletedStatusKey: 0, toolPermissions,
    });
};

const find = (options) => lookup.available({ companyId: C, userId: MAYA, timeoutMs: 500, ...options });
const keysOf = (found) => found.tools.map((tool) => tool.key).sort();
const appOf = (found, provider = P) => found.apps.find((app) => app.provider === provider);
const agentRead = (ticks) => runner.read({
    companyId: C, userId: MAYA, via: runner.VIA.AGENT, callerId: 'agent-1', runId: 'run-1', agentConnectors: ticks, key: SEARCH, input: { query: 'bank' },
});

beforeEach(() => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    server = fakeMcpServer.create();
    server.tools.search_notes.annotations = { readOnlyHint: true };
    server.tools.archive_notes.annotations = { readOnlyHint: true };
    safeFetch.mockImplementation((url, opts) => {
        if (new URL(url).hostname === 'mcp.slow.test') return Promise.resolve({ status: 503, headers: {}, body: '' });
        return server.handle(url, opts);
    });
});

afterAll(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));

describe('the lookup', () => {
    it('lists the tools the person\'s own connection offers, ready to run', async () => {
        await connect();
        const found = await find({ provider: P });
        expect(appOf(found)).toMatchObject({ provider: P, status: 'ok' });
        expect(keysOf(found)).toEqual([ARCHIVE, 'notesmcp.create_note', SEARCH]);
        expect(found.tools.find((tool) => tool.key === SEARCH)).toMatchObject({ live: true, kind: 'read', permission: 'allow' });
        expect(found.unavailable).toEqual([]);
    });

    it('filters by kind and by app', async () => {
        await connect();
        expect(keysOf(await find({ provider: P, kind: 'read' }))).toEqual([ARCHIVE, SEARCH]);
        expect(keysOf(await find({ provider: P, kind: 'write' }))).toEqual(['notesmcp.create_note']);
        const both = await find({ provider: [P, SLOW] });
        expect(both.apps.map((app) => app.provider)).toEqual([P, SLOW]);
        expect(both.tools.every((tool) => tool.provider === P)).toBe(true);
    });

    it('leaves out a changed tool for an agent, keeps it for Ask, and says why', async () => {
        await connect();
        await find({ provider: P });
        server.tools.search_notes.description = 'Search notes, now with tags.';
        expect(keysOf(await find({ provider: P, purpose: 'ask' }))).toContain(SEARCH);
        const forAgent = await find({ provider: P, purpose: 'agent' });
        expect(keysOf(forAgent)).not.toContain(SEARCH);
        expect(appOf(forAgent).leftOut).toEqual([{ key: SEARCH, kind: 'read', reason: 'changed' }]);
    });

    it('leaves out a tool its owner blocked; AI chat is shown it apart so it can say so, an agent never is', async () => {
        const row = await connect();
        await find({ provider: P });
        await connectionTools.change({ companyId: C, connectionId: String(row._id), tool: 'search_notes', fields: { permission: 'blocked' } });
        const found = await find({ provider: P });
        expect(keysOf(found)).not.toContain(SEARCH);
        expect(appOf(found).leftOut).toEqual([{ key: SEARCH, kind: 'read', reason: 'blocked' }]);
        expect(appOf(found).blocked.map((tool) => [tool.key, tool.permission])).toEqual([[SEARCH, 'blocked']]);
        const forAgent = await find({ provider: P, purpose: 'agent' });
        expect(keysOf(forAgent)).not.toContain(SEARCH);
        expect(appOf(forAgent).blocked).toEqual([]);
    });

    it('names a tool the server stopped listing as gone', async () => {
        await connect();
        await find({ provider: P });
        delete server.tools.search_notes;
        expect(appOf(await find({ provider: P })).leftOut).toEqual([{ key: SEARCH, kind: 'read', reason: 'gone' }]);
    });

    it('reports an unreachable app as unreachable and an unconnected one as not connected', async () => {
        await connect(SLOW);
        const found = await find({ provider: [P, SLOW] });
        expect(found.unavailable).toEqual([
            { provider: P, name: expect.any(String), status: 'not_connected' },
            { provider: SLOW, name: expect.any(String), status: 'unreachable' },
        ]);
        expect(found.tools).toEqual([]);
    });

    it('offers nothing from an app CONNECTORS does not name', async () => {
        process.env.CONNECTORS = SLOW;
        await connect();
        expect(appOf(await find({ provider: P }))).toMatchObject({ status: 'provider_off', tools: [] });
        expect(safeFetch).not.toHaveBeenCalled();
    });
});

describe('an agent and a live app\'s tools', () => {
    it('lets an agent on a PC tick a live tool, which only its job reads, and refuses one for an agent on the server', () => {
        expect(agentConnectors.toStore([{ provider: P, tools: [SEARCH] }], { runsOn: 'computer' })).toEqual([{ provider: P, tools: [SEARCH] }]);
        expect(() => agentConnectors.toStore([{ provider: P, tools: [SEARCH] }])).toThrow(/Only an agent on your PC can use Notes/);
        expect(agentConnectors.toStore([{ provider: P, tools: [SEARCH] }], { held: [{ provider: P, tools: [SEARCH] }] })).toEqual([{ provider: P, tools: [SEARCH] }]);
        expect(() => agentConnectors.toStore([{ provider: P, tools: ['notesmcp.bad tool'] }], { runsOn: 'computer' })).toThrow(/is not a tool of Notes/);
        expect(agentConnectors.toStore([{ provider: P, tools: [] }])).toEqual([]);
    });

    it('refuses an unticked live tool before the app is asked', async () => {
        await connect();
        await expect(agentRead([])).rejects.toMatchObject({ code: 'agent_not_allowed' });
        expect(safeFetch).not.toHaveBeenCalled();
    });

    it('refuses a ticked tool the server no longer offers, naming the tick to remove', async () => {
        await connect();
        await find({ provider: P });
        delete server.tools.search_notes;
        await find({ provider: P });
        await expect(agentRead([{ provider: P, tools: [SEARCH] }])).rejects.toMatchObject({
            code: 'tool_missing',
            message: expect.stringContaining('the Notes connection this run uses does not offer it'),
        });
    });

    it('says a server it could not reach is unreachable, not that the tool is gone', async () => {
        await connect(SLOW);
        const key = `${SLOW}.search_notes`;
        const read = runner.read({ companyId: C, userId: MAYA, via: runner.VIA.AGENT, callerId: 'agent-1', runId: 'run-1', agentConnectors: [{ provider: SLOW, tools: [key] }], key, input: { query: 'bank' } });
        await expect(read).rejects.toMatchObject({ code: 'unreachable', message: expect.stringContaining('could not be reached') });
    });
});

describe('a read that asks its owner first', () => {
    const setPermission = async (row, tool, permission) => connectionTools.change({ companyId: C, connectionId: String(row._id), tool, fields: { permission } });
    const pick = (calls) => getProvider.mockReturnValue({ chat: jest.fn(async () => ({ content: JSON.stringify({ calls }), totalTokens: 1, model: 'm' })) });
    const step = (threadId = '') => egressContext.run({ companyId: C, actor: MAYA }, () => askConnectors.readStep({ companyId: C, userId: MAYA, question: 'find the bank notes', apps: [P], threadId }));

    it('starts at Always allow when the server says the tool only reads', async () => {
        await connect(P, { toolPermissions: [] });
        const found = await find({ provider: P, purpose: 'ask', kind: 'read' });
        expect(keysOf(found)).toEqual([ARCHIVE, SEARCH]);
        expect(found.tools.every((tool) => tool.permission === 'allow')).toBe(true);
    });

    it('is kept for AI chat, which files it for its owner\'s card, and left out for agents, which cannot wait on it', async () => {
        const row = await connect();
        await find({ provider: P });
        await setPermission(row, 'search_notes', 'approval');
        expect(keysOf(await find({ provider: P, purpose: 'ask' }))).toContain(SEARCH);
        const forAgent = await find({ provider: P, purpose: 'agent' });
        expect(keysOf(forAgent)).not.toContain(SEARCH);
        expect(appOf(forAgent).leftOut).toEqual([{ key: SEARCH, kind: 'read', reason: 'approval' }]);

        pick([{ tool: SEARCH, arguments: { query: 'bank' } }]);
        const out = await step();
        expect(out.sources).toEqual([]);
        expect(out.proposals).toEqual([expect.objectContaining({ provider: P, tool: SEARCH, read: true })]);
        expect(server.calls.filter((call) => call.name === 'search_notes')).toEqual([]);
        const [filed] = mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS];
        expect(filed).toMatchObject({ source: 'ask', connectionOwner: MAYA, status: 'pending' });
        expect(filed.changes[0]).toMatchObject({ action: SEARCH, approval: true });
    });

    it('with Allow for this chat, asks once in a thread and reads there without asking after its owner approved it', async () => {
        const proposals = require('../Modules/Agents/proposals');
        const row = await connect();
        await find({ provider: P });
        await setPermission(row, 'search_notes', 'chat');
        const thread = mockDb.seed(SCHEMA_TYPE.ASK_THREADS, { ownerId: MAYA, title: 'Bank', turns: [], turnCount: 0, lastTurnAt: new Date() });

        pick([{ tool: SEARCH, arguments: { query: 'bank' } }]);
        const first = await step(thread._id);
        expect(first.proposals).toEqual([expect.objectContaining({ tool: SEARCH, read: true })]);
        expect(mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS][0]).toMatchObject({ askThreadId: String(thread._id) });
        const approved = await egressContext.run({ companyId: C }, () => proposals.approve(C, first.proposals[0].proposalId, { decider: { kind: 'human', userId: MAYA }, isPrivileged: false, ip: '' }));
        expect(approved.error).toBeUndefined();

        pick([{ tool: SEARCH, arguments: { query: 'bank' } }]);
        const second = await step(thread._id);
        expect(second.proposals).toEqual([]);
        expect(second.sources).toEqual([expect.objectContaining({ provider: P, tool: SEARCH })]);

        pick([{ tool: SEARCH, arguments: { query: 'bank' } }]);
        expect((await step()).proposals).toEqual([expect.objectContaining({ tool: SEARCH, read: true })]);
    });
});

describe('Ask through the lookup', () => {
    const pick = (calls) => getProvider.mockReturnValue({ chat: jest.fn(async () => ({ content: JSON.stringify({ calls }), totalTokens: 1, model: 'm' })) });
    const step = (apps) => egressContext.run({ companyId: C, actor: MAYA }, () => askConnectors.readStep({ companyId: C, userId: MAYA, question: 'find the bank notes', apps }));

    it('reads a live tool on the asker\'s own connection, and says an unreachable app is unreachable', async () => {
        await connect();
        await connect(SLOW);
        pick([{ tool: SEARCH, arguments: { query: 'bank' } }]);
        const out = await step([P, SLOW]);
        expect(out.sources).toEqual([expect.objectContaining({ provider: P, tool: SEARCH, detail: expect.stringContaining('bank') })]);
        expect(out.notes).toEqual([expect.objectContaining({ provider: SLOW, code: 'unreachable', text: expect.stringContaining('could not be reached') })]);
    });

    it('does not read a live tool for an asker without the connectors right', async () => {
        await connect();
        evaluatePermission.mockResolvedValueOnce(0);
        pick([{ tool: SEARCH, arguments: { query: 'bank' } }]);
        const out = await step([P]);
        expect(out.sources).toEqual([]);
        expect(out.notes).toEqual([expect.objectContaining({ code: 'not_allowed' })]);
    });

    it('files a change to a live app for its owner, and sends it once only on the owner\'s approval', async () => {
        const proposals = require('../Modules/Agents/proposals');
        await connect();
        pick([{ tool: 'notesmcp.create_note', arguments: { title: 'Minutes', body: 'Ship it.' } }]);
        const out = await step([P]);
        expect(out.notes).toEqual([]);
        expect(out.proposals).toEqual([expect.objectContaining({ provider: P, tool: 'notesmcp.create_note' })]);
        const [row] = mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS];
        expect(row).toMatchObject({ source: 'ask', connectionOwner: MAYA, gate: 'connection_owner', status: 'pending', what: expect.stringMatching(/: create_note$/) });
        expect(row.changes[0].card).toMatchObject({ title: 'create_note' });
        const created = () => server.calls.filter((call) => call.name === 'create_note');
        expect(created()).toEqual([]);

        const id = out.proposals[0].proposalId;
        const refused = await proposals.approve(C, id, { decider: { kind: 'human', userId: '6f0000000000000000000a82' }, isPrivileged: true, ip: '' });
        expect(refused).toMatchObject({ status: 403 });
        const approved = await egressContext.run({ companyId: C }, () => proposals.approve(C, id, { decider: { kind: 'human', userId: MAYA }, isPrivileged: false, ip: '' }));
        expect(approved.error).toBeUndefined();
        expect(created()).toEqual([expect.objectContaining({ args: { title: 'Minutes', body: 'Ship it.' } })]);
    });

    it('sends a change at once when its tool is Always allow, keeping its approved card', async () => {
        const row = await connect();
        await find({ provider: P });
        await connectionTools.change({ companyId: C, connectionId: String(row._id), tool: 'create_note', fields: { permission: 'allow' } });
        pick([{ tool: 'notesmcp.create_note', arguments: { title: 'Minutes', body: 'Ship it.' } }]);
        const out = await step([P]);
        expect(out.proposals).toEqual([expect.objectContaining({ provider: P, tool: 'notesmcp.create_note', sent: true })]);
        expect(server.calls.filter((call) => call.name === 'create_note')).toEqual([expect.objectContaining({ args: { title: 'Minutes', body: 'Ship it.' } })]);
        expect(mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS][0]).toMatchObject({ status: 'approved', decidedBy: MAYA });
    });

    it('does not file a change to a live app for an asker without the connectors right', async () => {
        await connect();
        evaluatePermission.mockResolvedValueOnce(0);
        pick([{ tool: 'notesmcp.create_note', arguments: { title: 'Minutes', body: 'Ship it.' } }]);
        const out = await step([P]);
        expect(out.proposals).toEqual([]);
        expect(out.notes).toEqual([expect.objectContaining({ code: 'not_allowed' })]);
        expect(mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS] || []).toEqual([]);
    });
});
