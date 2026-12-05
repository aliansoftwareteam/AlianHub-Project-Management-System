const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0 } }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Modules/Audit/recorder', () => ({ recordAudit: jest.fn(), recordAuditFromReq: jest.fn() }));
jest.mock('../Modules/Agents/permissions', () => ({ holderMay: jest.fn(async () => ({ allowed: true, reason: '', permission: null })), REASON: 'permission_denied' }));
jest.mock('../Modules/Agents/engine/graph', () => ({ resumeGraph: jest.fn(async () => ({ resumed: false })) }));
jest.mock('../Modules/AICore/persistence', () => {
    const deleteThread = jest.fn(async () => {});
    return { deleteThread, saverFor: jest.fn(() => ({ deleteThread })), storeFor: jest.fn(() => { throw new Error('no store in this suite'); }), ready: jest.fn(async () => {}) };
});
jest.mock('../Modules/Connectors/tools', () => {
    const real = jest.requireActual('../Modules/Connectors/tools');
    return { ...real, ...real.make(require('path').join(__dirname, 'fixtures', 'connectors-chat')) };
});
jest.mock('../Modules/Connectors/resolveConnection', () => ({ resolveConnection: jest.fn(), markBroken: jest.fn(async () => {}), markBackoff: jest.fn(async () => {}), recordHealth: jest.fn(async () => {}) }));
jest.mock('../Modules/Agents/engine/safeFetch', () => ({ ...jest.requireActual('../Modules/Agents/engine/safeFetch'), safeFetch: jest.fn() }));
jest.mock('../Modules/AICore/llmProvider', () => ({ ...jest.requireActual('../Modules/AICore/llmProvider'), getProvider: jest.fn(), isAnyProviderConfigured: jest.fn(() => true) }));
jest.mock('../Modules/Agents/scope', () => ({ ...jest.requireActual('../Modules/Agents/scope'), visibleProjects: jest.fn(async () => []) }));
jest.mock('../Config/permissionGuard', () => ({ ...jest.requireActual('../Config/permissionGuard'), getRoleType: jest.fn(async () => 3) }));
jest.mock('../Modules/Knowledge/flag', () => ({ enabledFor: jest.fn(async () => false) }));
jest.mock('../Modules/Knowledge/askSources', () => ({ askSources: jest.fn(async () => []) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const { resolveConnection } = require('../Modules/Connectors/resolveConnection');
const { getProvider } = require('../Modules/AICore/llmProvider');
const egressContext = require('../Modules/Agents/engine/egressContext');
const chatDecision = require('../Modules/Connectors/chatDecision');
const chatGrants = require('../Modules/Connectors/chatGrants');
const proposals = require('../Modules/Agents/proposals');
const askConnectors = require('../Modules/AI/askConnectors');
const { askStream } = require('../Modules/AI/askStream');
const { getThread } = require('../Modules/AI/askThreads');
const { getApproval } = require('../Modules/AI/askApprovals');
const { targetsOf } = require('../Modules/AI/askTargets');

/* The card of a change asked for in the chat: Always allow, Allow for this chat, Approve, Decline. The model is faked. */

const C = '6f0000000000000000000c09';
const PRISHA = '6f0000000000000000000a07';
const OTHER = '6f0000000000000000000a08';
const KEY = 'fake.notes.create';
const NOTE = { title: 'Minutes', body: 'Approved the budget for Q4.' };
const T = SCHEMA_TYPE.CONNECTOR_CONNECTIONS;
const ENV = { CONNECTORS: 'github,fake', AGENT_TAINT_ROUTING: 'on', JWT_SECRET: 'ask-approvals-test-secret' };
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));

let row;
let provider;
const posts = () => safeFetch.mock.calls.filter(([, options]) => options.method === 'post');
const proposalRow = (id) => mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS].find((p) => String(p._id) === String(id));
const connectionRow = () => mockDb.store[T].find((r) => r._id === row._id);
const savedLevel = () => ((connectionRow().toolPermissions || []).find((p) => p.key === KEY) || {}).permission || 'approval';
const thread = (ownerId = PRISHA) => mockDb.seed(SCHEMA_TYPE.ASK_THREADS, { ownerId, title: 'Notes', turns: [], turnCount: 0, lastTurnAt: new Date() });
const granted = (threadId, key = KEY) => chatGrants.granted({ companyId: C, userId: PRISHA, threadId, key, connectionId: String(row._id) });

