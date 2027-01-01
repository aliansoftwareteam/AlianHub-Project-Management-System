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
const ctrl = require('../Modules/Agents/computersController');
const work = require('../Modules/Agents/computerWorkController');
const proposals = require('../Modules/Agents/proposals');
const expressRequest = require('./fixtures/expressRequest');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const MIA = '6f0000000000000000000004';
const WRITER = '6f0000000000000000000a01';
const TASK_ID = '6f0000000000000000000701';
const PROJECT = '6f0000000000000000000b01';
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
const agentRow = (id) => mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === id);
const runRow = (id) => mockDb.store[SCHEMA_TYPE.AGENT_RUNS].find((r) => String(r._id) === String(id));
const notes = (kind) => socketEmitter.emit.mock.calls.map(([, change]) => change).filter((c) => c && c.data && c.data.kind === kind).map((c) => c.data);

let pcA;
let pcB;

const takeOn = (run, computerId) => call(ctrl.takeRun, req(ANNA, { params: { id: String(run._id || run) }, body: { computerId } }));
const waitingOn = (computerId) => call(ctrl.waitingRuns, req(ANNA, { query: { computerId } }));
const changeIt = (proposalId, words, uid = ANNA) => call(work.changeProposal, req(uid, { params: { id: String(proposalId) }, body: { words } }));
const questions = (computerId) => call(work.listQuestions, req(ANNA, { query: { computerId } }));

/* A job that ended on PC A and left a question: its answer, held because comments are "Ask me". */
const endedWithQuestion = async (note = 'Write the intro for the launch.') => {
    agentRow(WRITER).actionChoices = { comment: 'ask' };
    const run = (await runs.start(CID, { agent: agentRow(WRITER), taskId: TASK_ID, projectId: PROJECT, trigger: 'mention', startedBy: ANNA, note })).run;
    await takeOn(run, pcA);
    const done = await call(ctrl.runState, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA, state: 'done', result: 'A long intro.' } }));
    return { run, proposalId: done.body.data.comment.proposalId };
};

mockDb.uniqueFromSchema(SCHEMA_TYPE.AGENT_RUNS, require('../utils/mongo-handler/createSchema').agentRunsSchema);

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(async () => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockPosted.length = 0;
    mockRole.of = {};
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: WRITER, name: 'Writer', ownerId: ANNA, runsOn: 'computer', allowedActions: [], projectIds: [PROJECT], autonomy: 2, paused: false, deletedStatusKey: 0 });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: TASK_ID, TaskName: 'Write the intro', TaskKey: 'AH-7', ProjectID: PROJECT });
    mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: PROJECT, ProjectName: 'Website', isPrivateSpace: false, deletedStatusKey: 0 });
    pcA = (await computers.register(CID, { ownerId: ANNA, installId: 'install-aaaaaaaaaaaaaaaa', name: 'DESK-A', sessionId: SESSION })).computer._id;
    pcB = (await computers.register(CID, { ownerId: ANNA, installId: 'install-bbbbbbbbbbbbbbbb', name: 'LAPTOP-B' })).computer._id;
    socketEmitter.emit.mockClear();
});

