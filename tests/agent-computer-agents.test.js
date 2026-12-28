const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {} } }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
const mockRole = { of: {}, noBuild: new Set() };
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: async (companyId, uid) => (mockRole.of[uid] === undefined ? 3 : mockRole.of[uid]),
    isPrivileged: (role) => role === 1 || role === 2,
    evaluatePermission: async (companyId, uid, key) => !(mockRole.noBuild.has(uid) && /agents/.test(String(key))),
    isWritable: (permission) => permission === true || permission === 1 || permission === 2,
    isReadable: (permission) => permission !== null && permission !== undefined && permission !== 0 && permission !== false,
}));
const mockRights = { denied: new Set() };
jest.mock('../Modules/Agents/permissions', () => ({
    holderMay: jest.fn(async (companyId, actor, action) => (mockRights.denied.has(action) ? { allowed: false, reason: 'permission_denied' } : { allowed: true, reason: '' })),
}));
const mockPosted = [];
jest.mock('../Modules/Agents/actions', () => ({
    perform: jest.fn(async (args) => {
        mockPosted.push(args);
        return { result: { commentId: `6f00000000000000000c0${mockPosted.length}` } };
    }),
    rating: () => ({ write: true, reversible: true, scope: 'task', money: false }),
}));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => true) }));
const mockRoom = { entries: [] };
jest.mock('../socket/roomAccess', () => ({ toCompanyRoom: (companyId, send, only = () => true) => Promise.all(mockRoom.entries.filter((e) => only(e.socket.identity)).map(send)) }));
jest.mock('../Config/notificationKey', () => ({ Notification_key: { TASK_NOTIFICATION: 'task_notification' } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const runs = require('../Modules/Agents/runs');
const computers = require('../Modules/Agents/computers');
const computerAgents = require('../Modules/Agents/computerAgents');
const ctrl = require('../Modules/Agents/computersController');
const choicesCtrl = require('../Modules/Agents/choicesController');
const actionChoices = require('../Modules/Agents/actionChoices');
const policy = require('../Modules/Agents/policy');
const actor = require('../Modules/Agents/actor');
const { relay } = require('../socket/controller/agentSocket');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const MIA = '6f0000000000000000000004';
const BOSS = '6f0000000000000000000005';
const WRITER = '6f0000000000000000000a01';
const MIAS_SHARED = '6f0000000000000000000a02';
const MIAS_PRIVATE = '6f0000000000000000000a03';
const SERVER_ONE = '6f0000000000000000000a04';
const PAUSED_ONE = '6f0000000000000000000a05';
const WAITING_ONE = '6f0000000000000000000a06';
const GONE_ONE = '6f0000000000000000000a07';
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
const runRows = () => mockDb.store[SCHEMA_TYPE.AGENT_RUNS] || [];
const notes = (kind) => socketEmitter.emit.mock.calls.map(([, change]) => change).filter((c) => c && c.data && c.data.kind === kind);

let pcA;
let pcB;
let miaPc;

const seedAgent = (_id, name, over = {}) => mockDb.seed(SCHEMA_TYPE.AGENTS, {
    _id, name, ownerId: ANNA, runsOn: 'computer', allowedActions: [], projectIds: [PROJECT], autonomy: 2, paused: false, deletedStatusKey: 0, ...over,
});

const onComputer = (computerId = pcA, uid = ANNA) => call(ctrl.agentsOnComputer, req(uid, { query: { computerId } }));
const flip = (agentId, on, computerId = pcA, uid = ANNA) => call(ctrl.switchAgent, req(uid, { params: { id: computerId, agentId }, body: { on } }));
const take = (runId, computerId = pcA) => call(ctrl.takeRun, req(ANNA, { params: { id: String(runId) }, body: { computerId } }));
const queueRun = async (agentId = WRITER) => (await runs.start(CID, { agent: agentRow(agentId), taskId: TASK_ID, projectId: PROJECT, trigger: 'assign', startedBy: ANNA })).run;

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(async () => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockPosted.length = 0;
    mockRights.denied = new Set();
    mockRole.of = { [BOSS]: 1 };
    seedAgent(WRITER, 'Writer');
    seedAgent(MIAS_SHARED, 'Mia\'s helper', { ownerId: MIA, visibility: 'shared', sharedWith: { userIds: [ANNA], teamIds: [] } });
    seedAgent(MIAS_PRIVATE, 'Mia\'s own', { ownerId: MIA, visibility: 'private' });
    seedAgent(SERVER_ONE, 'On the server', { runsOn: 'server' });
    seedAgent(PAUSED_ONE, 'Resting', { paused: true });
    seedAgent(WAITING_ONE, 'New one', { approval: { state: 'pending' } });
    seedAgent(GONE_ONE, 'Gone', { deletedStatusKey: 1 });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: TASK_ID, TaskName: 'Write the intro', TaskKey: 'AH-7', ProjectID: PROJECT });
    pcA = (await computers.register(CID, { ownerId: ANNA, installId: 'install-aaaaaaaaaaaaaaaa', name: 'DESK-A', sessionId: SESSION })).computer._id;
    pcB = (await computers.register(CID, { ownerId: ANNA, installId: 'install-bbbbbbbbbbbbbbbb', name: 'LAPTOP-B' })).computer._id;
    miaPc = (await computers.register(CID, { ownerId: MIA, installId: 'install-cccccccccccccccc', name: 'MIA-PC' })).computer._id;
    socketEmitter.emit.mockClear();
});

