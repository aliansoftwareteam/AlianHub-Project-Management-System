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
const chatCtrl = require('../Modules/Agents/chatController');
const agentsCtrl = require('../Modules/Agents/controller');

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

const res = () => {
    const r = { code: 200, body: null, headers: {} };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    r.json = r.send;
    r.set = (k, v) => { r.headers[k] = v; return r; };
    return r;
};
const req = (uid, over = {}) => ({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, uid, sessionId: SESSION, ...over });
const call = async (handler, request) => { const r = res(); await handler(request, r); return r; };
const agentRow = (id) => mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === id);

let pcA;

const seedAgent = (_id, name, over = {}) => mockDb.seed(SCHEMA_TYPE.AGENTS, {
    _id, name, ownerId: ANNA, runsOn: 'computer', allowedActions: [], projectIds: [PROJECT], autonomy: 2, paused: false, deletedStatusKey: 0, ...over,
});

const takenRun = async (over = {}) => {
    const run = (await runs.start(CID, { agent: agentRow(WRITER), taskId: TASK_ID, projectId: PROJECT, trigger: 'assign', startedBy: ANNA, ...over })).run;
    await call(ctrl.takeRun, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA } }));
    return run;
};
const finish = (run, result = 'All written.') => call(ctrl.runState, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA, state: 'done', result } }));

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
    socketEmitter.emit.mockClear();
});


const WEB_SESSION = '6f0000000000000000005e09';
const talk = (run, body, over = {}) => call(work.postTalk, req(ANNA, { params: { id: String(run._id) }, body, ...over }));
const jobs = (agentId, uid = ANNA) => call(chatCtrl.agentJobs, req(uid, { query: { agentId } }));

describe('a PC job\'s conversation in the agent chat', () => {
    it('lists the owner\'s jobs of that agent that have a conversation, newest first, with how many turns', async () => {
        const first = await takenRun();
        await talk(first, { from: 'person', text: 'Make it shorter.' });
        await talk(first, { from: 'agent', agentId: WRITER, text: 'Done.' });
        await finish(first);
        const silent = await takenRun({ taskId: null, trigger: 'manual' });
        await finish(silent);
        const r = await jobs(WRITER);
        expect(r.code).toBe(200);
        expect(r.body.data.jobs).toEqual([expect.objectContaining({ runId: String(first._id), agentId: WRITER, status: 'done', taskId: TASK_ID, turns: 2 })]);
        expect(r.body.data.jobs[0].talk).toBeUndefined();
    });

    it('lists nothing to another member or a workspace owner, and the turns stay not found for them', async () => {
        const run = await takenRun();
        await talk(run, { from: 'person', text: 'Private words.' });
        expect((await jobs(WRITER, MIA)).body.data.jobs).toEqual([]);
        expect((await jobs(WRITER, BOSS)).body.data.jobs).toEqual([]);
        expect((await call(work.getTalk, req(BOSS, { params: { id: String(run._id) } }))).code).toBe(404);
        expect((await jobs('not-an-id')).code).toBe(404);
    });

    it('refuses a turn from the web: a session no PC registered with cannot post into the thread', async () => {
        const run = await takenRun();
        const out = await talk(run, { from: 'person', text: 'From the browser.' }, { sessionId: WEB_SESSION });
        expect(out.code).toBe(403);
        expect(out.body.code).toBe('read_only');
        const none = await talk(run, { from: 'person', text: 'No session at all.' }, { sessionId: undefined });
        expect(none.code).toBe(403);
        expect((await call(work.getTalk, req(ANNA, { params: { id: String(run._id) } }))).body.data.turns).toEqual([]);
        expect((await talk(run, { from: 'person', text: 'From the PC.' })).code).toBe(200);
        expect((await talk(run, { from: 'person', text: 'Named PC.', computerId: pcA }, { sessionId: WEB_SESSION })).code).toBe(200);
    });

    it('never starts a server agent: reading the thread files no run and no comment', async () => {
        const run = await takenRun();
        await talk(run, { from: 'person', text: 'Hello.' });
        const before = (mockDb.store[SCHEMA_TYPE.AGENT_RUNS] || []).length;
        await jobs(WRITER);
        await call(work.getTalk, req(ANNA, { params: { id: String(run._id) } }));
        expect((mockDb.store[SCHEMA_TYPE.AGENT_RUNS] || []).length).toBe(before);
        expect(mockDb.store[SCHEMA_TYPE.COMMENTS] || []).toEqual([]);
    });

    it('leaves the turns out of the runs list that others can read', async () => {
        const run = await takenRun();
        await talk(run, { from: 'person', text: 'Private words.' });
        const r = await call(agentsCtrl.listRuns, req(BOSS));
        const listed = (r.body.data || []).find((row) => String(row._id) === String(run._id));
        expect(listed).toBeTruthy();
        expect(listed.talk).toBeUndefined();
    });
});