describe('"Change it" after the job has ended', () => {
    it('closes the old version and queues a short new job for the same agent with the first request and the words', async () => {
        const { run, proposalId } = await endedWithQuestion();
        socketEmitter.emit.mockClear();
        const r = await changeIt(proposalId, 'Make it two lines.');
        expect(r.code).toBe(200);
        const { runId } = r.body.data;
        expect(r.body.data).toEqual({ proposalId, status: 'superseded', queued: true, runId, fromRunId: String(run._id), agentId: WRITER, computerId: pcA });
        expect(runId).not.toBe(String(run._id));
        expect((await proposals.get(CID, proposalId)).status).toBe('superseded');
        expect(runRow(runId)).toMatchObject({
            agentId: WRITER, trigger: 'change', status: 'queued', runsOn: 'computer', computerId: null, forComputerId: pcA,
            taskId: TASK_ID, projectId: PROJECT, changeOf: proposalId, fromRunId: String(run._id), changeWords: 'Make it two lines.', startedBy: ANNA,
        });
        expect(notes('proposal.change')).toEqual([]);
        expect(notes('run.waiting')).toEqual([expect.objectContaining({ userId: ANNA, runId, agentId: WRITER })]);
        expect((await changeIt(proposalId, 'Again.')).code).toBe(409);
    });

    it('is offered to the PC that ran the first job only, with the request and the change in the job', async () => {
        const { proposalId } = await endedWithQuestion();
        const { runId } = (await changeIt(proposalId, 'Make it two lines.')).body.data;
        const onA = (await waitingOn(pcA)).body.data.runs;
        expect(onA).toEqual([expect.objectContaining({
            _id: runId, trigger: 'change', note: 'Write the intro for the launch.', task: expect.objectContaining({ name: 'Write the intro' }),
            change: { proposalId, fromRunId: expect.any(String), words: 'Make it two lines.', was: expect.stringContaining('Writer') },
        })]);
        expect((await waitingOn(pcB)).body.data.runs).toEqual([]);
        const fromB = await takeOn(runId, pcB);
        expect(fromB.code).toBe(409);
        expect(fromB.body.code).toBe('other_computer');
        expect(runRow(runId).status).toBe('queued');
        const fromA = await takeOn(runId, pcA);
        expect(fromA.body.data).toMatchObject({ taken: true, run: { _id: runId, status: 'running', computerId: pcA } });
    });

    it('waits in the queue while the PC is off, and what it wants still comes as a new question', async () => {
        const { proposalId } = await endedWithQuestion();
        const { runId } = (await changeIt(proposalId, 'Make it two lines.')).body.data;
        await require('../Modules/Agents/computerRuns').markSilent(CID, new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));
        expect(runRow(runId).status).toBe('queued');
        await takeOn(runId, pcA);
        const done = await call(ctrl.runState, req(ANNA, { params: { id: runId }, body: { computerId: pcA, state: 'done', result: 'Two lines now.' } }));
        expect(done.body.data.comment).toMatchObject({ posted: false, proposed: true });
        const listed = (await questions(pcA)).body.data.questions;
        expect(listed).toEqual([expect.objectContaining({ runId, text: expect.stringContaining('Two lines now.') })]);
        expect(mockPosted).toEqual([]);
    });

    it('leaves the question open when the change cannot be queued', async () => {
        const { proposalId } = await endedWithQuestion();
        agentRow(WRITER).paused = true;
        expect((await changeIt(proposalId, 'Shorter.')).code).toBe(409);
        expect((await proposals.get(CID, proposalId)).status).toBe('pending');
        agentRow(WRITER).paused = false;

        await runs.start(CID, { agent: agentRow(WRITER), taskId: TASK_ID, projectId: PROJECT, trigger: 'assign', startedBy: ANNA });
        const busy = await changeIt(proposalId, 'Shorter.');
        expect(busy.code).toBe(409);
        expect(busy.body.code).toBe('task_busy');
        expect((await proposals.get(CID, proposalId)).status).toBe('pending');
    });

    describe('when the new job cannot be saved', () => {
        const crud = mockDb.crud.getMockImplementation();
        /* What happens in the moment the new job is written, after the question was closed. */
        const whenTheJobIsSaved = (happens) => mockDb.crud.mockImplementation((companyId, query, method) => {
            if (query.type !== SCHEMA_TYPE.AGENT_RUNS || method !== 'save') return crud(companyId, query, method);
            mockDb.crud.mockImplementation(crud);
            return happens(() => crud(companyId, query, method));
        });
        const decisions = () => (mockDb.store[SCHEMA_TYPE.AUDIT_LOGS] || []).filter((row) => row.action === 'agent.proposal_decided' && row.meta.decision === 'superseded');
        const isOpenAgain = async (proposalId) => {
            expect(await proposals.get(CID, proposalId)).toMatchObject({ status: 'pending', decidedBy: null, decidedAt: null, changeWords: null });
            expect((await questions(pcA)).body.data.questions.map((q) => q.proposalId)).toEqual([proposalId]);
            expect(notes('proposal.changed').map((note) => note.status)).toEqual(['superseded', 'pending']);
            expect(decisions()).toEqual([]);
        };
        afterEach(() => mockDb.crud.mockImplementation(crud));

        it('opens the question again, to be answered as before', async () => {
            const { proposalId } = await endedWithQuestion();
            socketEmitter.emit.mockClear();
            whenTheJobIsSaved(() => Promise.reject(new Error('the database is not there')));
            expect((await changeIt(proposalId, 'Shorter.')).code).toBe(500);
            await isOpenAgain(proposalId);
            expect((await changeIt(proposalId, 'Shorter.')).body.data).toMatchObject({ status: 'superseded', queued: true });
            expect(decisions()).toHaveLength(1);
        });

        it('says so when the agent got another job on the task in that moment, and opens the question again', async () => {
            const { proposalId } = await endedWithQuestion();
            socketEmitter.emit.mockClear();
            whenTheJobIsSaved((save) => {
                mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: WRITER, taskId: TASK_ID, status: 'queued', runsOn: 'computer' });
                return save();
            });
            const r = await changeIt(proposalId, 'Shorter.');
            expect([r.code, r.body.code]).toEqual([409, 'task_busy']);
            await isOpenAgain(proposalId);
        });
    });

    it('ends a change job still queued for a PC that is removed, and leaves other jobs queued', async () => {
        const { proposalId } = await endedWithQuestion();
        const { runId } = (await changeIt(proposalId, 'Make it two lines.')).body.data;
        const other = (await runs.start(CID, { agent: agentRow(WRITER), taskId: null, projectId: PROJECT, trigger: 'manual', startedBy: ANNA })).run;
        const out = await computers.remove(CID, { id: pcA, caller: { uid: ANNA, privileged: false } });
        expect(out.skippedRunIds).toEqual([runId]);
        expect(runRow(runId)).toMatchObject({ status: 'skipped', outcome: computers.REMOVED_OUTCOME });
        expect(runRow(runId).finishedAt).toBeTruthy();
        expect(runRow(String(other._id)).status).toBe('queued');
        expect((await waitingOn(pcB)).body.data.runs.map((r) => r._id)).toEqual([String(other._id)]);
    });

    it('is refused for a removed PC and for someone else, and the question stays open', async () => {
        const { proposalId } = await endedWithQuestion();
        expect((await changeIt(proposalId, 'Mine now', MIA)).code).toBe(404);
        await computers.remove(CID, { id: pcA, caller: { uid: ANNA, privileged: false } });
        expect((await changeIt(proposalId, 'Shorter.')).code).toBe(410);
        expect((await proposals.get(CID, proposalId)).status).toBe('pending');
    });
});