describe('GET /api/v2/agents/on-computer', () => {
    it('lists the agents set to run on a computer that the person may use, each with this PC\'s switch and why it is held back', async () => {
        const r = await onComputer();
        expect(r.code).toBe(200);
        const byId = Object.fromEntries(r.body.data.agents.map((a) => [a._id, a]));
        expect(Object.keys(byId).sort()).toEqual([WRITER, MIAS_SHARED, PAUSED_ONE, WAITING_ONE, GONE_ONE].sort());
        expect(byId[WRITER]).toEqual({
            _id: WRITER, name: 'Writer', description: '', role: null, roleName: '', skills: [], ownerId: ANNA, mine: true, on: true, heldBack: null, mayEdit: true, editBlock: null,
        });
        expect(byId[MIAS_SHARED]).toMatchObject({ mine: false, on: false, heldBack: null, mayEdit: false, editBlock: 'maker' });
        expect(byId[PAUSED_ONE].heldBack).toBe('paused');
        expect(byId[WAITING_ONE].heldBack).toBe('not_approved');
        expect(byId[GONE_ONE].heldBack).toBe('deleted');
    });

    it('needs the person\'s own PC', async () => {
        expect((await onComputer('')).code).toBe(400);
        expect((await onComputer(miaPc)).code).toBe(404);
        await computers.remove(CID, { id: pcB, caller: { uid: ANNA, privileged: false } });
        expect((await onComputer(pcB)).code).toBe(410);
    });

    it('leaves out another person\'s deleted agent that this PC never switched on', async () => {
        agentRow(MIAS_SHARED).deletedStatusKey = 1;
        expect((await onComputer()).body.data.agents.map((a) => a._id)).not.toContain(MIAS_SHARED);
    });
});

describe('what each agent on the PC can do, and who may change it (task 139)', () => {
    afterEach(() => mockRole.noBuild.clear());

    it('names its role and its skills, described from the skill library and each marked on or off, in the list and in the switch answer', async () => {
        const code = require('../Modules/Agents/skills').all()[0];
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, { key: 'brand-voice', name: 'Brand voice', description: 'Writes in the brand\'s voice.', enabled: true, emits: [] });
        Object.assign(agentRow(WRITER), {
            role: 'agency/agency-brand-guardian',
            skills: [{ key: 'brand-voice', name: 'An old name', enabled: true, actions: ['task.comment'] }, { key: code.slug, name: code.name, enabled: true }, { key: 'not-on', name: 'Not on', enabled: false }],
        });
        const writer = (await onComputer()).body.data.agents.find((a) => a._id === WRITER);
        expect(writer.roleName).toBe('Agency Brand Guardian');
        expect(writer.skills).toEqual([
            { key: 'brand-voice', name: 'Brand voice', description: 'Writes in the brand\'s voice.', enabled: true, actions: ['task.comment'] },
            { key: code.slug, name: code.name, description: code.description, enabled: true },
            { key: 'not-on', name: 'Not on', description: '', enabled: false },
        ]);
        expect((await flip(WRITER, false)).body.data.agent).toEqual({ ...writer, on: false });
    });

    it('lets the person change the agents they made, and says why not for one someone else made', async () => {
        const byId = Object.fromEntries((await onComputer()).body.data.agents.map((a) => [a._id, a]));
        expect(byId[WRITER]).toMatchObject({ mayEdit: true, editBlock: null });
        expect(byId[MIAS_SHARED]).toMatchObject({ mayEdit: false, editBlock: 'maker' });
    });

    it('never offers to change a built-in agent here, even to its maker', async () => {
        agentRow(WRITER).builtIn = true;
        const writer = (await onComputer()).body.data.agents.find((a) => a._id === WRITER);
        expect(writer).toMatchObject({ mayEdit: false, editBlock: 'builtIn' });
    });

    it('says when the person\'s role builds no agents, even for their own', async () => {
        mockRole.noBuild.add(ANNA);
        const byId = Object.fromEntries((await onComputer()).body.data.agents.map((a) => [a._id, a]));
        expect(byId[WRITER]).toMatchObject({ mayEdit: false, editBlock: 'role' });
        expect(byId[MIAS_SHARED]).toMatchObject({ mayEdit: false, editBlock: 'role' });
    });
});

