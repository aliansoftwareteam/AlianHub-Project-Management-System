const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
const mockPriced = { ok: true };
jest.mock('../Modules/AICore/usage', () => ({
    checkConfiguredModelPriced: () => (mockPriced.ok ? { ok: true, reason: '' } : { ok: false, reason: 'The configured model has no price.', code: 'unpriced_model' }),
    summarize: jest.fn(() => ({ costUsd: 0, totalTokens: 0, model: 'm' })),
}));
const mockBudget = { ok: true };
jest.mock('../Modules/Agents/budget', () => ({
    check: jest.fn(async () => (mockBudget.ok ? { ok: true, reason: '' } : { ok: false, reason: 'Monthly AI budget reached.', code: 'budget' })),
    alertIfCrossed: jest.fn(async () => null),
}));
const mockAi = { off: false };
jest.mock('../Modules/AICore/aiSwitch', () => ({
    AI_OFF: 'ai_off',
    assertAllowed: jest.fn(async () => { if (mockAi.off) throw Object.assign(new Error('AI is switched off in this workspace.'), { code: 'ai_off' }); }),
    isAiOff: (e) => e && e.code === 'ai_off',
}));
const mockPausedProjects = [];
jest.mock('../Modules/Agents/projectLimits', () => ({ pausedAmong: jest.fn(async (companyId, ids) => ids.filter((id) => mockPausedProjects.includes(id))) }));
const mockLocked = { on: false };
jest.mock('../Modules/Entitlements/lifecycleGuard', () => ({ writable: () => !mockLocked.on }));
jest.mock('../Modules/Agents/engine/graph', () => ({ runGraph: jest.fn(async () => ({ status: 'done' })) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { dbCollections } = require('../Config/collections');
const { runGraph } = require('../Modules/Agents/engine/graph');
const runs = require('../Modules/Agents/runs');

const C = 'c1';
const AGENT_ID = '6f0000000000000000000a01';
const TASK_ID = '6f0000000000000000000701';
const P1 = '6f0000000000000000000b01';
const WORKSPACE = '6f00000000000000000000c1';
const PERSON = '6f0000000000000000000001';
const allowModes = (allowedModes) => mockDb.seed(dbCollections.COMPANIES, { _id: WORKSPACE, agentPolicy: { allowedModes } });
const agent = (over = {}) => ({ _id: AGENT_ID, name: 'Writer', autonomy: 1, allowedActions: [], account: 'workspace', spendCapUsd: 10, runsOn: 'computer', ownerId: PERSON, ...over });
const serverAgent = (over = {}) => agent({ runsOn: 'server', ...over });
const runRows = () => mockDb.store[SCHEMA_TYPE.AGENT_RUNS] || [];

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockPriced.ok = true;
    mockBudget.ok = true;
    mockAi.off = false;
    mockLocked.on = false;
    mockPausedProjects.length = 0;
    mockDb.seed(SCHEMA_TYPE.AGENTS, agent());
});

describe('starting a run for an agent that runs on its owner\'s computer: skipped checks', () => {
    it('needs no priced AI model', async () => {
        mockPriced.ok = false;
        expect(await runs.canStart(agent(), { companyId: C, startedBy: PERSON })).toEqual({ ok: true, reason: '' });
        expect((await runs.canStart(serverAgent(), { companyId: C, startedBy: PERSON })).ok).toBe(false);
    });

    it('ignores the agent\'s spend cap', async () => {
        const spent = { spendCapUsd: 1, spendMonth: { month: runs.monthKey(), usd: 5 } };
        expect((await runs.canStart(agent(spent), { companyId: C, startedBy: PERSON })).ok).toBe(true);
        expect((await runs.canStart(serverAgent(spent), { companyId: C, startedBy: PERSON })).reason).toMatch(/Spend cap reached/);
    });

    it('leaves the workspace budget alone', async () => {
        mockBudget.ok = false;
        expect((await runs.canStart(agent(), { companyId: C, startedBy: PERSON })).ok).toBe(true);
        expect((await runs.canStart(serverAgent(), { companyId: C, startedBy: PERSON })).ok).toBe(false);
    });
});

describe('starting a run for an agent that runs on its owner\'s computer: kept checks', () => {
    it('takes work from its owner alone', async () => {
        for (const startedBy of ['6f0000000000000000000002', null, undefined]) {
            const out = await runs.canStart(agent(), { companyId: C, startedBy });
            expect(out).toEqual({ ok: false, code: 'only_its_owner', reason: "Writer runs on its owner's computer and with their Claude plan, so only its owner can give it work." });
            expect((await runs.canStart(serverAgent(), { companyId: C, startedBy })).ok).toBe(true);
        }
    });

    it('refuses a paused agent', async () => {
        expect((await runs.canStart(agent({ paused: true, pausedReason: 'pause_all' }), { companyId: C, startedBy: PERSON })).reason).toBe('Agent is paused (pause_all).');
    });

    it('refuses while the workspace is read-only', async () => {
        mockLocked.on = true;
        expect((await runs.canStart(agent(), { companyId: C, startedBy: PERSON })).code).toBe('instance_locked');
    });

    it('refuses an agent waiting for approval', async () => {
        const out = await runs.canStart(agent({ approval: { state: 'pending' } }), { companyId: C, startedBy: PERSON });
        expect(out).toMatchObject({ ok: false, code: 'awaiting_approval' });
    });

    it('refuses where agents are paused in the project', async () => {
        mockPausedProjects.push(P1);
        expect((await runs.canStart(agent(), { companyId: C, startedBy: PERSON, projectId: P1 })).code).toBe('project_paused');
    });

    it('refuses while AI is off in the workspace', async () => {
        mockAi.off = true;
        expect((await runs.canStart(agent(), { companyId: C, startedBy: PERSON })).code).toBe('ai_off');
    });

    it('refuses while an admin has personal accounts switched off, and says who can change it', async () => {
        allowModes(['workspace', 'local']);
        const out = await runs.canStart(agent(), { companyId: WORKSPACE, startedBy: PERSON });
        expect(out).toMatchObject({ ok: false, code: 'personal_off' });
        expect(out.reason).toMatch(/An owner or admin can allow them again/);
    });

    it('starts where personal accounts are the only ones allowed, and leaves agents on the server to the workspace\'s own rules', async () => {
        allowModes(['personal']);
        expect(await runs.canStart(agent(), { companyId: WORKSPACE, startedBy: PERSON })).toEqual({ ok: true, reason: '' });
        mockDb.store[dbCollections.COMPANIES].length = 0;
        allowModes(['workspace']);
        expect(await runs.canStart(serverAgent(), { companyId: WORKSPACE, startedBy: PERSON })).toEqual({ ok: true, reason: '' });
    });

    it('refuses past the loop depth', async () => {
        expect((await runs.canStart(agent(), { companyId: C, startedBy: PERSON, depth: 99 })).code).toBe(runs.LOOP_DEPTH_EXCEEDED);
    });

    it('keeps the daily run limit', async () => {
        mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: AGENT_ID, status: 'done', startedAt: new Date() });
        expect((await runs.canStart(agent({ rateLimitPerDay: 1 }), { companyId: C, startedBy: PERSON })).reason).toMatch(/Daily run limit reached/);
    });

    it('still refuses a scheduled start, which needs the person at their PC in version 1', async () => {
        expect((await runs.canStart(agent({ autonomy: 3 }), { companyId: C, startedBy: PERSON, trigger: 'schedule' })).reason).toMatch(/Personal accounts cannot run unattended/);
    });
});

