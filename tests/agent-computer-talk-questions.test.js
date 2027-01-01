const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {} } }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
const mockRole = { of: {} };
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: async (companyId, uid) => (mockRole.of[uid] === undefined ? 3 : mockRole.of[uid]), isPrivileged: (role) => role === 1 || role === 2,
    evaluatePermission: async () => 2, isWritable: (v) => v === true || v === 2, isReadable: (v) => Boolean(v),
}));
jest.mock('../Modules/Agents/permissions', () => ({ holderMay: jest.fn(async () => ({ allowed: true, reason: '' })) }));
const mockPosted = [];
jest.mock('../Modules/Agents/actions', () => ({
    perform: jest.fn(async (args) => {
        mockPosted.push(args);
        return { result: { commentId: `6f00000000000000000c0${mockPosted.length}` } };
    }),
    rating: () => ({ write: true, reversible: true, scope: 'task', money: false }),
    refusal: jest.fn(async (companyId, actor, { reason }) => Object.assign(new Error(reason), { refused: true })),
}));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => true) }));
const mockRoom = { entries: [] };
jest.mock('../socket/roomAccess', () => ({ toCompanyRoom: (companyId, send, only = () => true) => Promise.all(mockRoom.entries.filter((e) => only(e.socket.identity)).map(send)) }));
jest.mock('../Config/notificationKey', () => ({ Notification_key: { TASK_NOTIFICATION: 'task_notification' } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const runs = require('../Modules/Agents/runs');
const computers = require('../Modules/Agents/computers');
const computerRuns = require('../Modules/Agents/computerRuns');
const ctrl = require('../Modules/Agents/computersController');
const work = require('../Modules/Agents/computerWorkController');
const proposals = require('../Modules/Agents/proposals');
const policy = require('../Modules/Agents/policy');
const guestReach = require('../Modules/Agents/guestReach');
const actionChoices = require('../Modules/Agents/actionChoices');
const agentConnectors = require('../Modules/Agents/agentConnectors');
const connectorTools = require('../Modules/Connectors/tools');
const { heldByChoice, heldForGuests } = require('../Modules/Mcp/choiceGate');
const propose = require('../Modules/Mcp/propose');
const { relay } = require('../socket/controller/agentSocket');
const expressRequest = require('./fixtures/expressRequest');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const MIA = '6f0000000000000000000004';
const BOSS = '6f0000000000000000000005';
const GUEST = '6f0000000000000000000006';
const WRITER = '6f0000000000000000000a01';
const HELPER = '6f0000000000000000000a02';
const TASK_ID = '6f0000000000000000000701';
const PROJECT = '6f0000000000000000000b01';
const SESSION = '6f0000000000000000005e01';
const WEEK = 7 * 24 * 60 * 60 * 1000;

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
const agentRow = (id) => mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === id);
const proposalRows = () => mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS] || [];
const notes = (kind) => socketEmitter.emit.mock.calls.map(([, change]) => change).filter((c) => c && c.data && c.data.kind === kind).map((c) => c.data);

let pcA;
let pcB;

const seedAgent = (_id, name, over = {}) => mockDb.seed(SCHEMA_TYPE.AGENTS, {
    _id, name, ownerId: ANNA, runsOn: 'computer', allowedActions: [], projectIds: [PROJECT], autonomy: 2, paused: false, deletedStatusKey: 0, ...over,
});
const seedGuest = () => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: GUEST, roleType: 0, status: 2, isDelete: false });