describe('PUT /api/v2/agents/computers/:id/agents/:agentId', () => {
    it('switches a shared agent on for this PC only', async () => {
        const r = await flip(MIAS_SHARED, true);
        expect(r.code).toBe(200);
        expect(r.body.data.agent).toMatchObject({ _id: MIAS_SHARED, on: true, mine: false });
        expect((await onComputer(pcA)).body.data.agents.find((a) => a._id === MIAS_SHARED).on).toBe(true);
        expect((await onComputer(pcB)).body.data.agents.find((a) => a._id === MIAS_SHARED).on).toBe(false);
        expect(notes('agents.changed')).toEqual([expect.objectContaining({ data: expect.objectContaining({ userId: ANNA, agentId: MIAS_SHARED }) })]);
    });

    it('switches the person\'s own agent off', async () => {
        expect((await flip(WRITER, false)).body.data.agent.on).toBe(false);
        expect(mockDb.store[SCHEMA_TYPE.AGENT_COMPUTERS].find((c) => String(c._id) === pcA).agentSwitches).toEqual({ [WRITER]: false });
    });

    it('takes only true or false, an agent the person may use on a computer, and their own PC', async () => {
        expect((await flip(WRITER, 'yes')).code).toBe(400);
        expect((await flip(MIAS_PRIVATE, true)).code).toBe(404);
        expect((await flip(SERVER_ONE, true)).code).toBe(404);
        expect((await flip('nope', true)).code).toBe(404);
        expect((await flip(WRITER, true, miaPc)).code).toBe(404);
    });
});

describe('taking a run of an agent switched off here', () => {
    it('is refused on that PC and still works on another', async () => {
        await flip(WRITER, false);
        const run = await queueRun();
        const off = await take(run._id);
        expect(off.code).toBe(403);
        expect(off.body.message).toBe('This agent is switched off on this computer.');
        expect(runRows()[0].status).toBe('queued');
        expect((await take(run._id, pcB)).code).toBe(200);
    });

    it('is left out of that PC\'s waiting list', async () => {
        const run = await queueRun();
        await flip(WRITER, false);
        const waiting = (computerId) => call(ctrl.waitingRuns, req(ANNA, { query: { computerId } }));
        expect((await waiting(pcA)).body.data.runs).toEqual([]);
        expect((await waiting(pcB)).body.data.runs.map((r) => r._id)).toEqual([String(run._id)]);
    });
});

