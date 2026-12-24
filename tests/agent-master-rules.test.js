/* Task 139: the workspace's master rules. Words every agent reads first, and for each kind of action a limit AlianHub
   holds every agent to, on every path an agent takes: a run's review, a change a person approved, MCP, the web API and
   a PC's result. An agent's own choices may be stricter than the limits, never looser. */
const mockDb = require('./fixtures/fakeMongo').create();

const OWNER = '6f0000000000000000000001';
const ADMIN = '6f0000000000000000000002';
const MEMBER = '6f0000000000000000000003';
const GUEST = '6f0000000000000000000004';
const mockRoles = { [OWNER]: 1, [ADMIN]: 2, [MEMBER]: 3, [GUEST]: 0 };

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/permissionGuard', () => ({ getRoleType: jest.fn(async (companyId, uid) => mockRoles[uid]), isPrivileged: (role) => role === 1 || role === 2 }));

const { dbCollections } = require('../Config/collections');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const ctrl = require('../Modules/Agents/controller');
const masterRules = require('../Modules/Agents/masterRules');
const actionChoices = require('../Modules/Agents/actionChoices');
const projectPolicy = require('../Modules/Agents/projectPolicy');
const policy = require('../Modules/Agents/policy');
const { heldByChoice } = require('../Modules/Mcp/choiceGate');
const { heldResult } = require('../Modules/Agents/computerResultChoice');
const { agentPerimeter } = require('../Modules/Agents/guard');

const CID = '6f0000000000000000000c01';
const AGENT_ID = '6f0000000000000000000a01';
const TASK_ID = '6f0000000000000000000701';
const RUN_ID = '6f0000000000000000000b01';
const TOKEN_ID = '6f0000000000000000000e01';
const WORDS = 'Never share client names outside their own project.';

const AGENT_ACTOR = { kind: 'agent', userId: OWNER, agentId: AGENT_ID, agentName: 'Writer', runId: RUN_ID, viaAccount: 'workspace', tokenId: null };
const PERSON = { kind: 'human', userId: OWNER, viaAccount: 'workspace' };
const limitsWith = (over = {}) => ({ ...masterRules.limitsOf(null), ...over });
const setRules = (stored) => { mockDb.store[dbCollections.COMPANIES][0].agentPolicy = { masterRules: stored }; };
const limit = (over) => setRules({ words: '', limits: limitsWith(over) });

const answer = async (handlers, req) => {
    const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, send(sent) { this.body = sent; return this; }, json(sent) { this.body = sent; return this; }, on() {} };
    const request = { headers: { companyid: CID }, params: {}, query: {}, ip: '1.1.1.1', originalUrl: '/api/v2/agents/master-rules', url: '/api/v2/agents/master-rules', ...req };
    let passed = false;
    for (const handler of [].concat(handlers)) {
        passed = false;
        // eslint-disable-next-line no-await-in-loop
        await handler(request, res, () => { passed = true; });
        if (!passed) break;
    }
    return { code: res.statusCode, body: res.body, passed };
};
const put = (uid, body, extra = {}) => answer(ctrl.setMasterRules, { uid, method: 'PUT', body, ...extra });
const get = (uid, extra = {}) => answer(ctrl.getMasterRules, { uid, method: 'GET', ...extra });
const audits = (action) => (mockDb.store[SCHEMA_TYPE.AUDIT_LOGS] || []).filter((row) => row.action === action);
const announced = () => socketEmitter.emit.mock.calls.filter(([event, sent]) => event === 'update' && sent.module === 'agent' && sent.data.kind === 'master_rules');
const agentToken = { _id: TOKEN_ID, userId: OWNER, kind: 'agent', agentId: AGENT_ID, name: 'Writer', scopes: ['read', 'write'] };
const ownToken = { _id: TOKEN_ID, userId: OWNER, name: 'My script', scopes: ['read', 'write'] };

beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(mockDb.store).forEach((key) => { mockDb.store[key].length = 0; });
    mockDb.seed(dbCollections.COMPANIES, { _id: CID });
    mockDb.seed(dbCollections.USERS, { _id: ADMIN, Employee_Name: 'Ada Admin' });
    mockDb.seed(dbCollections.USERS, { _id: OWNER, Employee_FName: 'Omar', Employee_LName: 'Owner' });
});