const takenRun = async (over = {}) => {
    const run = (await runs.start(CID, { agent: agentRow(WRITER), taskId: TASK_ID, projectId: PROJECT, trigger: 'assign', startedBy: ANNA, ...over })).run;
    await call(ctrl.takeRun, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA } }));
    return run;
};
const finish = (run, result = 'All written.') => call(ctrl.runState, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA, state: 'done', result } }));
const askedRun = async () => {
    agentRow(WRITER).actionChoices = { comment: 'ask' };
    const run = await takenRun();
    const done = await finish(run);
    return { run, proposalId: done.body.data.comment.proposalId };
};

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(async () => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    jest.restoreAllMocks();
    mockPosted.length = 0;
    mockRole.of = { [BOSS]: 1, [GUEST]: 0 };
    seedAgent(WRITER, 'Writer');
    seedAgent(HELPER, 'Checker');
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: TASK_ID, TaskName: 'Write the intro', TaskKey: 'AH-7', ProjectID: PROJECT });
    mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: PROJECT, ProjectName: 'Website', isPrivateSpace: false, deletedStatusKey: 0 });
    pcA = (await computers.register(CID, { ownerId: ANNA, installId: 'install-aaaaaaaaaaaaaaaa', name: 'DESK-A', sessionId: SESSION })).computer._id;
    pcB = (await computers.register(CID, { ownerId: ANNA, installId: 'install-bbbbbbbbbbbbbbbb', name: 'LAPTOP-B' })).computer._id;
    socketEmitter.emit.mockClear();
});

describe('talk kept on the run, for its owner alone', () => {
    const talk = (run, body, uid = ANNA) => call(work.postTalk, req(uid, { params: { id: String(run._id) }, body }));
    const read = (run, uid = ANNA) => call(work.getTalk, req(uid, { params: { id: String(run._id) } }));

    it('keeps the person\'s turns and the agents\' answers in order, and tells only the owner\'s sockets', async () => {
        const run = await takenRun();
        expect((await talk(run, { from: 'person', text: 'Make it shorter.', computerId: pcA })).code).toBe(200);
        const answer = await talk(run, { from: 'agent', agentId: WRITER, text: 'Done, two lines now.' });
        expect(answer.body.data.turn).toMatchObject({ from: 'agent', agentId: WRITER, agentName: 'Writer', text: 'Done, two lines now.' });
        const r = await read(run);
        expect(r.body.data).toEqual({ runId: String(run._id), turns: [
            expect.objectContaining({ from: 'person', agentId: null, text: 'Make it shorter.' }),
            expect.objectContaining({ from: 'agent', agentId: WRITER, text: 'Done, two lines now.' }),
        ] });
        expect(notes('run.talk')).toEqual([expect.objectContaining({ userId: ANNA, runId: String(run._id) }), expect.objectContaining({ userId: ANNA, agentId: WRITER })]);
    });

    it('is not found for another member and for a workspace owner, to read or to write', async () => {
        const run = await takenRun();
        await talk(run, { from: 'person', text: 'Private words.' });
        expect((await read(run, MIA)).code).toBe(404);
        expect((await read(run, BOSS)).code).toBe(404);
        expect((await talk(run, { from: 'person', text: 'Hi' }, BOSS)).code).toBe(404);
    });

    it('refuses a bad sender, an agent outside the job, empty or too long words, and another PC', async () => {
        const run = await takenRun();
        expect((await talk(run, { from: 'robot', text: 'x' })).body.code).toBe('from');
        expect((await talk(run, { from: 'agent', text: 'x' })).body.code).toBe('agent');
        expect((await talk(run, { from: 'agent', agentId: HELPER, text: 'x' })).body.code).toBe('agent');
        expect((await talk(run, { from: 'person', text: '   ' })).body.code).toBe('text');
        expect((await talk(run, { from: 'person', text: 'a'.repeat(4001) })).body.code).toBe('text');
        expect((await talk(run, { from: 'person', text: 'x', computerId: pcB })).code).toBe(409);
    });

    it('keeps the last 200 turns', async () => {
        const run = await takenRun();
        mockDb.store[SCHEMA_TYPE.AGENT_RUNS][0].talk = Array.from({ length: 200 }, (_, i) => ({ from: 'person', text: `turn ${i}`, at: new Date() }));
        await talk(run, { from: 'person', text: 'the newest' });
        const { turns } = (await read(run)).body.data;
        expect(turns).toHaveLength(200);
        expect(turns[0].text).toBe('turn 1');
        expect(turns[199].text).toBe('the newest');
    });
});