describe('the agents.changed note', () => {
    const socketsOf = (uids) => uids.map((uid) => ({ socket: { identity: { uid }, emit: jest.fn() }, namespace: { to: () => ({ emit: jest.fn() }) }, roomName: 'r' }));
    const told = () => mockRoom.entries.map((entry) => entry.socket.emit.mock.calls.map(([event, body]) => `${event}:${body.kind}:${body.agentId}`));

    it('reaches everyone who may use the agent before or after the change, and nobody else', async () => {
        mockRoom.entries = socketsOf([ANNA, MIA, BOSS]);
        computerAgents.tellChanged(CID, agentRow(MIAS_PRIVATE), { ...agentRow(MIAS_PRIVATE), visibility: 'shared', sharedWith: { userIds: [ANNA] } });
        await relay(socketEmitter.emit.mock.calls[0][1]);
        expect(told()).toEqual([[`agentsChanged:agents.changed:${MIAS_PRIVATE}`], [`agentsChanged:agents.changed:${MIAS_PRIVATE}`], []]);
    });

    it('is not sent for an agent that is on the server before and after', () => {
        computerAgents.tellChanged(CID, agentRow(SERVER_ONE), agentRow(SERVER_ONE));
        expect(socketEmitter.emit).not.toHaveBeenCalled();
    });

    it('reaches every socket when every agent is paused', async () => {
        mockRoom.entries = socketsOf([ANNA, MIA]);
        await relay({ companyId: CID, data: { kind: 'agent', pausedAll: true } });
        expect(mockRoom.entries.every((entry) => entry.socket.emit.mock.calls.some(([, body]) => body.kind === 'agents.changed' && body.agentId === null))).toBe(true);
    });
});

describe('what an agent may do', () => {
    const getChoices = (uid = ANNA, id = WRITER) => call(choicesCtrl.getChoices, req(uid, { params: { id } }));
    const putChoices = (body, uid = ANNA, id = WRITER) => call(choicesCtrl.putChoices, req(uid, { params: { id }, body }));
    const rowOf = (r, kind) => r.body.data.kinds.find((row) => row.kind === kind);

    it('maps every action to one kind', () => {
        expect(['task.get', 'tasks.search', 'docs.read'].map(actionChoices.kindOf)).toEqual(['read', 'read', 'read']);
        expect(['task.comment', 'chat.post'].map(actionChoices.kindOf)).toEqual(['comment', 'comment']);
        expect(['page.draft', 'task.create', 'task.update', 'subtask.create'].map(actionChoices.kindOf)).toEqual(['draft', 'tasks', 'tasks', 'tasks']);
        expect(['google.drive.files.read', 'slack.message.post', 'task.delete', 'project.delete'].map(actionChoices.kindOf)).toEqual(['read_apps', 'send', 'delete', 'delete']);
    });

    it('shows an agent on a PC with no choices yet at the starting ones: reads by itself, asks before a change, send and delete always off', async () => {
        const r = await getChoices();
        expect(r.code).toBe(200);
        expect(r.body.data).toMatchObject({ agentId: WRITER, agentName: 'Writer', isDefault: true });
        expect(r.body.data.kinds.map((row) => [row.kind, row.choice, row.locked])).toEqual([
            ['read', 'self', false], ['files', 'self', false], ['read_apps', 'never', true], ['comment', 'ask', false],
            ['draft', 'ask', false], ['tasks', 'ask', false], ['send', 'never', true], ['delete', 'never', true],
        ]);
        expect(rowOf(r, 'send')).toMatchObject({ lockedReason: 'only_you_send', lockedWords: 'Only you can send.' });
        expect(rowOf(r, 'delete').lockedReason).toBe('never_delete');
        expect(rowOf(r, 'read_apps').lockedReason).toBe('not_offered');
    });

    it('shows an agent on the server with no choices as doing everything by itself, so its level decides', async () => {
        const r = await getChoices(ANNA, SERVER_ONE);
        expect(r.body.data.kinds.filter((row) => !row.locked).map((row) => [row.kind, row.choice])).toEqual([
            ['read', 'self'], ['files', 'self'], ['comment', 'self'], ['draft', 'self'], ['tasks', 'self'],
        ]);
    });

    it('locks a kind the person cannot do in AlianHub, and one the agent was not given', async () => {
        mockRights.denied = new Set(['task.comment', 'comment.create', 'comment.update', 'chat.post', 'page.comment.create', 'page.comment.reply', 'page.comment.assign']);
        agentRow(WRITER).allowedActions = ['task.get', 'task.comment', 'task.create'];
        const r = await getChoices();
        expect(rowOf(r, 'comment')).toMatchObject({ locked: true, lockedReason: 'no_right', choice: 'never' });
        expect(rowOf(r, 'draft')).toMatchObject({ locked: true, lockedReason: 'not_given' });
        expect(rowOf(r, 'tasks').locked).toBe(false);
        expect((await putChoices({ choices: { comment: 'self' } })).body).toMatchObject({ code: 'locked', kind: 'comment' });
    });

    it('saves a choice for the agent\'s owner, from the next action on; the kinds left alone keep their starting choice', async () => {
        const r = await putChoices({ choices: { comment: 'never', tasks: 'self' } });
        expect(r.code).toBe(200);
        expect(agentRow(WRITER).actionChoices).toEqual({ read: 'self', files: 'self', read_apps: 'self', comment: 'never', draft: 'ask', tasks: 'self' });
        expect(rowOf(r, 'comment').choice).toBe('never');
        expect(notes('agents.changed')).toHaveLength(1);
    });

    it('"Ask me about everything" moves every changeable change to ask, and leaves reads and a locked row alone', async () => {
        const r = await putChoices({ askAll: true });
        expect(r.body.data.kinds.filter((row) => !row.locked && ['comment', 'draft', 'tasks'].includes(row.kind)).every((row) => row.choice === 'ask')).toBe(true);
        expect(agentRow(WRITER).actionChoices).toEqual({ read: 'self', files: 'self', read_apps: 'self', comment: 'ask', draft: 'ask', tasks: 'ask' });
    });

    it('refuses a locked kind, an unknown kind or choice, and anyone but the owner', async () => {
        expect((await putChoices({ choices: { send: 'self' } })).code).toBe(400);
        expect((await putChoices({ choices: { send: 'never' } })).code).toBe(200);
        expect((await putChoices({ choices: { teleport: 'self' } })).code).toBe(400);
        expect((await putChoices({ choices: { read: 'maybe' } })).code).toBe(400);
        expect((await putChoices({})).code).toBe(400);
        expect((await putChoices({ choices: { read: 'never' } }, MIA)).code).toBe(403);
        expect((await putChoices({ choices: { read: 'never' } }, BOSS)).code).toBe(403);
        expect((await getChoices(BOSS)).code).toBe(200);
        expect((await getChoices(MIA)).code).toBe(403);
        expect(agentRow(WRITER).actionChoices).toEqual(expect.objectContaining({ read: 'self' }));
    });
});