describe('the rules as AlianHub keeps them', () => {
    it('start with no words and every kind left to the agents\' own choices', async () => {
        expect(await masterRules.read(CID)).toEqual({ words: '', limits: limitsWith(), updatedBy: null, updatedAt: null });
        expect(Object.values(limitsWith())).toEqual(actionChoices.KINDS.map(() => 'self'));
    });

    it('give an agent nothing to read without words, and the line that puts them first with words', () => {
        expect(masterRules.textOf({ words: '  ' })).toBe('');
        expect(masterRules.textOf({ words: WORDS })).toBe(`${masterRules.FIRST_LINE}\n\n${WORDS}`);
        expect(masterRules.FIRST_LINE).toMatch(/come first/);
    });

    it('take only text up to the most a person may write, and only the three choices for known kinds', () => {
        expect(masterRules.nextOf({ words: ` ${WORDS} `, limits: { tasks: 'never' } })).toEqual({ rules: { words: WORDS, limits: limitsWith({ tasks: 'never' }) } });
        expect(masterRules.nextOf({ words: 'x'.repeat(masterRules.WORDS_MAX + 1), limits: {} })).toMatchObject({ code: 'words' });
        expect(masterRules.nextOf({ words: 7, limits: {} })).toMatchObject({ code: 'words' });
        expect(masterRules.nextOf({ words: '', limits: { tasks: 'sometimes' } })).toMatchObject({ code: 'limits' });
        expect(masterRules.nextOf({ words: '', limits: { launch: 'never' } })).toMatchObject({ code: 'limits' });
        expect(masterRules.nextOf({ words: '', limits: ['never'] })).toMatchObject({ code: 'limits' });
        expect(masterRules.nextOf({ words: '', limits: { files: 'ask' } })).toMatchObject({ code: 'limits', error: masterRules.REFUSAL.READ_ASK });
        expect(masterRules.nextOf({ words: '', limits: { read: 'never', files: 'never', read_apps: 'self' } }).rules.limits).toMatchObject({ read: 'never', files: 'never', read_apps: 'self' });
        expect(masterRules.nextOf(null)).toMatchObject({ error: masterRules.REFUSAL.BODY });
    });

    it('throw when they cannot be read, so they never pass for a workspace without rules', async () => {
        mockDb.crud.mockRejectedValueOnce(new Error('down'));
        await expect(masterRules.read(CID)).rejects.toThrow('down');
    });
});

describe('who may set them', () => {
    it.each([['an owner', OWNER, 'Omar Owner'], ['an admin', ADMIN, 'Ada Admin']])('%s saves them, and is named with the time', async (_who, uid, name) => {
        const out = await put(uid, { words: ` ${WORDS} `, limits: { tasks: 'ask', delete: 'never' } });
        expect(out).toMatchObject({ code: 200, body: { status: true, data: { words: WORDS, limits: limitsWith({ tasks: 'ask', delete: 'never' }), updatedBy: { _id: uid, name }, mayChange: true } } });
        expect(Number.isNaN(Date.parse(out.body.data.updatedAt))).toBe(false);
        expect((await masterRules.read(CID)).limits.tasks).toBe('ask');
    });

    it('records each change with what the rules were and are, and tells the company\'s open clients', async () => {
        await put(ADMIN, { words: WORDS, limits: { comment: 'ask' } });
        const [row] = audits('agent.master_rules_changed');
        expect(row).toMatchObject({ actorId: ADMIN, entityType: 'company', entityId: CID, ip: '1.1.1.1' });
        expect(row.meta.from).toMatchObject({ words: '', limits: limitsWith() });
        expect(row.meta.to).toMatchObject({ words: WORDS, limits: limitsWith({ comment: 'ask' }) });
        expect(announced()).toHaveLength(1);
        expect(announced()[0][1]).toMatchObject({ companyId: CID, data: { kind: 'master_rules' } });
    });

    it('refuses a member and a guest, and records nothing', async () => {
        expect(await put(MEMBER, { words: WORDS, limits: {} })).toMatchObject({ code: 403 });
        expect(await put(GUEST, { words: WORDS, limits: {} })).toMatchObject({ code: 403 });
        expect(audits('agent.master_rules_changed')).toHaveLength(0);
        expect((await masterRules.read(CID)).words).toBe('');
    });

    it('refuses an owner\'s own API token, which they hold back', async () => {
        expect(await put(OWNER, { words: WORDS, limits: {} }, { apiToken: ownToken })).toMatchObject({ code: 403, body: { status: false } });
        expect((await masterRules.read(CID)).words).toBe('');
    });

    it('refuses an agent and records its attempt', async () => {
        expect(await put(OWNER, { words: '', limits: {} }, { apiToken: agentToken })).toMatchObject({ code: 403 });
        expect(audits('agent.action_refused').map((row) => row.meta && row.meta.action)).toContain(ctrl.MASTER_RULES_EDIT_ACTION);
        expect(audits('agent.master_rules_changed')).toHaveLength(0);
    });

    it('records and announces nothing for rules it does not take', async () => {
        expect(await put(OWNER, { words: WORDS, limits: { tasks: 'sometimes' } })).toMatchObject({ code: 400, body: { code: 'limits' } });
        expect(await put(OWNER, { words: 'x'.repeat(masterRules.WORDS_MAX + 1), limits: {} })).toMatchObject({ code: 400, body: { code: 'words' } });
        expect(audits('agent.master_rules_changed')).toHaveLength(0);
        expect(announced()).toHaveLength(0);
    });
});