describe('questions of the person\'s jobs', () => {
    const questions = (computerId = pcA, uid = ANNA) => call(work.listQuestions, req(uid, { query: { computerId } }));
    const changeIt = (proposalId, words, uid = ANNA) => call(work.changeProposal, req(uid, { params: { id: String(proposalId) }, body: { words } }));

    it('lists the open questions of this PC oldest first, with the full text, who asks, where, and whether it can be undone', async () => {
        const { run, proposalId } = await askedRun();
        const long = `${'A long answer. '.repeat(400)}The end.`;
        agentRow(WRITER).actionChoices = { comment: 'ask' };
        const second = await takenRun();
        await finish(second, long);
        const r = await questions();
        expect(r.code).toBe(200);
        expect(r.body.data.questions).toHaveLength(2);
        expect(r.body.data.questions[0]).toMatchObject({
            proposalId, runId: String(run._id), agentId: WRITER, agentName: 'Writer', undoable: true, yesKind: 'comment',
            where: { kind: 'task', name: 'Write the intro', taskId: TASK_ID, key: 'AH-7' },
            text: 'Writer wants to post its answer on the task\n\nAll written.',
        });
        expect(r.body.data.questions[1].text.endsWith('The end.')).toBe(true);
        expect((await questions(pcB)).body.data.questions).toEqual([]);
        expect((await questions(pcA, MIA)).code).toBe(404);
    });

    it.each(['pending', 'approved', 'edited', 'declined', 'superseded'])('asks about a job\'s answer once, also when the computer reports it again and the question is %s', async (status) => {
        const { run, proposalId } = await askedRun();
        proposalRows()[0].status = status;
        const again = await finish(run);
        expect(again.code).toBe(200);
        expect(again.body.data).toMatchObject({ repeated: true, comment: { posted: false, proposed: true, proposalId } });
        expect(proposalRows()).toHaveLength(1);
        expect(mockPosted).toEqual([]);
    });

    it('asks about a job\'s answer when the server stopped before it could, whatever the job itself asked', async () => {
        agentRow(WRITER).actionChoices = { comment: 'ask' };
        const run = await takenRun();
        await proposals.create(CID, {
            agent: agentRow(WRITER), runId: String(run._id), computerId: pcA, taskId: TASK_ID, projectId: PROJECT,
            what: 'Writer wants to comment on a task', changes: [{ action: 'task.comment', params: { taskId: TASK_ID, body: 'Hello' } }],
        });
        const [earlier] = proposalRows();
        earlier.createdAt = new Date(Date.now() - 20 * 60 * 1000);
        const at = new Date(Date.now() - 10 * 60 * 1000);
        Object.assign(mockDb.store[SCHEMA_TYPE.AGENT_RUNS][0], { status: 'done', result: 'All written.', finishedAt: at, postingAt: at });
        const again = await finish(run);
        expect(again.body.data.comment).toMatchObject({ posted: false, proposed: true });
        expect(proposalRows().map((row) => row.changes[0].params.body)).toEqual(['Hello', 'All written.']);
    });

    it('marks a change sent to a connected app as not undoable', () => {
        const [write] = connectorTools.writes();
        expect(proposals.undoableOf([{ action: write.key, params: {}, rating: { write: true, reversible: true, scope: 'task', money: false } }])).toBe(false);
        expect(proposals.undoableOf([{ action: 'task.comment', params: {}, rating: { write: true, reversible: true, scope: 'task', money: false } }])).toBe(true);
        expect(proposals.undoableOf([{ action: 'task.update', params: {}, rating: { write: true, reversible: false, scope: 'task', money: false } }])).toBe(false);
    });

    it('"Change it" closes the old version for good and sends the words to the PC while the job runs', async () => {
        const run = await takenRun();
        const asked = await proposals.create(CID, {
            agent: agentRow(WRITER), runId: String(run._id), computerId: pcA, taskId: TASK_ID, projectId: PROJECT,
            what: 'Writer wants to comment on a task', changes: [{ action: 'task.comment', params: { taskId: TASK_ID, body: 'Hello' } }],
        });
        const proposalId = String(asked._id);
        socketEmitter.emit.mockClear();
        const r = await changeIt(proposalId, 'Say it in one line.');
        expect(r.code).toBe(200);
        expect(r.body.data).toEqual({ proposalId, status: 'superseded', queued: false, runId: String(run._id), agentId: WRITER });
        expect(notes('proposal.change')).toEqual([expect.objectContaining({ userId: ANNA, proposalId, runId: String(run._id), agentId: WRITER, words: 'Say it in one line.' })]);
        expect(notes('proposal.changed')).toEqual([expect.objectContaining({ userId: ANNA, proposalId, status: 'superseded' })]);
        expect(await proposals.approve(CID, proposalId, { decider: { kind: 'human', userId: ANNA }, isPrivileged: false })).toMatchObject({ status: 409 });
        expect((await changeIt(proposalId, 'Again.')).code).toBe(409);
        expect((await questions()).body.data.questions).toEqual([]);
        expect((await proposals.list(CID)).counts).toMatchObject({ waiting: 0, superseded: 1, declined: 0, failed: 0 });
        expect((await proposals.list(CID, { status: 'declined,superseded' })).proposals).toEqual([expect.objectContaining({ status: 'superseded', changeWords: expect.any(String) })]);
    });

    it('"Change it" is refused for someone else\'s question, empty words, and a question not from a PC job', async () => {
        const { proposalId } = await askedRun();
        expect((await changeIt(proposalId, 'Mine now', MIA)).code).toBe(404);
        expect((await changeIt(proposalId, 'Mine now', BOSS)).code).toBe(404);
        expect((await changeIt(proposalId, '  ')).body.code).toBe('words');
        const plain = await proposals.create(CID, { agent: agentRow(WRITER), taskId: TASK_ID, projectId: PROJECT, what: 'x', changes: [{ action: 'task.comment', params: { taskId: TASK_ID, body: 'x' } }] });
        expect((await changeIt(plain._id, 'Change')).body.code).toBe('not_computer_run');
    });

    it('tells the run owner when a question is created and when it is declined in the Inbox', async () => {
        const { proposalId } = await askedRun();
        expect(notes('proposal.changed')).toEqual([expect.objectContaining({ userId: ANNA, proposalId, status: 'pending' })]);
        socketEmitter.emit.mockClear();
        await proposals.decline(CID, proposalId, { decider: { kind: 'human', userId: ANNA }, ip: '' });
        expect(notes('proposal.changed')).toEqual([expect.objectContaining({ userId: ANNA, proposalId, status: 'declined' })]);
    });

    it('sends the note to the owner\'s sockets only, with its ids and status', async () => {
        const socketsOf = (uids) => uids.map((uid) => ({ socket: { identity: { uid }, emit: jest.fn() }, namespace: { to: () => ({ emit: jest.fn() }) }, roomName: 'r' }));
        mockRoom.entries = socketsOf([ANNA, MIA]);
        await relay({ companyId: CID, data: { kind: 'proposal.changed', userId: ANNA, proposalId: 'p1', status: 'approved', runId: 'r1' } });
        expect(mockRoom.entries[0].socket.emit).toHaveBeenCalledWith('agentsChanged', { kind: 'proposal.changed', companyId: CID, proposalId: 'p1', status: 'approved', runId: 'r1' });
        expect(mockRoom.entries[1].socket.emit).not.toHaveBeenCalled();
    });

    it('never takes silence as a yes: a question is still open after a week of sweeps', async () => {
        const { proposalId } = await askedRun();
        const later = new Date(Date.now() + WEEK);
        await proposals.reapStuck(CID, { now: later });
        await computerRuns.markSilent(CID, later);
        expect(proposalRows().find((p) => String(p._id) === proposalId).status).toBe('pending');
        expect((await questions()).body.data.questions.map((q) => q.proposalId)).toEqual([proposalId]);
        expect(mockPosted).toEqual([]);
    });
});

