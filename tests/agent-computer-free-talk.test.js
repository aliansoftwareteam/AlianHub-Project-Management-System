const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {} } }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: async () => 3, isPrivileged: (role) => role === 1 || role === 2,
    evaluatePermission: async () => 2, isWritable: (v) => v === true || v === 2, isReadable: (v) => Boolean(v),
}));
jest.mock('../Modules/AICore/aiSwitch', () => ({ AI_OFF: 'ai_off', allowed: jest.fn(async () => true), assertAllowed: jest.fn(async () => {}), isAiOff: () => false }));
jest.mock('../Modules/Agents/actions', () => ({
    perform: jest.fn(async () => ({ result: { commentId: '6f00000000000000000c0001' } })),
    rating: () => ({ write: true, reversible: true, scope: 'task', money: false }),
}));
jest.mock('../Modules/Audit/recorder', () => ({ recordAudit: jest.fn() }));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => true) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { recordAudit } = require('../Modules/Audit/recorder');
const { handleNotificationtFun } = require('../Modules/notification/prepare-notification-data/controllerV2');
const actions = require('../Modules/Agents/actions');
const runs = require('../Modules/Agents/runs');
const computers = require('../Modules/Agents/computers');
const computerAgents = require('../Modules/Agents/computerAgents');
const computerRuns = require('../Modules/Agents/computerRuns');
const ctrl = require('../Modules/Agents/computersController');
const work = require('../Modules/Agents/computerWorkController');
const outsideWords = require('../Modules/Agents/outsideWords');
const expressRequest = require('./fixtures/expressRequest');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const MIA = '6f0000000000000000000004';
const LEAD = '6f0000000000000000000a01';
const HELPER = '6f0000000000000000000a02';
const MIAS = '6f0000000000000000000a03';
const TEAM = '6f0000000000000000000d01';
const SESSION = '6f0000000000000000005e01';

const res = () => {
    const r = { code: 200, body: null, headers: {} };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    r.json = r.send;
    r.set = (k, v) => { r.headers[k] = v; return r; };
    return r;
};
const req = (uid, over = {}) => expressRequest({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, uid, sessionId: SESSION, ...over });
const call = async (handler, request) => { const r = res(); await handler(request, r); return r; };
const rows = (type) => mockDb.store[type] || [];
const agentRow = (id) => rows(SCHEMA_TYPE.AGENTS).find((a) => String(a._id) === id);
const runRow = (id) => rows(SCHEMA_TYPE.AGENT_RUNS).find((r) => String(r._id) === String(id));

let pcA;
let pcB;

const seedAgent = (_id, name, over = {}) => mockDb.seed(SCHEMA_TYPE.AGENTS, {
    _id, name, description: `${name} does its part.`, ownerId: ANNA, runsOn: 'computer', allowedActions: [], projectIds: [], autonomy: 2, paused: false, deletedStatusKey: 0, ...over,
});

const talk = (agentId, body, uid = ANNA) => call(ctrl.startTalk, req(uid, { params: { agentId }, body: { computerId: pcA, text: 'What can you do for me?', ...body } }));
const passes = (runId) => call(ctrl.runPasses, req(ANNA, { params: { id: String(runId) }, body: { computerId: pcA } }));
const state = (runId, body) => call(ctrl.runState, req(ANNA, { params: { id: String(runId) }, body: { computerId: pcA, ...body } }));

/* A team job of the lead with the helper in it, waiting for this PC. */
const teamJob = async () => {
    const run = (await runs.start(CID, { agent: agentRow(LEAD), trigger: 'manual', startedBy: ANNA, note: 'Write the post' })).run;
    Object.assign(runRow(run._id), { teamId: TEAM, helperIds: [HELPER] });
    return run;
};
const take = (run) => call(ctrl.takeRun, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA } }));

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(async () => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    seedAgent(LEAD, 'Lead');
    seedAgent(HELPER, 'Checker', { allowedActions: ['task.get'] });
    seedAgent(MIAS, 'Mia\'s helper', { ownerId: MIA });
    pcA = (await computers.register(CID, { ownerId: ANNA, installId: 'install-aaaaaaaaaaaaaaaa', name: 'DESK-A', sessionId: SESSION })).computer._id;
    pcB = (await computers.register(CID, { ownerId: ANNA, installId: 'install-bbbbbbbbbbbbbbbb', name: 'LAPTOP-B' })).computer._id;
});

