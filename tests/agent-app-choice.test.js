const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0 } }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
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
jest.mock('../Modules/Connectors/resolveConnection', () => ({ resolveConnection: jest.fn() }));
jest.mock('../Modules/Agents/engine/safeFetch', () => ({
    ...jest.requireActual('../Modules/Agents/engine/safeFetch'),
    safeFetch: jest.fn(),
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const { resolveConnection } = require('../Modules/Connectors/resolveConnection');
const agentConnectors = require('../Modules/Agents/agentConnectors');
const proposals = require('../Modules/Agents/proposals');

/* An agent has no one to ask which app to use, so changes for two apps wait until a person keeps one app's. */

const C = '6f0000000000000000000c09';
const PRISHA = '6f0000000000000000000a09';
const AGENT_ID = '6f0000000000000000000b09';
const PROJECT = '6f0000000000000000000e09';
const ENV = { CONNECTORS: 'github,fake', AGENT_TAINT_ROUTING: 'on' };
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
const NOTE = { action: 'fake.notes.create', params: { title: 'Update', body: 'Shipped.' } };
const COMMENT = { action: 'github.pull_request.comment', params: { owner: 'acme', repo: 'web', pullNumber: 482, body: 'Shipped.' } };
const TICKED = [{ provider: 'fake', tools: [NOTE.action] }, { provider: 'github', tools: [COMMENT.action] }];
const SCOPES = Object.freeze({ github: ['repo'], fake: ['notes.read', 'notes.write'] });

const fromAgentRun = (changes) => proposals.create(C, {
    agent: { _id: AGENT_ID, name: 'Digest', connectors: TICKED }, projectId: PROJECT, what: 'Tell the team', why: 'The release shipped',
    changes: changes.map((c) => ({ ...c, params: { ...c.params } })), connectionOwner: PRISHA,
});
const approve = (id) => proposals.approve(C, id, { decider: { kind: 'human', userId: PRISHA }, isPrivileged: false, ip: '' });
const sent = () => safeFetch.mock.calls.filter(([, options]) => options.method === 'post');

beforeEach(() => {
    Object.assign(process.env, ENV);
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    resolveConnection.mockImplementation(async ({ provider }) => ({ connectionId: `conn-${provider}`, scopes: SCOPES[provider], getAccessToken: async () => `${provider}-token` }));
    safeFetch.mockImplementation(async () => ({ status: 200, headers: {}, body: JSON.stringify({ id: 'n-1' }) }));
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: AGENT_ID, name: 'Digest', allowedActions: [], autonomy: 3, connectors: TICKED });
});

afterAll(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));

describe('which apps an agent\'s changes go to', () => {
    it('names each app a change would send something to, once, and no app for a single one', () => {
        expect(agentConnectors.appsWrittenTo([NOTE, COMMENT, NOTE]).map((app) => app.provider)).toEqual(['fake', 'github']);
        expect(agentConnectors.appChoiceOf([NOTE, NOTE])).toBeNull();
        expect(agentConnectors.appChoiceOf([NOTE, COMMENT]).map((app) => app.name)).toEqual(['Fake', 'GitHub']);
    });
});

describe('an agent run with two apps that conflict', () => {
    it('files a proposal that names the choice, and sends nothing to either app', async () => {
        const p = await fromAgentRun([NOTE, COMMENT]);
        expect(p.why).toMatch(/^These changes go to Fake and GitHub, and an agent does not choose between apps\. Decline this/);
        expect(sent()).toEqual([]);
    });

    it('cannot be approved while it still holds changes for both apps', async () => {
        const p = await fromAgentRun([NOTE, COMMENT]);
        const out = await approve(p._id);
        expect(out).toMatchObject({ status: 409, reason: 'choose_app' });
        expect(sent()).toEqual([]);
        expect((await proposals.get(C, p._id)).status).toBe('pending');
    });

    it('is approved as usual when its changes go to one app', async () => {
        const p = await fromAgentRun([NOTE]);
        expect(p.why).toBe('The release shipped');
        const out = await approve(p._id);
        expect(out.applied).toEqual([expect.objectContaining({ action: NOTE.action, ok: true })]);
        expect(sent()).toHaveLength(1);
    });
});