describe('a comment where a guest can read always asks', () => {
    beforeEach(() => { agentRow(WRITER).actionChoices = { ...actionChoices.startingChoices(), comment: 'self' }; });

    const decide = (guestReadable, action = 'task.comment') => policy.decide({
        agent: { name: 'Writer', autonomy: 2, projectIds: [PROJECT], allowedActions: [], actionChoices: { comment: 'self', tasks: 'self' } },
        action, params: { taskId: TASK_ID, projectId: PROJECT, body: 'hi' }, rating: { write: true, reversible: true, scope: 'task', money: false }, guestReadable,
    });

    it('policy.decide proposes the comment even when comments are "By itself"; other changes and private tasks are left alone', () => {
        expect(decide(true)).toMatchObject({ decision: 'propose', reason: guestReach.REASON });
        expect(decide(false)).toMatchObject({ decision: 'act' });
        expect(decide(true, 'task.update').decision).toBe('act');
    });

    it('leaves an agent on AlianHub\'s server that nobody made choices for to the rules it had', () => {
        const onServer = (extra) => policy.decide({
            agent: { name: 'Writer', autonomy: 2, projectIds: [PROJECT], allowedActions: [], ...extra },
            action: 'task.comment', params: { taskId: TASK_ID, projectId: PROJECT, body: 'hi' }, rating: { write: true, reversible: true, scope: 'task', money: false }, guestReadable: true,
        });
        expect(onServer({}).decision).toBe('act');
        expect(onServer({ runsOn: 'server' }).decision).toBe('act');
        expect(onServer({ runsOn: 'server', actionChoices: { comment: 'self' } })).toMatchObject({ decision: 'propose', reason: guestReach.REASON });
    });

    it('knows when a guest can open the task\'s project', async () => {
        expect(await guestReach.guestCanReadTask(CID, TASK_ID)).toBe(false);
        seedGuest();
        expect(await guestReach.guestCanReadTask(CID, TASK_ID)).toBe(true);
        mockDb.store[SCHEMA_TYPE.PROJECTS][0].isPrivateSpace = true;
        expect(await guestReach.guestCanReadTask(CID, TASK_ID)).toBe(false);
    });

    it('takes a guest as able to read it once the workspace has more guests than it asks one by one', async () => {
        mockDb.store[SCHEMA_TYPE.PROJECTS][0].isPrivateSpace = true;
        const guest = (i) => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: `6f00000000000000000${String(10000 + i)}`, roleType: 0, status: 2, isDelete: false });
        for (let i = 0; i < 200; i += 1) guest(i);
        expect(await guestReach.guestCanReadTask(CID, TASK_ID)).toBe(false);
        guest(200);
        expect(await guestReach.guestCanReadTask(CID, TASK_ID)).toBe(true);
    });

    it('files the job\'s result as a question instead of posting it', async () => {
        seedGuest();
        const run = await takenRun();
        const r = await finish(run);
        expect(r.body.data.comment).toMatchObject({ posted: false, proposed: true, reason: guestReach.REASON });
        expect(mockPosted).toEqual([]);
        expect(proposalRows()[0]).toMatchObject({ runId: String(run._id), computerId: String(pcA), status: 'pending', undoable: true });
    });

    it('posts the result by itself where no guest can read', async () => {
        const r = await finish(await takenRun());
        expect(r.body.data.comment).toMatchObject({ posted: true });
    });

    it('holds a job\'s comment over MCP for a yes, only for a run pass', async () => {
        seedGuest();
        const pass = { companyId: CID, token: { runId: '6f0000000000000000000a51', agentId: WRITER } };
        expect(await heldForGuests(pass, 'task.comment', { taskId: TASK_ID })).toBe(guestReach.REASON);
        expect(await heldForGuests(pass, 'task.update', { taskId: TASK_ID })).toBe('');
        expect(await heldForGuests({ companyId: CID, token: { _id: 't' } }, 'task.comment', { taskId: TASK_ID })).toBe('');
    });
});