describe('policy.decide follows the choice', () => {
    const rating = (write) => ({ write, reversible: true, scope: 'task', money: false });
    const decide = (choices, action, write) => policy.decide({
        agent: { name: 'Writer', autonomy: 2, projectIds: [PROJECT], allowedActions: [], ...(choices ? { actionChoices: choices } : {}) },
        action, params: { projectId: PROJECT, taskId: TASK_ID, body: 'x' }, rating: rating(write),
    });

    it('"never" refuses, "ask" proposes a change, "self" keeps today\'s rules', () => {
        expect(decide({ comment: 'never' }, 'task.comment', true)).toMatchObject({ decision: 'refuse', reason: expect.stringMatching(/chose "Never"/) });
        expect(decide({ comment: 'ask' }, 'task.comment', true)).toMatchObject({ decision: 'propose', reason: expect.stringMatching(/Ask me/) });
        expect(decide({ comment: 'self' }, 'task.comment', true).decision).toBe('act');
    });

    it('"ask" on a read refuses it, since a read cannot wait', () => {
        expect(decide({ read: 'ask' }, 'task.get', false)).toMatchObject({ decision: 'refuse', reason: expect.stringMatching(/cannot wait/) });
        expect(decide({ read: 'self' }, 'task.get', false).decision).toBe('act');
    });

    it('"self" is never wider than the level: an L1 agent still proposes', () => {
        const out = policy.decide({ agent: { autonomy: 1, projectIds: [PROJECT], actionChoices: { comment: 'self' } }, action: 'task.comment', params: { projectId: PROJECT }, rating: rating(true) });
        expect(out.decision).toBe('propose');
    });

    it('leaves an agent on the server with no choices to today\'s rules', () => {
        expect(decide(null, 'task.comment', true).decision).toBe('act');
        expect(decide(null, 'task.get', false).decision).toBe('act');
    });

    it('has an agent on a PC with no choices yet ask before a change and still read by itself', () => {
        const onPc = (action, write) => policy.decide({
            agent: { name: 'Writer', autonomy: 2, projectIds: [PROJECT], allowedActions: [], runsOn: 'computer' },
            action, params: { projectId: PROJECT, taskId: TASK_ID, body: 'x' }, rating: rating(write),
        });
        expect(onPc('task.comment', true)).toMatchObject({ decision: 'propose', reason: expect.stringMatching(/Ask me/) });
        expect(onPc('task.get', false).decision).toBe('act');
    });
});