describe('who may read them', () => {
    beforeEach(() => setRules({ words: WORDS, limits: limitsWith({ send: 'never' }), updatedBy: ADMIN, updatedByName: 'Ada Admin', updatedAt: new Date('2026-12-01T10:00:00Z') }));

    it('shows a member the rules, who changed them and when, and that they may not change them', async () => {
        expect(await get(MEMBER)).toMatchObject({ code: 200, body: { data: { words: WORDS, limits: limitsWith({ send: 'never' }), updatedBy: { _id: ADMIN, name: 'Ada Admin' }, updatedAt: '2026-12-01T10:00:00.000Z', mayChange: false } } });
    });

    it('gives the words as an agent reads them first, and no text when there are none', async () => {
        expect((await get(MEMBER)).body.data.text).toBe(`${masterRules.FIRST_LINE}\n\n${WORDS}`);
        setRules({ words: '', limits: limitsWith({ send: 'never' }) });
        expect((await get(MEMBER)).body.data.text).toBe('');
    });

    it('tells an owner they may change them, but not through a token', async () => {
        expect((await get(OWNER)).body.data.mayChange).toBe(true);
        expect((await get(OWNER, { apiToken: ownToken })).body.data.mayChange).toBe(false);
    });

    it('refuses a guest', async () => {
        expect(await get(GUEST)).toMatchObject({ code: 403 });
    });
});

describe('the limit for a kind of action', () => {
    const writer = (choices) => ({ name: 'Writer', actionChoices: { read: 'self', files: 'self', read_apps: 'self', comment: 'self', draft: 'self', tasks: 'self', ...choices } });

    it('keeps the stricter of the agent\'s own choice and the workspace\'s limit', () => {
        expect(actionChoices.choiceFor(writer({ comment: 'self' }), 'task.comment', limitsWith({ comment: 'ask' }))).toMatchObject({ choice: 'ask', byRules: true });
        expect(actionChoices.choiceFor(writer({ comment: 'never' }), 'task.comment', limitsWith({ comment: 'ask' }))).toMatchObject({ choice: 'never', byRules: false });
        expect(actionChoices.choiceFor(writer({ comment: 'ask' }), 'task.comment', limitsWith())).toMatchObject({ choice: 'ask', byRules: false });
        expect(actionChoices.stricterOf('self', 'ask')).toBe('ask');
        expect(actionChoices.stricterOf('never', 'ask')).toBe('never');
    });

    it('holds a caller with no agent record too, and says the master rules decided', () => {
        expect(actionChoices.choiceFor(null, 'task.get', limitsWith({ read: 'never' }))).toMatchObject({ choice: 'never', reason: 'An agent may never read tasks and comments: the workspace\'s master rules say "Never".' });
        expect(actionChoices.choiceFor(null, 'task.comment', limitsWith({ comment: 'ask' })).reason).toBe('the workspace\'s master rules say "Ask first" before an agent may comment, so it waits for a yes');
        expect(actionChoices.choiceFor(writer(), 'task.get', limitsWith({ read: 'ask' })).reason).toMatch(/a read cannot wait for a yes/);
    });

    it('changes nothing while every limit is left to the agents', () => {
        expect(actionChoices.choiceFor(writer({ tasks: 'ask' }), 'task.add', limitsWith())).toEqual(actionChoices.choiceFor(writer({ tasks: 'ask' }), 'task.add'));
        expect(actionChoices.choiceFor(null, 'task.add', limitsWith())).toMatchObject({ choice: 'self', reason: '' });
    });
});