describe('a job that read words from outside the workspace', () => {
    const passes = (run) => call(ctrl.runPasses, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA } }));
    const taskRow = () => mockDb.store[SCHEMA_TYPE.TASKS].find((row) => String(row._id) === TASK_ID);
    const runRow = (run) => mockDb.store[SCHEMA_TYPE.AGENT_RUNS].find((row) => String(row._id) === String(run._id));

    it.each([
        ['its task came by email', () => { taskRow().origin = { kind: 'email', ref: 'message-1' }; }, /an email, a form or a guest's words/],
        ['it read a connected app', (run) => { runRow(run).connectorReads = [{ slot: 's1', state: 'applied' }]; }, /read a connected app/],
    ])('asks before its answer goes on the task when %s, though comments are "By itself"', async (_why, arrive, reason) => {
        agentRow(WRITER).actionChoices = { comment: 'self' };
        const run = await takenRun();
        arrive(run);
        expect((await passes(run)).code).toBe(200);
        expect((await finish(run)).body.data.comment).toMatchObject({ posted: false, proposed: true, reason: expect.stringMatching(reason) });
        expect(mockPosted).toEqual([]);
        expect(proposalRows()).toHaveLength(1);
    });

    it('and keeps its answer off the task when the person said "Never"', async () => {
        agentRow(WRITER).actionChoices = { comment: 'never' };
        taskRow().origin = { kind: 'email', ref: 'message-1' };
        const run = await takenRun();
        await passes(run);
        expect((await finish(run)).body.data.comment).toMatchObject({ posted: false, reason: expect.stringMatching(/Never/) });
        expect(proposalRows()).toEqual([]);
    });
});

