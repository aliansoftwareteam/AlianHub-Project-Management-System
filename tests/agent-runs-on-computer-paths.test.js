/* Every way a run starts leaves a run of an agent set to "Runs on my computer" queued for its owner's PC:
 * the server never executes it. Chat is covered in agent-chat-mentions.test.js. */
process.env.STORAGE_TYPE = 'server';
jest.setTimeout(30000);
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../common-storage/common-server.js', () => ({ handleStoredFileCopy: jest.fn(), handleTaskAttachmentsDuplicateFunctionality: jest.fn() }));
jest.mock('../Modules/Comments/helpers/commentNotifications', () => ({ resolveMentionIds: jest.fn(async () => []), deliverMentions: jest.fn(async () => []) }));
jest.mock('../Modules/AICore/aiSwitch', () => ({ AI_OFF: 'ai_off', allowed: jest.fn(async () => true), assertAllowed: jest.fn(async () => {}), isAiOff: () => false }));
// No priced model and no budget: a run on the person's own plan needs neither.
jest.mock('../Modules/AICore/usage', () => ({ checkConfiguredModelPriced: () => ({ ok: false, reason: 'No priced model.' }), summarize: jest.fn(() => ({ costUsd: 0, totalTokens: 0, model: 'm' })) }));
jest.mock('../Modules/Agents/budget', () => ({ check: jest.fn(async () => ({ ok: false, reason: 'No budget.' })), alertIfCrossed: jest.fn(async () => null) }));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => ({ status: true })) }));
jest.mock('../Modules/Knowledge/ingest/events', () => ({ publishCommentChanged: jest.fn(), publishGuideSaved: jest.fn() }));
jest.mock('../Modules/Agents/engine/graph', () => ({ runGraph: jest.fn(async () => ({ status: 'done' })) }));
jest.mock('../Modules/Agents/schedules/ownerAccess', () => ({ ownerMayRun: jest.fn(async () => ({ ok: true })), taskScopeFor: jest.fn(async () => ({})) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { agentRunsSchema } = require('../utils/mongo-handler/createSchema');
const world = require('./fixtures/accessWorld');
const expressRequest = require('./fixtures/expressRequest');
const { AI_RIGHT } = require('../Config/aiRights');
const { runGraph } = require('../Modules/Agents/engine/graph');
const runs = require('../Modules/Agents/runs');
const triggers = require('../Modules/Agents/triggers');
const agentsCtrl = require('../Modules/Agents/controller');
const actionChoices = require('../Modules/Agents/actionChoices');
const policy = require('../Modules/Agents/policy');
const workflows = require('../Modules/Workflows');
const workflowAgentRun = require('../Modules/Workflows/agentRun');
const runAgentAction = require('../Modules/Automations/engine/actions/runAgent');
const executeAgents = require('../Modules/AIProjectGenerator/executeAgents');
const { attachSplit } = require('../Modules/AIProjectGenerator/planSplit');
const { runReport } = require('../Modules/Agents/schedules/reportRun');

const { CID, OWNER, ADMIN, INSIDER, OUTSIDER, P_OPEN, T_OPEN, settle } = world;
const { seed, rows, task } = world.create(mockDb);

const WRITER = '6f0000000000000000000a21';
const SERVER_AGENT = '6f0000000000000000000a22';
const RULE = '6f0000000000000000000c21';

const respond = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.send = (b) => { r.body = b; return r; }; r.json = r.send; return r; };
const call = async (handler, req) => { const r = respond(); await handler(expressRequest({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, ...req }), r); await settle(); return r; };
const runRows = () => rows(SCHEMA_TYPE.AGENT_RUNS);
const agentRow = (id) => rows(SCHEMA_TYPE.AGENTS).find((row) => String(row._id) === id);
const writer = () => agentRow(WRITER);

const expectQueuedOnly = () => {
    expect(runRows()).toEqual([expect.objectContaining({ agentId: WRITER, status: 'queued', runsOn: 'computer', viaAccount: 'personal' })]);
    expect(runGraph).not.toHaveBeenCalled();
};

beforeAll(() => {
    require('../Modules/AICore/persistence').useInMemory();
    mockDb.uniqueFromSchema(SCHEMA_TYPE.AGENT_RUNS, agentRunsSchema);
});

beforeEach(() => {
    jest.clearAllMocks();
    seed();
    const agent = (_id, name, over = {}) => mockDb.seed(SCHEMA_TYPE.AGENTS, {
        _id, name, autonomy: 1, allowedActions: [], account: 'workspace', spendCapUsd: 10, paused: false, deletedStatusKey: 0, projectIds: [],
        skills: [{ key: 'qa-review', name: 'QA', enabled: true }], ownerId: INSIDER, ...over,
    });
    agent(WRITER, 'Writer', { runsOn: 'computer' });
    agent(SERVER_AGENT, 'Server helper', { ownerId: OWNER });
    mockDb.seed(SCHEMA_TYPE.AUTOMATION_RULES, { _id: RULE, name: 'Write on create', createdBy: INSIDER });
    jest.spyOn(workflows, 'enqueueForAgentRun');
});

afterEach(() => workflows.enqueueForAgentRun.mockRestore());

describe('each start path leaves the run queued', () => {
    it('a person starting it by hand', async () => {
        const r = await call(agentsCtrl.startRun, { uid: INSIDER, body: { agentId: WRITER, taskId: T_OPEN, trigger: 'manual' } });
        expect(r.body).toMatchObject({ status: true, statusText: expect.stringMatching(/queued/), data: { status: 'queued' } });
        expectQueuedOnly();
        expect(workflows.enqueueForAgentRun).not.toHaveBeenCalled();
    });

    it('a repeated request lands on the job it started and carries no word of the job\'s conversation', async () => {
        const start = () => call(agentsCtrl.startRun, { uid: INSIDER, body: { agentId: WRITER, taskId: T_OPEN, idempotencyKey: 'click-1' } });
        const first = await start();
        runRows()[0].talk = [{ from: 'person', text: 'Private words.', at: new Date() }];
        const second = await start();
        expect(second.body).toMatchObject({ status: true, data: { _id: first.body.data._id, deduplicated: true } });
        expect(JSON.stringify(second.body)).not.toContain('Private words.');
    });

    it('a person giving it a task (assignment)', async () => {
        await call(agentsCtrl.startRun, { uid: INSIDER, body: { agentId: WRITER, taskId: T_OPEN, trigger: 'assignment' } });
        expect(runRows()[0].trigger).toBe('assignment');
        expectQueuedOnly();
    });

    it('an @mention in a task comment', async () => {
        const out = await triggers.fromComment(CID, { authorId: INSIDER, taskId: T_OPEN, message: `@[Writer](agent_${WRITER}) please draft it` });
        await settle();
        expect(out).toEqual([expect.objectContaining({ agentId: WRITER, started: true })]);
        expect(runRows()[0].trigger).toBe('mention');
        expectQueuedOnly();
    });

    it('triggers.dispatch with workflows on', async () => {
        const { run } = await runs.start(CID, { agent: writer(), taskId: T_OPEN, projectId: P_OPEN, trigger: 'manual', startedBy: INSIDER });
        triggers.dispatch(CID, run, writer(), task(T_OPEN), { userId: INSIDER });
        await settle();
        expect(workflows.enqueueForAgentRun).not.toHaveBeenCalled();
        expectQueuedOnly();
    });

    it('the workflow queue refuses to take it', async () => {
        const { run } = await runs.start(CID, { agent: writer(), taskId: T_OPEN, projectId: P_OPEN, trigger: 'manual', startedBy: INSIDER });
        expect(await workflows.enqueueForAgentRun(CID, run, {})).toBeNull();
        expect(rows(SCHEMA_TYPE.WORKFLOW_RUNS)).toHaveLength(0);
    });

    it('a workflow step, which waits instead of executing', async () => {
        await expect(workflowAgentRun.runAgent({ companyId: CID, workflowRunId: 'w1', stepId: 's1', agentId: WRITER, taskId: T_OPEN, startedBy: INSIDER }))
            .rejects.toThrow(/waits for its owner's computer/);
        expectQueuedOnly();
        const [run] = runRows();
        await expect(workflowAgentRun.runAgent({ companyId: CID, workflowRunId: 'w1', stepId: 's1', agentRunId: String(run._id) })).rejects.toThrow(/waits for its owner's computer/);
        expectQueuedOnly();
    });

    it('an automation rule', async () => {
        const out = await runAgentAction.run({
            companyId: CID, entity: { kind: 'task', id: T_OPEN }, config: { agent: 'Writer' },
            context: { runId: 'auto1', ruleId: RULE, ruleName: 'Write on create', depth: 0, task: task(T_OPEN) },
        });
        expect(out).toMatchObject({ verdict: 'queued', changed: false, status: 'queued' });
        expectQueuedOnly();
    });

    it('the AI project generator', async () => {
        const out = await executeAgents.queueRuns({
            companyId: CID, uid: INSIDER, projectId: P_OPEN, agents: [writer()],
            pairs: [{ planTask: { split: { label: 'agent', agentId: WRITER, skill: 'qa-review', reason: 'drafting' } }, doc: task(T_OPEN) }],
        });
        await settle();
        expect(out).toEqual({ runsQueued: 1, runsRefused: [] });
        expectQueuedOnly();
    });

    it('a scheduled report is refused before any run: unattended starts need the person at their PC in version 1', async () => {
        const out = await runReport(CID, { agent: { ...writer(), autonomy: 3 }, schedule: { _id: 's1', ownerId: INSIDER, report: 'daily_briefing', options: {} }, slot: Date.now() });
        expect(out).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/unattended/) });
        expect(runRows()).toHaveLength(0);
    });

    it('an agent on the server is still held to the price and budget checks', async () => {
        const r = await call(agentsCtrl.startRun, { uid: OWNER, body: { agentId: SERVER_AGENT, taskId: T_OPEN, trigger: 'manual' } });
        expect(r.code).toBe(409);
        expect(runRows()).toEqual([]);
    });
});

describe('only its owner gives work to an agent on a computer', () => {
    const ONLY_IAN = "Writer runs on Ian Insider's computer and with Ian Insider's Claude plan, so only Ian Insider can give it work.";
    const mention = `@[Writer](agent_${WRITER}) please draft it`;
    const plan = () => ({ project: {}, sprints: [{ tasks: [{ TaskName: 'Audit https://example.com/checkout for contrast', descriptionBlocks: [] }] }] });
    const splitOf = (labelled) => labelled.sprints[0].tasks[0].split;

    it.each([['manual'], ['assignment']])('someone else who starts it on a task (%s) reads why it does not', async (trigger) => {
        const r = await call(agentsCtrl.startRun, { uid: ADMIN, body: { agentId: WRITER, taskId: T_OPEN, trigger } });
        expect(r.code).toBe(409);
        expect(r.body.statusText).toBe(ONLY_IAN);
        expect(runRows()).toEqual([]);
    });

    it('someone else who names it in a comment starts nothing', async () => {
        expect(await triggers.fromComment(CID, { authorId: ADMIN, taskId: T_OPEN, message: mention })).toEqual([]);
        await settle();
        expect(runRows()).toEqual([]);
    });

    it('a rule works for the person who made it, so one someone else made starts nothing', async () => {
        rows(SCHEMA_TYPE.AUTOMATION_RULES)[0].createdBy = ADMIN;
        await expect(runAgentAction.run({
            companyId: CID, entity: { kind: 'task', id: T_OPEN }, config: { agent: 'Writer' },
            context: { runId: 'auto1', ruleId: RULE, ruleName: 'Write on create', depth: 0, task: task(T_OPEN) },
        })).rejects.toMatchObject({ deterministic: true, message: expect.stringContaining(ONLY_IAN) });
        expect(runRows()).toEqual([]);
    });

    it('a workflow works for the person who started it, so one someone else started starts nothing', async () => {
        await expect(workflowAgentRun.runAgent({ companyId: CID, workflowRunId: 'w1', stepId: 's1', agentId: WRITER, taskId: T_OPEN, startedBy: ADMIN })).rejects.toThrow(ONLY_IAN);
        await expect(workflowAgentRun.runAgent({ companyId: CID, workflowRunId: 'w2', stepId: 's1', agentId: WRITER, taskId: T_OPEN, startedBy: null })).rejects.toThrow(ONLY_IAN);
        expect(runRows()).toEqual([]);
    });

    it('an AI plan gives it tasks for its owner alone', async () => {
        rows(SCHEMA_TYPE.AGENTS).find((row) => String(row._id) === SERVER_AGENT).paused = true;
        expect(splitOf(await attachSplit(plan(), { companyId: CID, uid: INSIDER }))).toMatchObject({ label: 'agent', agentId: WRITER });
        expect(splitOf(await attachSplit(plan(), { companyId: CID, uid: ADMIN }))).not.toHaveProperty('agentId', WRITER);

        const own = await executeAgents.prepare({ plan: plan(), companyId: CID, uid: INSIDER });
        expect(own.agents.map((agent) => String(agent._id))).toContain(WRITER);
        const others = await executeAgents.prepare({ plan: plan(), companyId: CID, uid: ADMIN });
        expect(others.agents.map((agent) => String(agent._id))).toEqual([SERVER_AGENT]);
    });

    it('a plan that names it all the same is refused with the reason', async () => {
        const out = await executeAgents.queueRuns({
            companyId: CID, uid: ADMIN, projectId: P_OPEN, agents: [writer()],
            pairs: [{ planTask: { split: { label: 'agent', agentId: WRITER, skill: 'qa-review', reason: 'drafting' } }, doc: task(T_OPEN) }],
        });
        expect(out).toEqual({ runsQueued: 0, runsRefused: [{ taskId: T_OPEN, reason: ONLY_IAN }] });
        expect(runRows()).toEqual([]);
    });

    it('is offered for a task to its owner alone', async () => {
        const offered = async (uid) => (await call(agentsCtrl.runnableAgents, { uid, query: { taskId: T_OPEN } })).body.data.map((agent) => agent.name);
        expect(await offered(INSIDER)).toEqual(['Server helper', 'Writer']);
        expect(await offered(ADMIN)).toEqual(['Server helper']);
    });

    it('its owner stops its job, whoever started it', async () => {
        const { run } = await runs.start(CID, { agent: writer(), taskId: T_OPEN, projectId: P_OPEN, trigger: 'manual', startedBy: OWNER });
        expect((await call(agentsCtrl.stopRun, { uid: OUTSIDER, params: { id: String(run._id) } })).code).toBe(403);
        const r = await call(agentsCtrl.stopRun, { uid: INSIDER, params: { id: String(run._id) } });
        expect(r.body).toMatchObject({ status: true, data: { status: 'stopped' } });
    });
});

describe('choosing where an agent runs', () => {
    it('the agent\'s owner sets "Runs on my computer"', async () => {
        const r = await call(agentsCtrl.updateAgent, { uid: OWNER, params: { id: SERVER_AGENT }, body: { runsOn: 'computer' } });
        expect(r.body.status).toBe(true);
        expect(agentRow(SERVER_AGENT).runsOn).toBe('computer');
    });

    it('an admin cannot move another person\'s agent onto that person\'s PC', async () => {
        const r = await call(agentsCtrl.updateAgent, { uid: ADMIN, params: { id: SERVER_AGENT }, body: { runsOn: 'computer' } });
        expect(r.code).toBe(403);
        expect(agentRow(SERVER_AGENT).runsOn).toBeUndefined();
    });

    describe('through a saved version', () => {
        const ON_PC = { runsOn: 'computer' };
        const save = (uid, body) => call(agentsCtrl.createRevision, { uid, params: { id: SERVER_AGENT }, body });
        const answer = (handler, uid, n) => call(handler, { uid, params: { id: SERVER_AGENT, n: String(n) } });
        const moved = () => agentRow(SERVER_AGENT).runsOn === 'computer';
        const NOT_YOURS = { code: 403, body: { statusText: expect.stringMatching(/only the agent's owner can choose where it runs/i) } };

        it('an admin cannot save one that moves another person\'s agent', async () => {
            expect(await save(ADMIN, ON_PC)).toMatchObject(NOT_YOURS);
            expect(await save(ADMIN, { description: 'Shorter.' })).toMatchObject({ code: 200 });
        });

        it('an admin cannot put one live or go back to one that moves it, and its owner can', async () => {
            agentRow(SERVER_AGENT).runsOn = 'server';
            const draft = (await save(OWNER, ON_PC)).body.data;
            expect(await answer(agentsCtrl.promoteRevision, ADMIN, draft.n)).toMatchObject(NOT_YOURS);
            expect(moved()).toBe(false);
            expect(await answer(agentsCtrl.promoteRevision, OWNER, draft.n)).toMatchObject({ code: 200 });
            expect(moved()).toBe(true);
            expect(await answer(agentsCtrl.rollbackRevision, ADMIN, 1)).toMatchObject(NOT_YOURS);
            expect(moved()).toBe(true);
        });

        it('an admin approves the move the agent\'s owner asked for, and cannot go back to it after the owner moved it again', async () => {
            agentRow(SERVER_AGENT).ownerId = INSIDER;
            rows(SCHEMA_TYPE.RULES).find((rule) => rule.key === AI_RIGHT.AGENTS).roles = [{ key: 3, permission: true }];
            const asks = async (body) => (await call(agentsCtrl.updateAgent, { uid: INSIDER, params: { id: SERVER_AGENT }, body })).body.pendingRevision;
            const there = await asks(ON_PC);
            expect(await answer(agentsCtrl.promoteRevision, ADMIN, there)).toMatchObject({ code: 200 });
            expect(moved()).toBe(true);
            expect(await answer(agentsCtrl.promoteRevision, ADMIN, await asks({ runsOn: 'server' }))).toMatchObject({ code: 200 });
            expect(await answer(agentsCtrl.rollbackRevision, ADMIN, there)).toMatchObject(NOT_YOURS);
            expect(moved()).toBe(false);
        });
    });

    it('refuses a value that is not a place', async () => {
        const r = await call(agentsCtrl.updateAgent, { uid: OWNER, params: { id: SERVER_AGENT }, body: { runsOn: 'laptop' } });
        expect(r.code).toBe(400);
    });

    it('a new agent may be made to run on its maker\'s computer', async () => {
        const r = await call(agentsCtrl.createAgent, { uid: OWNER, body: { name: 'Planner', runsOn: 'computer' } });
        expect(r.body.data).toMatchObject({ ownerId: OWNER, runsOn: 'computer' });
    });

    const choicesOf = (agent) => Object.fromEntries(actionChoices.CHANGEABLE.map((kind) => [kind, actionChoices.choiceOfKind(agent, kind).choice]));
    const CAREFUL = { read: 'self', files: 'self', read_apps: 'self', comment: 'ask', draft: 'ask', tasks: 'ask' };
    const BY_ITSELF = { read: 'self', files: 'self', read_apps: 'self', comment: 'self', draft: 'self', tasks: 'self' };

    it('a new agent on its maker\'s computer asks before every change and reads by itself', async () => {
        const r = await call(agentsCtrl.createAgent, { uid: OWNER, body: { name: 'Planner', runsOn: 'computer' } });
        expect(choicesOf(r.body.data)).toEqual(CAREFUL);
    });

    it('a new agent on the server stores no choices, so its autonomy level decides as before', async () => {
        const r = await call(agentsCtrl.createAgent, { uid: OWNER, body: { name: 'Planner', autonomy: 2, projectIds: [P_OPEN] } });
        expect(r.body.data.actionChoices).toBeUndefined();
        expect(choicesOf(r.body.data)).toEqual(BY_ITSELF);
        const rating = { write: true, reversible: true, scope: 'task', money: false };
        expect(policy.decide({ agent: r.body.data, action: 'task.comment', params: { projectId: P_OPEN, taskId: T_OPEN, body: 'x' }, rating }).decision).toBe('act');
    });

    it('an agent moved onto a PC asks before every change until its owner chooses, and back on the server its level decides again', async () => {
        await call(agentsCtrl.updateAgent, { uid: OWNER, params: { id: SERVER_AGENT }, body: { runsOn: 'computer' } });
        expect(choicesOf(agentRow(SERVER_AGENT))).toEqual(CAREFUL);
        const back = await call(agentsCtrl.updateAgent, { uid: OWNER, params: { id: SERVER_AGENT }, body: { runsOn: 'server' } });
        expect(back.body.status).toBe(true);
        expect(choicesOf(agentRow(SERVER_AGENT))).toEqual(BY_ITSELF);
    });
});

describe('the PC hears that an agent changed', () => {
    const socketEmitter = require('../event/socketEventEmitter');
    const changed = () => socketEmitter.emit.mock.calls.map(([, change]) => change.data).filter((data) => data.kind === 'agents.changed');

    it('when an agent is made to run on a computer, moved there or away, paused and deleted', async () => {
        await call(agentsCtrl.createAgent, { uid: OWNER, body: { name: 'Planner', runsOn: 'computer' } });
        await call(agentsCtrl.updateAgent, { uid: OWNER, params: { id: SERVER_AGENT }, body: { runsOn: 'computer' } });
        await call(agentsCtrl.setPaused(true), { uid: OWNER, params: { id: WRITER } });
        await call(agentsCtrl.deleteAgent, { uid: OWNER, params: { id: SERVER_AGENT } });
        expect(changed().map((data) => data.agentId)).toEqual([expect.any(String), SERVER_AGENT, WRITER, SERVER_AGENT]);
        expect(changed()[1].audiences).toEqual([expect.objectContaining({ ownerId: OWNER }), expect.objectContaining({ ownerId: OWNER })]);
    });

    it('not for an agent that stays on the server', async () => {
        await call(agentsCtrl.createAgent, { uid: OWNER, body: { name: 'Planner' } });
        await call(agentsCtrl.updateAgent, { uid: OWNER, params: { id: SERVER_AGENT }, body: { name: 'Renamed' } });
        expect(changed()).toEqual([]);
    });
});