const model = (calls) => getProvider.mockReturnValue({ chat: jest.fn(async (opts) => ({ content: opts.jsonMode ? JSON.stringify({ calls }) : 'Done.', totalTokens: 5, model: 'm-1' })) });
const ask = async (threadId = '', args = NOTE) => {
    model([{ tool: KEY, arguments: args }]);
    const out = await egressContext.run({ companyId: C, actor: PRISHA }, () => askConnectors.readStep({ companyId: C, userId: PRISHA, question: 'save a note', apps: ['fake'], threadId: String(threadId) }));
    return out.proposals[0];
};
const decide = (id, choice, over = {}) => egressContext.run({ companyId: C }, () => chatDecision.approve(C, id, { chatDecision: choice, decider: { kind: 'human', userId: PRISHA }, isPrivileged: false, ip: '', ...over }));

const res = () => {
    const out = { code: 200, body: null };
    out.status = (code) => { out.code = code; return out; };
    out.send = (body) => { out.body = body; return out; };
    return out;
};
const get = async (handler, uid, id) => {
    const out = res();
    await handler({ headers: { companyid: C }, uid, params: { id: String(id) }, query: {}, body: {} }, out);
    return out;
};

beforeEach(async () => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    provider = { status: 200, body: { id: 'n-77' } };
    safeFetch.mockImplementation(async () => ({ status: provider.status, headers: {}, body: JSON.stringify(provider.body) }));
    row = mockDb.seed(T, { companyId: C, userId: PRISHA, provider: 'fake', status: 'connected', handles: { access: 'h', refresh: 'r' }, scopes: ['notes.read', 'notes.write'], deletedStatusKey: 0 });
    resolveConnection.mockImplementation(async () => ({ connectionId: String(row._id), scopes: ['notes.read', 'notes.write'], toolPermissions: connectionRow().toolPermissions, getAccessToken: async () => 'token' }));
});

afterAll(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));

describe('Approve', () => {
    it('sends this request alone: the level stays and the next one in the chat waits again', async () => {
        const mine = thread();
        const filed = await ask(mine._id);
        expect(posts()).toEqual([]);
        const out = await decide(filed.proposalId, 'once');
        expect(out.error).toBeUndefined();
        expect(posts()).toHaveLength(1);
        expect(savedLevel()).toBe('approval');
        expect(await granted(mine._id)).toBe(false);
        expect((await ask(mine._id)).sent).toBeUndefined();
        expect(posts()).toHaveLength(1);
    });

    it('grants no chat even for a tool saved as Allow for this chat', async () => {
        connectionRow().toolPermissions = [{ key: KEY, permission: 'chat' }];
        const mine = thread();
        await decide((await ask(mine._id)).proposalId, 'once');
        expect(await granted(mine._id)).toBe(false);
    });
});

describe('Allow for this chat', () => {
    it('keeps the saved level and runs that tool without asking in that chat only', async () => {
        const mine = thread();
        const another = thread();
        const out = await decide((await ask(mine._id)).proposalId, 'chat');
        expect(out.remembered).toBe('chat');
        expect(savedLevel()).toBe('approval');
        expect(await granted(mine._id)).toBe(true);
        expect(await granted(mine._id, 'github.pull_request.comment')).toBe(false);

        expect((await ask(mine._id, { title: 'Second', body: 'Other text.' })).sent).toBe(true);
        expect(posts()).toHaveLength(2);
        expect((await ask(another._id)).sent).toBeUndefined();
        expect(posts()).toHaveLength(2);
    });

    it('is refused for a card that belongs to no saved chat, and nothing is sent', async () => {
        const filed = await ask('');
        expect(await decide(filed.proposalId, 'chat')).toMatchObject({ status: 409 });
        expect(posts()).toEqual([]);
    });
});

describe('Always allow', () => {
    it('saves the tool as Always allow, so a new chat does not ask', async () => {
        const out = await decide((await ask(thread()._id)).proposalId, 'always');
        expect(out.remembered).toBe('always');
        expect(savedLevel()).toBe('allow');
        expect((await ask(thread()._id)).sent).toBe(true);
        expect(posts()).toHaveLength(2);
    });

    it.each(['always', 'chat'])('remembers nothing for "%s" when the app refuses the change', async (choice) => {
        const mine = thread();
        const filed = await ask(mine._id);
        provider = { status: 400, body: {} };
        const out = await decide(filed.proposalId, choice);
        expect(out.remembered).toBeUndefined();
        expect(savedLevel()).toBe('approval');
        expect(await granted(mine._id)).toBe(false);
        expect(proposalRow(filed.proposalId).delivery[0]).toMatchObject({ ok: false, error: expect.stringContaining('400') });
    });
});