describe('a job\'s proposal over MCP', () => {
    it('names its run and PC, and reads as a plain sentence', async () => {
        const run = await takenRun();
        const ctx = {
            companyId: CID, userId: ANNA, ip: '', allowedActions: [],
            token: { _id: '6f0000000000000000000101', runId: String(run._id), agentId: WRITER, computerId: String(pcA) },
            actor: { kind: 'agent', userId: ANNA, agentId: WRITER, agentName: 'Writer', runId: String(run._id) },
        };
        const out = await propose.propose(ctx, { name: 'task.comment', action: 'task.comment', description: 'Adds a comment to a task at once.' }, { taskId: TASK_ID, body: 'Looks good.' }, 'review');
        expect(out).toMatchObject({ pending: true });
        expect(proposalRows()[0]).toMatchObject({ runId: String(run._id), computerId: String(pcA), agentName: 'Writer', what: 'Writer wants to comment on a task: Write the intro' });
        const listed = (await call(work.listQuestions, req(ANNA, { query: { computerId: pcA } }))).body.data.questions;
        expect(listed[0]).toMatchObject({ text: 'Writer wants to comment on a task: Write the intro\n\nLooks good.', where: { kind: 'task', name: 'Write the intro' } });
    });
});

describe('the apps each agent may use', () => {
    const [read] = connectorTools.reads().filter((tool) => tool.provider === 'google');
    const googleTools = connectorTools.all().filter((tool) => tool.provider === 'google' && tool.key.startsWith('google.calendar')).map((tool) => ({ key: tool.key }));
    const offerGoogle = () => jest.spyOn(agentConnectors, 'offered').mockResolvedValue([{ provider: 'google', name: 'Google', status: 'ok', live: false, tools: googleTools, leftOut: [] }]);
    const switchApp = (agentId, appKey, on, uid = ANNA) => call(work.switchApp, req(uid, { params: { agentId, appKey }, body: { on }, ip: '' }));
    const passCtx = { companyId: CID, token: { runId: '6f0000000000000000000a51', agentId: WRITER }, actor: { kind: 'agent', agentId: WRITER } };

    it('lists the connected apps with each of the person\'s PC agents, and the web browser as later', async () => {
        offerGoogle();
        agentRow(WRITER).connectors = [{ provider: 'google', tools: [googleTools[0].key] }];
        const r = await call(work.listApps, req(ANNA));
        expect(r.body.data.agents.map((a) => a.agentId)).toEqual([WRITER, HELPER]);
        expect(r.body.data.apps).toEqual([
            { key: 'google', name: 'Google', status: 'ok', later: false, live: false, custom: false, tools: googleTools.map((tool) => expect.objectContaining({ key: tool.key })), agents: [
                { agentId: WRITER, name: 'Writer', on: true, partly: googleTools.length > 1, readsOnly: false }, { agentId: HELPER, name: 'Checker', on: false, partly: false, readsOnly: false },
            ] },
            expect.objectContaining({ key: 'web_browser', later: true, agents: [expect.objectContaining({ on: false }), expect.objectContaining({ on: false })] }),
        ]);
    });

    it('switches an app for one agent in AlianHub, and the agent\'s next call follows it', async () => {
        offerGoogle();
        mockRole.of[ANNA] = 1;
        await expect(heldByChoice(passCtx, read.key)).rejects.toThrow(/not allowed to use/);
        const on = await switchApp(WRITER, 'google', true);
        expect(on.code).toBe(200);
        expect(on.body.data).toMatchObject({ app: { key: 'google', agentId: WRITER, on: true }, waiting: false });
        expect(agentRow(WRITER).connectors).toEqual([{ provider: 'google', tools: googleTools.map((t) => t.key).sort() }]);
        await expect(heldByChoice(passCtx, read.key)).resolves.toBe('');
        const off = await switchApp(WRITER, 'google', false);
        expect(off.body.data.app.on).toBe(false);
        await expect(heldByChoice(passCtx, read.key)).rejects.toThrow(/not allowed to use/);
    });

    it('for a member, switching an app off holds at once and switching one on waits for an Owner or Admin, as any agent edit', async () => {
        offerGoogle();
        agentRow(WRITER).connectors = [{ provider: 'google', tools: [read.key] }];
        const off = await switchApp(WRITER, 'google', false);
        expect(off.body.data).toMatchObject({ app: { on: false }, waiting: false });
        expect(agentRow(WRITER).connectors).toEqual([]);
        const on = await switchApp(WRITER, 'google', true);
        expect(on.code).toBe(200);
        expect(on.body.data).toMatchObject({ app: { on: false }, waiting: true });
        expect(agentRow(WRITER).connectors).toEqual([]);
    });

    it('switches an MCP app on for an agent on the PC through the agent edit, all of it or only its reads', async () => {
        const notion = [{ key: 'notion.search', kind: 'read', live: true }, { key: 'notion.create_page', kind: 'write', live: true }];
        jest.spyOn(agentConnectors, 'offered').mockResolvedValue([{ provider: 'notion', name: 'Notion', status: 'ok', live: true, tools: notion, leftOut: [] }]);
        mockRole.of[ANNA] = 1;
        const reads = await call(work.switchApp, req(ANNA, { params: { agentId: WRITER, appKey: 'notion' }, body: { on: true, reads: true }, ip: '' }));
        expect(reads.code).toBe(200);
        expect(reads.body.data.app).toMatchObject({ key: 'notion', on: true, readsOnly: true, partly: false });
        expect(agentRow(WRITER).connectors).toEqual([{ provider: 'notion', tools: ['notion.search'] }]);
        const all = await call(work.switchApp, req(ANNA, { params: { agentId: WRITER, appKey: 'notion' }, body: { on: true }, ip: '' }));
        expect(all.body.data.app).toMatchObject({ on: true, readsOnly: false, partly: false });
        expect(agentRow(WRITER).connectors).toEqual([{ provider: 'notion', tools: ['notion.create_page', 'notion.search'] }]);
        expect((await call(work.switchApp, req(ANNA, { params: { agentId: WRITER, appKey: 'notion' }, body: { on: true, reads: 'yes' }, ip: '' }))).body.code).toBe('reads');
    });

    it('refuses an app not connected yet, and reads-only for an app with nothing to read', async () => {
        jest.spyOn(agentConnectors, 'offered').mockResolvedValue([
            { provider: 'gmail', name: 'Gmail', status: 'not_connected', live: true, tools: [], leftOut: [] },
            { provider: 'canva', name: 'Canva', status: 'ok', live: true, tools: [{ key: 'canva.create_design', kind: 'write', live: true }], leftOut: [] },
        ]);
        mockRole.of[ANNA] = 1;
        const gmail = await call(work.switchApp, req(ANNA, { params: { agentId: WRITER, appKey: 'gmail' }, body: { on: true }, ip: '' }));
        expect(gmail.body.code).toBe('no_tools');
        const canva = await call(work.switchApp, req(ANNA, { params: { agentId: WRITER, appKey: 'canva' }, body: { on: true, reads: true }, ip: '' }));
        expect(canva.body.code).toBe('no_reads');
        expect(agentRow(WRITER).connectors || []).toEqual([]);
    });

    it('refuses the web browser, a bad switch, an app not connected, and anyone but the owner', async () => {
        offerGoogle();
        expect((await switchApp(WRITER, 'web_browser', true)).body.code).toBe('later');
        expect((await switchApp(WRITER, 'web_browser', false)).code).toBe(200);
        expect((await switchApp(WRITER, 'google', 'yes')).body.code).toBe('on');
        expect((await switchApp(WRITER, 'slack', true)).code).toBe(404);
        expect((await switchApp(WRITER, 'google', true, MIA)).code).toBe(403);
        expect((await switchApp(WRITER, 'google', true, BOSS)).code).toBe(403);
    });
});