describe('the result of a PC run follows the choice for comments', () => {
    const doneRun = async () => {
        const run = await queueRun();
        await take(run._id);
        return call(ctrl.runState, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA, state: 'done', result: 'All written.' } }));
    };

    it('with no choice made yet, files it for the person\'s yes, as a new agent on a PC asks first', async () => {
        const r = await doneRun();
        expect(r.body.data.comment).toMatchObject({ posted: false, proposed: true, proposalId: expect.any(String) });
        expect(mockPosted).toEqual([]);
    });

    it('"self" posts it as the agent, on this PC', async () => {
        agentRow(WRITER).actionChoices = { comment: 'self' };
        const r = await doneRun();
        expect(r.body.data.comment).toMatchObject({ posted: true });
        expect(mockPosted[0].actor).toMatchObject({ agentId: WRITER, computerId: pcA, computerName: 'DESK-A' });
    });

    it('"ask" files it for the person\'s yes', async () => {
        agentRow(WRITER).actionChoices = { comment: 'ask' };
        const r = await doneRun();
        expect(r.body.data.comment).toMatchObject({ posted: false, proposed: true, proposalId: expect.any(String) });
        expect(mockPosted).toEqual([]);
        expect(mockDb.store[SCHEMA_TYPE.AGENT_PROPOSALS][0]).toMatchObject({ agentId: WRITER, taskId: TASK_ID, status: 'pending', changes: [expect.objectContaining({ action: 'task.comment' })] });
    });

    it('"never" keeps it on the run', async () => {
        agentRow(WRITER).actionChoices = { comment: 'never' };
        const r = await doneRun();
        expect(r.body.data.comment).toMatchObject({ posted: false, reason: expect.stringMatching(/Never/) });
        expect(r.body.data.run.result).toBe('All written.');
        expect(mockPosted).toEqual([]);
    });
});

describe('stop, pause and carry on', () => {
    const takenRun = async () => {
        const run = await queueRun();
        await take(run._id);
        socketEmitter.emit.mockClear();
        return run;
    };
    const stopNotes = () => notes('run.stop').map((c) => c.data);

    it('pause-all stops a PC run and tells its PC', async () => {
        const run = await takenRun();
        await runs.pauseAll(CID, 'pause all by boss', BOSS);
        expect(runRows()[0].status).toBe('stopped');
        expect(stopNotes()).toEqual([expect.objectContaining({ userId: ANNA, runId: String(run._id), computerId: pcA })]);
    });

    it('pausing agents in the project stops a PC run and tells its PC', async () => {
        const run = await takenRun();
        await runs.stopIn(CID, PROJECT, 'agents paused in this project');
        expect(stopNotes()).toEqual([expect.objectContaining({ runId: String(run._id), computerId: pcA })]);
    });

    it('a run resting because its person paused it says so', async () => {
        const run = await takenRun();
        const r = await call(ctrl.runState, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA, state: 'resting', reason: 'paused' } }));
        expect(r.code).toBe(200);
        expect(r.body.data.run).toMatchObject({ status: 'running', waitReason: 'paused' });
    });
});

describe('every action names the PC', () => {
    it('a pass carries its PC, and an action made with it is recorded "on" that PC', async () => {
        const run = await queueRun();
        await take(run._id);
        await call(ctrl.runPasses, req(ANNA, { params: { id: String(run._id) }, body: { computerId: pcA } }));
        const pass = mockDb.store[SCHEMA_TYPE.API_TOKENS][0];
        expect(pass).toMatchObject({ computerId: pcA, computerName: 'DESK-A' });
        const who = await actor.resolveActor({ apiToken: pass, uid: ANNA, mcp: true, headers: {} });
        expect(who).toMatchObject({ computerId: pcA, computerName: 'DESK-A', runId: String(run._id) });
        expect(actor.attribution(who).label).toMatch(/ on DESK-A$/);
    });
});