describe('a Blocked tool allowed for one chat', () => {
    const allowInChat = (threadId) => require('../Modules/Connectors/toolPermissions').change({ companyId: C, row: connectionRow(), key: KEY, body: { permission: 'chat', threadId: String(threadId) }, actor: { id: PRISHA } });
    const step = (threadId) => {
        model([{ tool: KEY, arguments: NOTE }]);
        return egressContext.run({ companyId: C, actor: PRISHA }, () => askConnectors.readStep({ companyId: C, userId: PRISHA, question: 'save a note', apps: ['fake'], threadId: String(threadId) }));
    };

    it('runs there without a card, stays Blocked in another chat, and keeps its saved level', async () => {
        connectionRow().toolPermissions = [{ key: KEY, permission: 'blocked' }];
        const mine = thread();
        const another = thread();
        expect((await step(mine._id)).blocked.map((b) => b.tool)).toEqual([KEY]);
        expect(posts()).toEqual([]);

        expect(await allowInChat(mine._id)).toMatchObject({ permission: 'blocked', allowedInChat: true });
        expect(savedLevel()).toBe('blocked');

        const here = await step(mine._id);
        expect(here.proposals).toEqual([expect.objectContaining({ sent: true })]);
        expect(posts()).toHaveLength(1);

        const elsewhere = await step(another._id);
        expect(elsewhere.blocked.map((b) => b.tool)).toEqual([KEY]);
        expect(elsewhere.proposals).toEqual([]);
        expect(posts()).toHaveLength(1);
    });
});

describe('who may decide', () => {
    it('is the connection\'s owner, signed in, once', async () => {
        const filed = await ask(thread()._id);
        expect(await decide(filed.proposalId, 'always', { decider: { kind: 'human', userId: OTHER }, isPrivileged: true })).toMatchObject({ status: 403 });
        expect(await decide(filed.proposalId, 'always', { viaToken: true })).toMatchObject({ status: 403 });
        expect(await decide(filed.proposalId, 'forever')).toMatchObject({ status: 400 });
        expect(posts()).toEqual([]);
        expect(savedLevel()).toBe('approval');

        await decide(filed.proposalId, 'once');
        expect(await decide(filed.proposalId, 'once')).toMatchObject({ status: 409 });
        expect(posts()).toHaveLength(1);
    });

    it('Decline sends nothing and remembers nothing', async () => {
        const mine = thread();
        const filed = await ask(mine._id);
        await proposals.decline(C, filed.proposalId, { decider: { kind: 'human', userId: PRISHA }, ip: '' });
        expect(posts()).toEqual([]);
        expect(proposalRow(filed.proposalId).status).toBe('declined');
        expect(await granted(mine._id)).toBe(false);
        expect(await decide(filed.proposalId, 'once')).toMatchObject({ status: 409 });
    });
});

describe('the card after a reload', () => {
    it('is kept on the chat\'s turn and read back by its owner alone, with the result and its link', async () => {
        model([{ tool: KEY, arguments: NOTE }]);
        const sse = res();
        await askStream({ headers: { companyid: C }, uid: PRISHA, params: {}, query: {}, body: { question: 'save a note', context: [{ kind: 'connector', id: 'fake' }] } }, sse);
        const { threadId, connectors: { proposals: [filed] } } = sse.body.data;

        const saved = await get(getThread, PRISHA, threadId);
        expect(saved.body.data.turns[0].proposals).toEqual([filed.proposalId]);

        const waiting = await get(getApproval, PRISHA, filed.proposalId);
        expect(waiting.body.data).toMatchObject({ status: 'pending', inChat: true, app: 'Fake', card: { title: 'Minutes', text: NOTE.body }, delivery: null });
        expect((await get(getApproval, OTHER, filed.proposalId)).code).toBe(404);

        provider = { status: 200, body: { id: 'https://notes.fake.test/n-77' } };
        await decide(filed.proposalId, 'once');
        const done = await get(getApproval, PRISHA, filed.proposalId);
        expect(done.body.data).toMatchObject({ status: 'approved', delivery: { ok: true, link: 'https://notes.fake.test/n-77' } });
    });
});

describe('names instead of ids', () => {
    const reads = [{ detail: JSON.stringify({ results: [{ id: '11111111-2222-3333-4444-555555555555', title: 'Budget page' }, { channel_id: 'C012', name: 'general' }] }) }];

    it('names what a read of the question showed, and leaves an unknown id unnamed', () => {
        const args = { page_id: '11111111222233334444555555555555', channelId: 'C012', data: { database_id: 'db-9' }, body: 'hello' };
        expect(targetsOf(args, reads)).toEqual([
            { id: '11111111222233334444555555555555', title: 'Budget page' },
            { id: 'C012', title: 'general' },
            { id: 'db-9', title: '' },
        ]);
    });
});