describe('the run it writes', () => {
    it('is queued for a PC, on the person\'s own plan, and not billed to the workspace', async () => {
        const { run } = await runs.start(C, { agent: agent(), taskId: TASK_ID, projectId: P1, skill: 'qa-review', trigger: 'manual', startedBy: 'u1', viaAccount: 'workspace' });
        expect(run).toMatchObject({
            status: 'queued', runsOn: 'computer', viaAccount: 'personal', computerId: null, takenAt: null, lastSeenAt: null, waitReason: null,
            spend: expect.objectContaining({ billedToWorkspace: false }),
        });
    });

    it('is unchanged for an agent that runs on the server', async () => {
        const { run } = await runs.start(C, { agent: serverAgent(), taskId: TASK_ID, projectId: P1, skill: 'qa-review', trigger: 'manual', startedBy: 'u1' });
        expect(run).toMatchObject({ status: 'running', viaAccount: 'workspace', spend: expect.objectContaining({ billedToWorkspace: true }) });
        expect(run.runsOn).toBeUndefined();
    });

    it('is not executed by the server, whoever calls executeSkill', async () => {
        const { run } = await runs.start(C, { agent: agent(), taskId: TASK_ID, projectId: P1, skill: 'qa-review', trigger: 'manual', startedBy: 'u1' });
        const out = await runs.executeSkill(C, run, agent(), { _id: TASK_ID }, {});
        expect(out).toEqual({ status: 'queued', outcome: runs.WAITS_FOR_COMPUTER });
        expect(runGraph).not.toHaveBeenCalled();
        expect(runRows()[0].status).toBe('queued');
    });

    it('is still deduplicated by the open-run rule', async () => {
        const first = await runs.start(C, { agent: agent(), taskId: TASK_ID, projectId: P1, trigger: 'manual', startedBy: 'u1' });
        const { createSchema } = { createSchema: require('../utils/mongo-handler/createSchema') };
        mockDb.uniqueFromSchema(SCHEMA_TYPE.AGENT_RUNS, createSchema.agentRunsSchema);
        const second = await runs.start(C, { agent: agent(), taskId: TASK_ID, projectId: P1, trigger: 'mention', startedBy: 'u2' });
        expect(second).toMatchObject({ deduplicated: true, run: expect.objectContaining({ _id: first.run._id }) });
    });
});

describe('a server restart', () => {
    it('leaves runs on a PC alone and still fails its own stale runs', async () => {
        const pc = mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: AGENT_ID, status: 'running', runsOn: 'computer', startedAt: new Date() });
        const queued = mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: AGENT_ID, status: 'queued', runsOn: 'computer', startedAt: new Date() });
        const own = mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: AGENT_ID, status: 'running', startedAt: new Date() });
        expect(await runs.reapStale(C)).toEqual({ reaped: 1 });
        const status = (row) => runRows().find((r) => r._id === row._id).status;
        expect([status(pc), status(queued), status(own)]).toEqual(['running', 'queued', 'failed']);
    });
});

describe('stopping', () => {
    const queuedRun = async () => (await runs.start(C, { agent: agent(), taskId: TASK_ID, projectId: P1, trigger: 'manual', startedBy: 'u1' })).run;

    it('Stop ends a queued run on a PC', async () => {
        const run = await queuedRun();
        expect((await runs.stop(C, run._id, 'u1')).run).toMatchObject({ status: 'stopped' });
    });

    it('pause all ends it', async () => {
        const run = await queuedRun();
        expect((await runs.pauseAll(C, 'pause_all', 'u1')).stopped).toBe(1);
        expect(runRows().find((r) => r._id === run._id).status).toBe('stopped');
    });

    it('pausing the project ends it', async () => {
        const run = await queuedRun();
        expect((await runs.stopIn(C, P1, 'paused in the project')).stopped).toBe(1);
        expect(runRows().find((r) => r._id === run._id).status).toBe('stopped');
    });
});