describe('POST /api/v2/agents/:agentId/talks — a free helper talks as itself', () => {
    it('starts a talk already taken by this PC, with the agent\'s own words for its instructions', async () => {
        const out = await talk(HELPER);
        expect(out.code).toBe(200);
        expect(out.body.data.run).toMatchObject({ agentId: HELPER, agentName: 'Checker', status: 'running', trigger: 'talk', computerId: String(pcA), teamId: null, helperIds: [], taskId: null });
        expect(out.body.data.agent).toEqual({ _id: HELPER, name: 'Checker', description: 'Checker does its part.', model: null });
        expect(runRow(out.body.data.run._id)).toMatchObject({ runsOn: 'computer', startedBy: ANNA, takenAt: expect.any(Date) });
        expect(recordAudit).toHaveBeenCalledWith(CID, expect.objectContaining({ actorId: ANNA, action: 'agent.talk_started', entityType: 'agent_run', entityId: out.body.data.run._id }));
    });

    it('gives the PC that agent\'s pass alone, with its own rights', async () => {
        const { run } = (await talk(HELPER)).body.data;
        const out = await passes(run._id);
        expect(out.code).toBe(200);
        expect(out.body.data.passes).toEqual([expect.objectContaining({ agentId: HELPER, role: 'lead' })]);
        expect(rows(SCHEMA_TYPE.API_TOKENS).filter((t) => t.runId === run._id)).toEqual([expect.objectContaining({ agentId: HELPER, allowedActions: ['task.get'], active: true })]);
    });

    const turnFrom = (runId, body) => call(work.postTalk, req(ANNA, { params: { id: runId }, body: { agentId: HELPER, computerId: pcA, ...body } }));
    const WORDS = [{ from: 'person', agentId: HELPER, text: 'What can you do for me?' }, { from: 'agent', agentId: HELPER, agentName: 'Checker', text: 'I check texts.' }];

    it('ends with its answer, posts nothing on a task, and takes the pass back', async () => {
        const { run } = (await talk(HELPER)).body.data;
        await passes(run._id);
        const done = await state(run._id, { state: 'done', result: 'I check texts.' });
        expect(done.code).toBe(200);
        expect(done.body.data.comment).toMatchObject({ posted: false });
        expect(actions.perform).not.toHaveBeenCalled();
        expect(runRow(run._id)).toMatchObject({ status: 'done' });
        expect(rows(SCHEMA_TYPE.API_TOKENS).filter((t) => t.runId === run._id && t.active)).toEqual([]);
    });

    it('keeps the words of both as its turns and nowhere else on the run', async () => {
        const { run } = (await talk(HELPER)).body.data;
        await state(run._id, { state: 'done', result: 'I check texts.' });
        const { talk: turns, ...rest } = runRow(run._id);
        expect(turns).toEqual(WORDS.map((turn) => expect.objectContaining(turn)));
        WORDS.forEach(({ text }) => expect(JSON.stringify(rest)).not.toContain(text));
    });

    it('keeps a turn once when the PC posts it too, whichever comes first', async () => {
        const { run } = (await talk(HELPER)).body.data;
        expect((await turnFrom(run._id, { from: 'person', text: 'What can you do for me?' })).code).toBe(200);
        await state(run._id, { state: 'done', result: 'I check texts.' });
        expect((await turnFrom(run._id, { from: 'agent', text: 'I check texts.' })).code).toBe(200);
        expect(runRow(run._id).talk.map((turn) => turn.text)).toEqual(WORDS.map((turn) => turn.text));
    });

    it('still asks first after a message before it read words from outside, as long as the conversation goes on', async () => {
        const say = async () => runRow((await talk(HELPER)).body.data.run._id);
        const answered = (run) => state(run._id, { state: 'done', result: 'You have one new mail.' });
        const first = await say();
        expect(outsideWords.whyHeld(first)).toBe('');
        first.connectorReads = [{ slot: 's1', connector: 'mail', connectionId: 'box-1', state: 'applied' }];
        await answered(first);

        const second = await say();
        expect(second.taintSources).toEqual([expect.objectContaining({ kind: 'connector', ref: 'mail:box-1' })]);
        expect(outsideWords.whyHeld(second)).toBe(outsideWords.READ_AN_APP);
        await answered(second);
        const third = await say();
        expect(outsideWords.whyHeld(third)).toBe(outsideWords.READ_AN_APP);
        await answered(third);

        [first, second, third].forEach((run) => { run.finishedAt = new Date(Date.now() - 60 * 60 * 1000); });
        expect(await say()).not.toHaveProperty('tainted');
    });

    it('is not a job the PC picks up from its waiting list', async () => {
        await talk(HELPER);
        const out = await call(ctrl.waitingRuns, req(ANNA, { query: { computerId: pcA } }));
        expect(out.body.data.runs).toEqual([]);
    });

    it('refuses an agent switched off on this PC, another person\'s agent, a removed PC and empty words', async () => {
        const computer = rows(SCHEMA_TYPE.AGENT_COMPUTERS).find((c) => String(c._id) === String(pcA));
        await computerAgents.setSwitch(CID, { ownerId: ANNA, computer, agentId: HELPER, on: false });
        expect(await talk(HELPER)).toMatchObject({ code: 403, body: { code: 'agent_off' } });
        expect((await talk(MIAS)).code).toBe(404);
        expect((await talk(MIAS, {}, MIA)).code).toBe(404);
        expect((await talk(LEAD, { text: '   ' })).body.code).toBe('text');
        await computers.remove(CID, { id: String(pcB), caller: { uid: ANNA, privileged: false } });
        expect((await talk(LEAD, { computerId: pcB })).code).toBe(410);
        expect(rows(SCHEMA_TYPE.AGENT_RUNS)).toEqual([]);
    });

    it('refuses while the agent works in a running job, or talks on another PC', async () => {
        await take(await teamJob());
        expect(await talk(HELPER)).toMatchObject({ code: 409, body: { code: 'agent_busy' } });
        expect(await talk(LEAD)).toMatchObject({ code: 409, body: { code: 'agent_busy' } });
        seedAgent('6f0000000000000000000a04', 'Scout');
        const { run } = (await talk('6f0000000000000000000a04')).body.data;
        expect(await talk('6f0000000000000000000a04', { computerId: pcB })).toMatchObject({ code: 409, body: { code: 'agent_busy' } });
        expect(runRow(run._id).status).toBe('running');
    });

    const LEFT_OPEN = { status: 'failed', outcome: 'The talk ended without an answer.', finishedAt: expect.any(Date), expiresAt: expect.any(Date) };
    const livePasses = (runId) => rows(SCHEMA_TYPE.API_TOKENS).filter((t) => t.runId === runId && t.active);

    it('ends the talk this PC left open with the agent, and its pass, before the next one begins', async () => {
        const { run: left } = (await talk(HELPER)).body.data;
        const { run: other } = (await talk(LEAD)).body.data;
        await passes(left._id);
        expect(livePasses(left._id)).toHaveLength(1);
        const next = await talk(HELPER, { text: 'Are you still there?' });
        expect(next.code).toBe(200);
        expect(runRow(left._id)).toMatchObject(LEFT_OPEN);
        expect(livePasses(left._id)).toEqual([]);
        expect([next.body.data.run._id, other._id].map((id) => runRow(id).status)).toEqual(['running', 'running']);
    });

    it('ends when its PC has not been heard from for a day, and the person is told nothing', async () => {
        const { run } = (await talk(HELPER)).body.data;
        await passes(run._id);
        const inHours = (hours) => new Date(Date.now() + hours * 60 * 60 * 1000);
        await computerRuns.markSilent(CID, inHours(23));
        expect(runRow(run._id).status).toBe('running');
        await computerRuns.markSilent(CID, inHours(25));
        expect(runRow(run._id)).toMatchObject({ ...LEFT_OPEN, waitReason: null });
        expect(livePasses(run._id)).toEqual([]);
        expect(handleNotificationtFun).not.toHaveBeenCalled();
        expect((await take(await teamJob())).code).toBe(200);
    });

    it('counts in the busy rule: a team job with the talking helper waits until the talk ends', async () => {
        const { run } = (await talk(HELPER)).body.data;
        const job = await teamJob();
        expect(await take(job)).toMatchObject({ code: 409, body: { code: 'agent_busy' } });
        await state(run._id, { state: 'failed', reason: 'The person closed the talk.' });
        expect((await take(job)).code).toBe(200);
    });

    it('refuses a paused agent as any start would', async () => {
        agentRow(HELPER).paused = true;
        expect((await talk(HELPER)).code).toBe(409);
    });

    it('is the computer agent of its owner only: a server agent is not found', async () => {
        agentRow(HELPER).runsOn = 'server';
        expect((await talk(HELPER)).code).toBe(404);
        expect(computerRuns.TALK).toBe('talk');
    });
});