describe('every write an agent makes', () => {
    const ask = (over = {}) => projectPolicy.ask({ companyId: CID, actor: AGENT_ACTOR, action: 'task.comment', params: { taskId: TASK_ID, body: 'Done' }, ...over });

    it('is refused under "Never", even a change a person approved', async () => {
        limit({ comment: 'never' });
        expect(await ask()).toMatchObject({ decision: 'refuse', byRules: true, reason: expect.stringContaining('master rules say "Never"') });
        expect(await ask({ approved: true })).toMatchObject({ decision: 'refuse', byRules: true });
    });

    it('waits for a person under "Ask first", and goes on once a person said yes', async () => {
        limit({ comment: 'ask' });
        expect(await ask()).toMatchObject({ decision: 'propose', byRules: true });
        expect((await ask({ approved: true })).decision).toBe('act');
    });

    it('is refused on a web route under "Ask first", which cannot wait for a yes', async () => {
        limit({ tasks: 'ask' });
        expect(await ask({ action: 'task.add', params: { projectId: '6f0000000000000000000d01' }, onRoute: true })).toMatchObject({ decision: 'propose' });
    });

    it('leaves a person\'s own change alone, and every agent\'s while the limits are left to the agents', async () => {
        limit({ comment: 'never' });
        expect((await ask({ actor: PERSON })).decision).toBe('act');
        limit({});
        expect((await ask()).decision).toBe('act');
    });

    it('is held in a run\'s review by the limit it is given', () => {
        const rating = { write: true, reversible: true, scope: 'task', money: false };
        const agent = { name: 'Writer', autonomy: 2, projectIds: ['6f0000000000000000000d01'] };
        const decide = (limits, action = 'task.comment', rated = rating) => policy.decide({ agent, action, params: { taskId: TASK_ID, body: 'x', projectId: '6f0000000000000000000d01' }, rating: rated, limits });
        expect(decide(limitsWith({ comment: 'ask' }))).toMatchObject({ decision: 'propose', reason: expect.stringContaining('master rules') });
        expect(decide(limitsWith({ comment: 'never' }))).toMatchObject({ decision: 'refuse' });
        expect(decide(limitsWith({ read: 'never' }), 'task.get', { ...rating, write: false })).toMatchObject({ decision: 'refuse' });
        expect(decide(limitsWith())).toEqual(decide(null));
    });
});

describe('every call over MCP', () => {
    const ctx = { companyId: CID, actor: AGENT_ACTOR, ip: '1.1.1.1', token: null };

    it('is refused and recorded under "Never", for a caller with no agent record too', async () => {
        limit({ tasks: 'never' });
        await expect(heldByChoice(ctx, 'task.add')).rejects.toThrow(/master rules say "Never"/);
        expect(audits('agent.action_refused')).toHaveLength(1);
    });

    it('files a change for a yes under "Ask first", and refuses a read, which cannot wait', async () => {
        limit({ tasks: 'ask', read: 'ask' });
        expect(await heldByChoice(ctx, 'task.add')).toMatch(/master rules say "Ask first"/);
        await expect(heldByChoice(ctx, 'task.get')).rejects.toThrow(/a read cannot wait/);
    });

    it('goes on as before while the limits are left to the agents', async () => {
        expect(await heldByChoice(ctx, 'task.add')).toBe('');
        expect(await heldByChoice(ctx, 'task.get')).toBe('');
    });
});

describe('a PC\'s answer posted on its task', () => {
    const run = { _id: RUN_ID, taskId: TASK_ID, projectId: null, computerId: null };
    const agent = { _id: AGENT_ID, name: 'Writer' };

    it('stays on the run under "Never" for comments', async () => {
        limit({ comment: 'never' });
        expect(await heldResult(CID, { run, agent, body: 'All done.' })).toEqual({ posted: false, reason: expect.stringContaining('master rules say "Never"') });
    });

    it('waits for a yes under "Ask first" for comments', async () => {
        limit({ comment: 'ask' });
        const held = await heldResult(CID, { run, agent, body: 'All done.' });
        expect(held).toMatchObject({ posted: false, proposed: true, reason: expect.stringContaining('master rules say "Ask first"') });
        expect(mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS]).toHaveLength(1);
    });
});

describe('an agent\'s reads through the web API', () => {
    const through = async (apiToken, method = 'GET', url = '/api/v2/tasks/abc') => {
        const out = await answer(agentPerimeter, { uid: OWNER, method, originalUrl: url, url, apiToken });
        return out;
    };

    it('are refused and recorded under "Never" or "Ask first" for reads', async () => {
        limit({ read: 'never' });
        expect(await through(agentToken)).toMatchObject({ code: 403, passed: false, body: { message: expect.stringContaining('master rules') } });
        limit({ read: 'ask' });
        expect(await through(agentToken)).toMatchObject({ code: 403, passed: false });
        expect(audits('agent.action_refused')).toHaveLength(2);
    });

    it('go on while reads are left to the agents, and a person\'s own token is not an agent', async () => {
        expect((await through(agentToken)).passed).toBe(true);
        limit({ read: 'never' });
        expect((await through(ownToken)).passed).toBe(true);
        expect((await through(agentToken, 'POST', '/api/v2/tasks/abc/comments')).passed).toBe(true);
    });
});
