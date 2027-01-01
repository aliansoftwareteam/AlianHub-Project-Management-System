const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {} } }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
jest.mock('../Config/permissionGuard', () => ({ getRoleType: async () => 3, isPrivileged: () => false }));
const mockPosted = [];
const mockRefuse = { reason: '' };
jest.mock('../Modules/Agents/actions', () => ({
    perform: jest.fn(async (args) => {
        if (mockRefuse.reason) throw new Error(mockRefuse.reason);
        mockPosted.push(args);
        return { result: { commentId: `6f00000000000000000c0${mockPosted.length}` } };
    }),
}));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => true) }));
const mockRoom = { entries: [] };
jest.mock('../socket/roomAccess', () => ({ toCompanyRoom: (companyId, send, only = () => true) => mockRoom.entries.filter((e) => only(e.socket.identity)).forEach(send) }));
jest.mock('../Config/notificationKey', () => ({ Notification_key: { TASK_NOTIFICATION: 'task_notification' } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { hashToken } = require('../Modules/ApiTokens/helpers/apiTokenRules');
const socketEmitter = require('../event/socketEventEmitter');
const { handleNotificationtFun } = require('../Modules/notification/prepare-notification-data/controllerV2');
const runs = require('../Modules/Agents/runs');
const computers = require('../Modules/Agents/computers');
const computerRuns = require('../Modules/Agents/computerRuns');
const actionChoices = require('../Modules/Agents/actionChoices');
const ctrl = require('../Modules/Agents/computersController');
const apiTokens = require('../Modules/ApiTokens/controller');
const { relay } = require('../socket/controller/agentSocket');
const { escapeCommentText } = require('../Modules/Comments/helpers/plainText');
const expressRequest = require('./fixtures/expressRequest');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const MIA = '6f0000000000000000000004';
const AGENT_ID = '6f0000000000000000000a01';
const OTHER_AGENT = '6f0000000000000000000a02';
const TASK_ID = '6f0000000000000000000701';
const SESSION = '6f0000000000000000005e01';
const HOUR = 60 * 60 * 1000;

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
const runRows = () => mockDb.store[SCHEMA_TYPE.AGENT_RUNS] || [];
const tokenRows = () => mockDb.store[SCHEMA_TYPE.API_TOKENS] || [];
const notes = (kind) => socketEmitter.emit.mock.calls.map(([, change]) => change).filter((c) => c && c.data && c.data.kind === kind);

let pcA;
let pcB;
let miaPc;

const addPc = async (ownerId, installId, name) => (await computers.register(CID, { ownerId, installId, name, sessionId: ownerId === ANNA && name === 'DESK-A' ? SESSION : null })).computer._id;

const queueRun = async (over = {}) => {
    const agent = mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === String(over.agentId || AGENT_ID));
    return (await runs.start(CID, { agent, taskId: TASK_ID, trigger: 'assign', startedBy: ANNA, note: over.note })).run;
};

const take = (runId, computerId, uid = ANNA) => call(ctrl.takeRun, req(uid, { params: { id: String(runId) }, body: { computerId } }));
const state = (runId, body, uid = ANNA) => call(ctrl.runState, req(uid, { params: { id: String(runId) }, body: { computerId: pcA, ...body } }));
const passes = (runId, body = { computerId: pcA }, uid = ANNA) => call(ctrl.runPasses, req(uid, { params: { id: String(runId) }, body }));
const waitingOn = async (computerId) => (await call(ctrl.waitingRuns, req(ANNA, { query: { computerId } }))).body.data.runs;
const switchWriter = (computerId, on) => { mockDb.store[SCHEMA_TYPE.AGENT_COMPUTERS].find((c) => String(c._id) === String(computerId)).agentSwitches = { [AGENT_ID]: on }; };

mockDb.uniqueFromSchema(SCHEMA_TYPE.AGENT_RUNS, require('../utils/mongo-handler/createSchema').agentRunsSchema);

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(async () => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockPosted.length = 0;
    mockRefuse.reason = '';
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: AGENT_ID, name: 'Writer', ownerId: ANNA, runsOn: 'computer', allowedActions: ['task.get', 'task.comment'], projectIds: ['6f0000000000000000000b01'], autonomy: 1 });
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: OTHER_AGENT, name: 'Mia\'s writer', ownerId: MIA, runsOn: 'computer', allowedActions: [] });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: TASK_ID, TaskName: 'Write the intro', TaskKey: 'AH-7', ProjectID: '6f0000000000000000000b01' });
    pcA = await addPc(ANNA, 'install-aaaaaaaaaaaaaaaa', 'DESK-A');
    pcB = await addPc(ANNA, 'install-bbbbbbbbbbbbbbbb', 'LAPTOP-B');
    miaPc = await addPc(MIA, 'install-cccccccccccccccc', 'MIA-PC');
    socketEmitter.emit.mockClear();
});

describe('a new computer run', () => {
    it('tells only the owner\'s PC that a run is waiting', async () => {
        const run = await queueRun();
        expect(notes('run.waiting')).toEqual([expect.objectContaining({ companyId: CID, data: expect.objectContaining({ userId: ANNA, runId: String(run._id), agentId: AGENT_ID }) })]);
    });
});

describe('POST /runs/:id/take', () => {
    it('hands the run to the PC and stamps when', async () => {
        const run = await queueRun();
        const r = await take(run._id, pcA);
        expect(r.code).toBe(200);
        expect(r.body.data).toMatchObject({ taken: true, run: { status: 'running', computerId: pcA, task: { key: 'AH-7', name: 'Write the intro' } } });
        expect(runRows()[0]).toMatchObject({ status: 'running', computerId: pcA, waitReason: null });
        expect(runRows()[0].takenAt).toBeInstanceOf(Date);
        expect(runRows()[0].lastSeenAt).toBeInstanceOf(Date);
    });

    it('has one winner when two PCs take at once; the loser hears which PC won', async () => {
        const run = await queueRun();
        const [a, b] = await Promise.all([take(run._id, pcA), take(run._id, pcB)]);
        const codes = [a.code, b.code].sort();
        expect(codes).toEqual([200, 409]);
        const loser = a.code === 409 ? a : b;
        const winnerName = a.code === 200 ? 'DESK-A' : 'LAPTOP-B';
        expect(loser.body).toMatchObject({ status: false, takenBy: winnerName });
    });

    it('is 200 again for the PC that already took it', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const again = await take(run._id, pcA);
        expect(again.code).toBe(200);
        expect(again.body.data.taken).toBe(false);
    });

    it('is 404 for another person, even with their own PC', async () => {
        const run = await queueRun();
        expect((await take(run._id, miaPc, MIA)).code).toBe(404);
        expect(runRows()[0].status).toBe('queued');
    });

    it('refuses a PC that is not the person\'s own, and one that was removed', async () => {
        const run = await queueRun();
        expect((await take(run._id, miaPc)).code).toBe(404);
        await computers.remove(CID, { id: pcB, caller: { uid: ANNA, privileged: false } });
        expect((await take(run._id, pcB)).code).toBe(410);
        expect((await take(run._id, undefined)).code).toBe(400);
        expect(runRows()[0].status).toBe('queued');
    });

    it('refuses a run that has ended', async () => {
        const run = await queueRun();
        await runs.stop(CID, run._id, ANNA);
        expect((await take(run._id, pcA)).code).toBe(409);
    });

    it('refuses a job of an agent that is off on the PC, and answers the one it already took with why it stands still', async () => {
        const run = await queueRun();
        switchWriter(pcA, false);
        const refused = await take(run._id, pcA);
        expect([refused.code, refused.body.code]).toEqual([403, 'agent_off']);
        expect(runRows()[0]).toMatchObject({ status: 'queued', computerId: null });

        switchWriter(pcA, true);
        expect((await take(run._id, pcA)).body.code).toBeUndefined();
        switchWriter(pcA, false);
        const again = await take(run._id, pcA);
        expect([again.code, again.body.code]).toEqual([200, 'agent_off']);
        expect(again.body.data).toMatchObject({ taken: false, run: { _id: String(run._id), status: 'running', computerId: pcA } });
        expect(runRows()[0]).toMatchObject({ status: 'running', computerId: pcA });
        expect((await take(run._id, pcB)).code).toBe(409);
        switchWriter(pcA, true);
        expect((await take(run._id, pcA)).body.code).toBeUndefined();
    });
});

describe('a second job of an agent on the same task', () => {
    const answerOf = (r) => [r.code, r.body.code, r.body.takenBy];
    const waitsFor = async (run, computerId) => (await waitingOn(computerId)).find((r) => r._id === String(run._id)).waitsFor;
    const jobOnTheServer = () => mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: AGENT_ID, taskId: TASK_ID, status: 'running', runsOn: 'server', startedAt: new Date() });

    it('waits while another PC works on the first, and is taken once that ended', async () => {
        const first = await queueRun();
        await take(first._id, pcA);
        const second = await queueRun();
        expect(String(second._id)).not.toBe(String(first._id));
        const refused = await take(second._id, pcB);
        expect(answerOf(refused)).toEqual([409, 'agent_busy', null]);
        expect(refused.body.statusText).not.toMatch(/team/);
        expect(await waitsFor(second, pcB)).toBe('agent');
        await state(first._id, { state: 'done', result: 'Ready.' });
        expect(await waitsFor(second, pcB)).toBeNull();
        expect((await take(second._id, pcB)).code).toBe(200);
    });

    it('waits for the job the agent still has on the server since before it moved to the PC', async () => {
        const onServer = jobOnTheServer();
        const run = await queueRun();
        expect(answerOf(await take(run._id, pcA))).toEqual([409, 'agent_busy', null]);
        expect(await waitsFor(run, pcA)).toBe('agent');
        onServer.status = 'done';
        expect((await take(run._id, pcA)).code).toBe(200);
    });

    it('is busy, and stays in the queue, when the other job begins in the moment it is taken', async () => {
        const run = await queueRun();
        const crud = mockDb.crud.getMockImplementation();
        mockDb.crud.mockImplementation((companyId, query, method) => {
            if (query.type === SCHEMA_TYPE.AGENT_RUNS && method === 'findOneAndUpdate') jobOnTheServer();
            return crud(companyId, query, method);
        });
        const r = await take(run._id, pcA).finally(() => mockDb.crud.mockImplementation(crud));
        expect(answerOf(r)).toEqual([409, 'agent_busy', null]);
        expect(runRows().find((row) => String(row._id) === String(run._id))).toMatchObject({ status: 'queued', computerId: null });
    });

    it('does not keep an agent on its own from two jobs on two tasks', async () => {
        const first = await queueRun();
        await take(first._id, pcA);
        const other = (await runs.start(CID, { agent: mockDb.store[SCHEMA_TYPE.AGENTS][0], taskId: '6f0000000000000000000702', trigger: 'assign', startedBy: ANNA })).run;
        expect((await take(other._id, pcB)).code).toBe(200);
    });
});

describe('GET /runs/waiting', () => {
    it('lists the person\'s untaken runs oldest first, and this PC\'s own running ones', async () => {
        const first = await queueRun();
        runRows()[0].startedAt = new Date(Date.now() - HOUR);
        mockDb.seed(SCHEMA_TYPE.TASKS, { _id: '6f0000000000000000000702', TaskName: 'Second' });
        const second = (await runs.start(CID, { agent: mockDb.store[SCHEMA_TYPE.AGENTS][0], taskId: '6f0000000000000000000702', trigger: 'assign' })).run;
        const third = (await runs.start(CID, { agent: mockDb.store[SCHEMA_TYPE.AGENTS][0], taskId: '6f0000000000000000000703', trigger: 'assign' })).run;
        await take(third._id, pcB);
        await take(first._id, pcA);
        const mia = (await runs.start(CID, { agent: mockDb.store[SCHEMA_TYPE.AGENTS][1], taskId: TASK_ID, trigger: 'assign' })).run;
        const r = await call(ctrl.waitingRuns, req(ANNA, { query: { computerId: pcA } }));
        expect(r.code).toBe(200);
        expect(r.body.data.runs.map((x) => x._id)).toEqual([String(first._id), String(second._id)]);
        expect(r.body.data.runs.map((x) => x._id)).not.toContain(String(mia._id));
    });

    it('asks for the caller\'s own PC', async () => {
        expect((await call(ctrl.waitingRuns, req(ANNA, { query: { computerId: miaPc } }))).code).toBe(404);
        expect((await call(ctrl.waitingRuns, req(ANNA, { query: {} }))).code).toBe(400);
    });
});

describe('POST /runs/:id/passes', () => {
    it('makes one pass for the lead, bound to the agent and the run, kept only as a hash', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const r = await passes(run._id);
        expect(r.code).toBe(200);
        expect(r.headers['Cache-Control']).toBe('no-store');
        const [pass] = r.body.data.passes;
        expect(r.body.data.passes).toHaveLength(1);
        expect(pass).toMatchObject({ agentId: AGENT_ID, role: 'lead' });
        expect(pass.token).toMatch(/^ahp_/);
        expect(r.body.data.mcpUrl).toMatch(/\/mcp\?companyId=/);
        expect(tokenRows()).toHaveLength(1);
        expect(tokenRows()[0]).toMatchObject({
            kind: 'run_pass', agentId: AGENT_ID, runId: String(run._id), userId: ANNA, active: true,
            allowedActions: ['task.get', 'task.comment'], projectIds: ['6f0000000000000000000b01'], tokenHash: hashToken(pass.token),
        });
        expect(JSON.stringify(tokenRows()[0])).not.toContain(pass.token);
    });

    it('takes back the earlier passes when asked again', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const first = (await passes(run._id)).body.data.passes[0].token;
        const second = (await passes(run._id)).body.data.passes[0].token;
        expect(first).not.toBe(second);
        expect(await apiTokens.verifyToken(CID, first)).toBeNull();
        expect(await apiTokens.verifyToken(CID, second)).toMatchObject({ runId: String(run._id) });
    });

    it('finds the calling PC from its session when it names none', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        expect((await passes(run._id, {})).code).toBe(200);
    });

    it('is refused to another PC, before the run is taken, and to another person', async () => {
        const run = await queueRun();
        expect((await passes(run._id)).code).toBe(409);
        await take(run._id, pcA);
        const other = await passes(run._id, { computerId: pcB });
        expect(other.code).toBe(409);
        expect(other.body.takenBy).toBe('DESK-A');
        expect((await passes(run._id, { computerId: miaPc }, MIA)).code).toBe(404);
        expect(tokenRows()).toHaveLength(0);
    });

    it('is refused once the run has ended', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        await state(run._id, { state: 'failed', reason: 'Claude Code is not signed in.' });
        expect((await passes(run._id)).code).toBe(409);
    });
});

describe('a workspace that switched personal accounts or AI off', () => {
    const { dbCollections } = require('../Config/collections');
    const aiSwitch = require('../Modules/AICore/aiSwitch');
    const setWorkspace = (row) => {
        aiSwitch.forget();
        if (mockDb.store[dbCollections.COMPANIES]) mockDb.store[dbCollections.COMPANIES].length = 0;
        mockDb.seed(dbCollections.COMPANIES, { _id: CID, ...row });
    };
    const waiting = async () => (await call(ctrl.waitingRuns, req(ANNA, { query: { computerId: pcA } }))).body.data;
    afterEach(() => aiSwitch.forget());

    const OFF = [
        ['personal_off', { agentPolicy: { allowedModes: ['workspace', 'local'] } }, /An owner or admin can allow them again/],
        ['ai_off', { aiSwitch: { enabled: false } }, /AI is turned off/],
    ];

    it.each(OFF)('holds a job that already waits (%s), and lets the PC take it once that is allowed again', async (code, row, words) => {
        const run = await queueRun();
        setWorkspace(row);
        const refused = await take(run._id, pcA);
        expect(refused.code).toBe(409);
        expect(refused.body).toMatchObject({ status: false, code });
        expect(refused.body.statusText).toMatch(words);
        expect(runRows()[0]).toMatchObject({ status: 'queued', computerId: null });
        setWorkspace({});
        expect((await take(run._id, pcA)).code).toBe(200);
    });

    it.each(OFF)('tells the PC why its jobs wait (%s), and keeps them in the list', async (code, row) => {
        const run = await queueRun();
        expect(await waiting()).toMatchObject({ held: null, runs: [{ _id: String(run._id) }] });
        setWorkspace(row);
        expect(await waiting()).toMatchObject({ held: code, runs: [{ _id: String(run._id) }] });
    });

    it.each(OFF)('makes no new pass (%s), and leaves the job at work its own', async (code, row) => {
        const run = await queueRun();
        await take(run._id, pcA);
        const { token } = (await passes(run._id)).body.data.passes[0];
        setWorkspace(row);
        const refused = await passes(run._id);
        expect([refused.code, refused.body.code]).toEqual([409, code]);
        expect(tokenRows()).toHaveLength(1);
        expect(await apiTokens.verifyToken(CID, token)).toMatchObject({ runId: String(run._id) });
        expect((await state(run._id, { state: 'done', result: 'Ready.' })).code).toBe(200);
    });
});

describe('what the agent brings to a job on the PC', () => {
    const houseStyle = (over = {}) => ({
        key: 'house-style', name: 'House style', description: 'Writes the way we write.', enabled: true, emits: [], inputs: [], gather: [],
        prompt: { partials: ['in_tool'], instructions: 'Short sentences. No jargon.', output: '{"text":"..."}', template: 'x' }, ...over,
    });
    const writerAs = (over) => Object.assign(mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === AGENT_ID), over);
    const aboutOfLead = async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const { about } = (await passes(run._id)).body.data.passes[0];
        await state(run._id, { state: 'failed', reason: 'The person stopped it.' });
        return about;
    };

    it('carries its description, its role\'s playbook as the company keeps it, and the working words of each skill that can work', async () => {
        const code = require('../Modules/Agents/skills').all().find((skill) => skill.slug === 'pr.summary');
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, houseStyle());
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, houseStyle({ key: 'off-in-library', name: 'Off in library', enabled: false }));
        mockDb.seed(SCHEMA_TYPE.ROLE_PLAYBOOK_OVERRIDES, { key: 'agency/agency-brand-guardian', body: 'Guard the brand our way.' });
        writerAs({
            description: 'Writes the intro.', role: 'agency/agency-brand-guardian',
            skills: [
                { key: 'house-style', name: 'Old name', enabled: true }, { key: code.slug, name: code.name, enabled: true },
                { key: 'switched-off', name: 'Switched off', enabled: false }, { key: 'off-in-library', name: 'Off in library', enabled: true }, { key: 'no-such-skill', name: 'Gone', enabled: true },
            ],
        });
        const about = await aboutOfLead();
        expect(about).toEqual({
            description: 'Writes the intro.',
            role: { name: 'Agency Brand Guardian', playbook: 'Guard the brand our way.' },
            skills: [
                { name: 'House style', description: 'Writes the way we write.', instructions: 'Short sentences. No jargon.' },
                { name: code.name, description: code.description, instructions: expect.stringContaining('HARD RULES') },
            ],
            cut: false,
        });
        expect(about.skills[1].instructions).not.toMatch(/JSON/);
    });

    it('carries a words skill written in the desktop app as it carries any other', async () => {
        const words = require('../Modules/Agents/skills/wordsSkill');
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, words.documentOf('plan-the-week', { name: 'Plan the week', description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week.' }));
        writerAs({ description: 'Plans.', skills: [{ key: 'plan-the-week', name: 'Plan the week', enabled: true }] });
        expect((await aboutOfLead()).skills).toEqual([{ name: 'Plan the week', description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week.' }]);
    });

    it('carries the role\'s own playbook when the company kept it as AlianHub wrote it, and nothing for an agent without a role or skills', async () => {
        writerAs({ role: 'agency/agency-brand-guardian' });
        const playbook = require('../Modules/Agents/rolePlaybooks').find('agency', 'agency-brand-guardian').body;
        expect((await aboutOfLead()).role).toEqual({ name: 'Agency Brand Guardian', playbook });
        writerAs({ role: null, description: '' });
        expect(await aboutOfLead()).toEqual({ description: '', role: null, skills: [], cut: false });
    });

    it('leaves out the words of the role\'s own skill, which are its playbook, so the share is not spent on them twice', async () => {
        const { body } = require('../Modules/Agents/rolePlaybooks').find('agency', 'agency-brand-guardian');
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, houseStyle({ key: 'role.agency-brand-guardian', name: 'Agency Brand Guardian', description: 'Work as the brand guardian.', prompt: { ...houseStyle().prompt, instructions: body } }));
        writerAs({ role: 'agency/agency-brand-guardian', skills: [{ key: 'role.agency-brand-guardian', name: 'Agency Brand Guardian', enabled: true }] });
        const about = await aboutOfLead();
        expect(about.role.playbook).toBe(body);
        expect(about.skills).toEqual([{ name: 'Agency Brand Guardian', description: 'Work as the brand guardian.', instructions: '' }]);
        expect(about.cut).toBe(false);
    });

    it('keeps each agent\'s share to 12,000 characters by cutting the end of the longest texts, and says it did', async () => {
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, houseStyle({ prompt: { ...houseStyle().prompt, instructions: `Rules. ${'b'.repeat(7000)}` } }));
        mockDb.seed(SCHEMA_TYPE.ROLE_PLAYBOOK_OVERRIDES, { key: 'agency/agency-brand-guardian', body: `Playbook. ${'a'.repeat(9000)}` });
        writerAs({ description: 'Writes the intro.', role: 'agency/agency-brand-guardian', skills: [{ key: 'house-style', name: 'House style', enabled: true }] });
        const about = await aboutOfLead();
        const texts = [about.description, about.role.playbook, ...about.skills.flatMap((s) => [s.name, s.description, s.instructions])];
        expect(texts.reduce((sum, text) => sum + text.length, 0)).toBeLessThanOrEqual(12000);
        expect(about.cut).toBe(true);
        expect(about.description).toBe('Writes the intro.');
        expect(about.skills[0]).toEqual(expect.objectContaining({ name: 'House style', description: 'Writes the way we write.' }));
        expect(about.role.playbook.startsWith('Playbook. aaa')).toBe(true);
        expect(about.skills[0].instructions.startsWith('Rules. bbb')).toBe(true);
        expect(about.role.playbook.length).toBe(about.skills[0].instructions.length);
    });
});

describe('the workspace\'s master rules on a job', () => {
    const { dbCollections } = require('../Config/collections');
    const masterRules = require('../Modules/Agents/masterRules');
    const limitsWith = (over) => ({ ...masterRules.limitsOf(null), ...over });
    const setRules = (stored) => mockDb.seed(dbCollections.COMPANIES, { _id: CID, agentPolicy: { masterRules: stored } });
    const writerAs = (over) => Object.assign(mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === AGENT_ID), over);
    const passesOfJob = async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const { data } = (await passes(run._id)).body;
        await state(run._id, { state: 'failed', reason: 'The person stopped it.' });
        return data;
    };

    it('carries no words and leaves every agent its files while the workspace has no rules', async () => {
        const data = await passesOfJob();
        expect(data.rules).toBe('');
        expect(data.passes.map((pass) => pass.files)).toEqual(['self']);
    });

    it('carries the words after the line that puts them first, and the files limit for each agent', async () => {
        setRules({ words: 'Never share client names.', limits: limitsWith({ files: 'never' }) });
        const data = await passesOfJob();
        expect(data.rules).toBe(`${masterRules.FIRST_LINE}\n\nNever share client names.`);
        expect(data.passes[0].files).toBe('never');
    });

    it('keeps the stricter of the agent\'s own choice for files and the workspace\'s limit', async () => {
        writerAs({ actionChoices: { read: 'self', files: 'never', read_apps: 'self', comment: 'ask', draft: 'ask', tasks: 'ask' } });
        expect((await passesOfJob()).passes[0].files).toBe('never');
        writerAs({ actionChoices: { read: 'self', files: 'self', read_apps: 'self', comment: 'ask', draft: 'ask', tasks: 'ask' } });
        setRules({ words: '', limits: limitsWith({ files: 'ask' }) });
        expect((await passesOfJob()).passes[0].files).toBe('ask');
    });

    it('makes no pass when the rules cannot be read', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const reading = jest.spyOn(masterRules, 'read').mockRejectedValueOnce(new Error('down'));
        expect((await passes(run._id)).code).toBe(500);
        reading.mockRestore();
        expect(tokenRows()).toHaveLength(0);
    });
});

describe('fitting texts to a share', () => {
    const { fitTo } = require('../Modules/Agents/agentAbilities');

    it('leaves texts that fit alone, and cuts only the longest ones to one length', () => {
        expect(fitTo(['ab', 'cde'], 5)).toEqual({ texts: ['ab', 'cde'], cut: false });
        expect(fitTo(['ab', 'c'.repeat(10), 'd'.repeat(6)], 12)).toEqual({ texts: ['ab', 'ccccc', 'ddddd'], cut: true });
        expect(fitTo(['x'.repeat(9)], 4)).toEqual({ texts: ['xxxx'], cut: true });
        expect(fitTo([], 4)).toEqual({ texts: [], cut: false });
    });
});

describe('a pass at the door', () => {
    const passFor = async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        return { run, token: (await passes(run._id)).body.data.passes[0].token };
    };

    it('works while its run is open', async () => {
        const { token } = await passFor();
        expect((await apiTokens.resolveToken(CID, token)).token).toMatchObject({ agentId: AGENT_ID });
    });

    it('is refused as soon as its run is done, failed or stopped', async () => {
        for (const end of [
            (run) => state(run._id, { state: 'done', result: 'All written.' }),
            (run) => state(run._id, { state: 'failed', reason: 'It broke.' }),
            (run) => runs.stop(CID, run._id, ANNA),
        ]) {
            // eslint-disable-next-line no-await-in-loop
            const { run, token } = await passFor();
            // eslint-disable-next-line no-await-in-loop
            await end(run);
            // eslint-disable-next-line no-await-in-loop
            expect((await apiTokens.resolveToken(CID, token)).token).toBeNull();
            runRows().length = 0;
        }
    });

    it('is refused when the run ended by a path that did not take it back, with the reason', async () => {
        const { run, token } = await passFor();
        runRows().find((r) => String(r._id) === String(run._id)).status = 'stopped';
        expect(await apiTokens.resolveToken(CID, token)).toEqual({ token: null, refusal: 'This pass belongs to an agent run that has ended.' });
    });

    it('is refused when its agent is no longer the run\'s agent', async () => {
        const { run, token } = await passFor();
        runRows().find((r) => String(r._id) === String(run._id)).agentId = OTHER_AGENT;
        expect((await apiTokens.resolveToken(CID, token)).token).toBeNull();
    });

    it.each([
        ['paused', { paused: true }, /is paused/],
        ['deleted', { deletedStatusKey: 1 }, /was deleted/],
        ['waiting for approval', { approval: { state: 'pending' } }, /not approved/],
        ['refused approval', { approval: { state: 'declined' } }, /not approved/],
    ])('is refused while its agent is %s, and told why', async (_how, change, words) => {
        const { token } = await passFor();
        const agent = mockDb.store[SCHEMA_TYPE.AGENTS].find((row) => String(row._id) === AGENT_ID);
        const before = { ...agent };
        Object.assign(agent, change);
        expect(await apiTokens.resolveToken(CID, token)).toEqual({ token: null, refusal: expect.stringMatching(words) });
        Object.keys(change).forEach((key) => { agent[key] = before[key]; });
        expect((await apiTokens.resolveToken(CID, token)).token).toMatchObject({ agentId: AGENT_ID });
    });

    it('reaches the projects, actions and apps its agent is given now', async () => {
        const { token } = await passFor();
        const reached = async () => {
            const { projectIds, allowedActions, grants } = (await apiTokens.resolveToken(CID, token)).token;
            return { projectIds, allowedActions, grants };
        };
        expect(await reached()).toEqual({ projectIds: ['6f0000000000000000000b01'], allowedActions: ['task.get', 'task.comment'], grants: [] });
        Object.assign(mockDb.store[SCHEMA_TYPE.AGENTS].find((row) => String(row._id) === AGENT_ID), {
            projectIds: ['6f0000000000000000000b02'], allowedActions: ['task.get'], connectors: [{ provider: 'notes', tools: ['notes.search'] }],
        });
        expect(await reached()).toEqual({ projectIds: ['6f0000000000000000000b02'], allowedActions: ['task.get'], grants: ['connectors:read', 'connectors:write'] });
    });

    it('stays out of the person\'s token list', async () => {
        await passFor();
        mockDb.seed(SCHEMA_TYPE.API_TOKENS, { name: 'My script', userId: ANNA, tokenHash: 'x', prefix: 'ahp_1234', active: true, kind: 'personal' });
        const r = await call(apiTokens.listTokens, req(ANNA));
        expect(r.body.data.map((t) => t.name)).toEqual(['My script']);
    });
});

describe('POST /runs/:id/state', () => {
    const taken = async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        return run;
    };

    beforeEach(() => {
        mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === AGENT_ID).actionChoices = { ...actionChoices.startingChoices(), comment: 'self' };
    });

    it('working stamps lastSeenAt and clears the wait', async () => {
        const run = await taken();
        await state(run._id, { state: 'resting', reason: 'plan_limit', resumeAt: '2026-12-22T03:00:00Z' });
        expect(runRows()[0]).toMatchObject({ status: 'running', waitReason: 'plan_limit', resumeAt: new Date('2026-12-22T03:00:00Z') });
        const before = runRows()[0].lastSeenAt;
        await new Promise((r) => setTimeout(r, 5));
        const r = await state(run._id, { state: 'working' });
        expect(r.code).toBe(200);
        expect(runRows()[0]).toMatchObject({ status: 'running', waitReason: null, resumeAt: null });
        expect(runRows()[0].lastSeenAt.getTime()).toBeGreaterThan(before.getTime());
    });

    it('resting needs a known reason and a real date', async () => {
        const run = await taken();
        expect((await state(run._id, { state: 'resting', reason: 'bored' })).code).toBe(400);
        expect((await state(run._id, { state: 'resting', reason: 'asleep', resumeAt: 'soon' })).code).toBe(400);
        for (const reason of computerRuns.WAIT_REASONS) {
            // eslint-disable-next-line no-await-in-loop
            expect((await state(run._id, { state: 'resting', reason })).code).toBe(200);
        }
        expect((await state(run._id, { state: 'paused' })).code).toBe(400);
    });

    it('done finishes the run and posts the result once, as the agent', async () => {
        const run = await taken();
        await passes(run._id);
        const r = await state(run._id, { state: 'done', result: 'The intro is written.\nSee the doc.' });
        expect(r.code).toBe(200);
        expect(r.body.data.comment).toMatchObject({ posted: true });
        expect(runRows()[0]).toMatchObject({ status: 'done', result: 'The intro is written.\nSee the doc.', commentId: '6f00000000000000000c01' });
        expect(runRows()[0].finishedAt).toBeInstanceOf(Date);
        expect(mockPosted).toHaveLength(1);
        expect(mockPosted[0]).toMatchObject({
            companyId: CID, action: 'task.comment', params: { taskId: TASK_ID }, allowedActions: ['task.get', 'task.comment'],
            actor: { kind: 'agent', userId: ANNA, agentId: AGENT_ID, runId: String(run._id) },
        });
        expect(tokenRows().every((t) => t.active === false)).toBe(true);

        const again = await state(run._id, { state: 'done', result: 'A different answer' });
        expect(again.code).toBe(200);
        expect(again.body.data).toMatchObject({ repeated: true, run: { result: 'The intro is written.\nSee the doc.' } });
        expect(mockPosted).toHaveLength(1);
    });

    it('posts once when two done reports race, and asks the one that came second to report again', async () => {
        const run = await taken();
        const both = await Promise.all([state(run._id, { state: 'done', result: 'One' }), state(run._id, { state: 'done', result: 'Two' })]);
        expect(both.map((r) => r.code).sort()).toEqual([200, 503]);
        expect(await state(run._id, { state: 'done', result: 'Two' })).toMatchObject({ code: 200, body: { data: { repeated: true } } });
        expect(mockPosted).toHaveLength(1);
    });

    it('done still finishes when the comment is refused, and says why', async () => {
        const run = await taken();
        mockRefuse.reason = 'An agent is not allowed to do this.';
        const r = await state(run._id, { state: 'done', result: 'Text' });
        expect(r.body.data.comment).toEqual({ posted: false, reason: 'An agent is not allowed to do this.' });
        expect(runRows()[0].status).toBe('done');
    });

    it('done needs the text of the answer', async () => {
        const run = await taken();
        expect((await state(run._id, { state: 'done', result: '   ' })).code).toBe(400);
        expect(runRows()[0].status).toBe('running');
    });

    it('failed finishes as failed with the plain words, and takes the passes back', async () => {
        const run = await taken();
        await passes(run._id);
        const r = await state(run._id, { state: 'failed', reason: 'Your Claude plan does not include Claude Code.' });
        expect(r.code).toBe(200);
        expect(runRows()[0]).toMatchObject({ status: 'failed', outcome: 'Your Claude plan does not include Claude Code.' });
        expect(tokenRows()[0].active).toBe(false);
        expect((await state(run._id, { state: 'failed', reason: 'again' })).code).toBe(200);
        expect((await state(run._id, { state: 'done', result: 'late' })).code).toBe(409);
        expect((await state(run._id, { state: 'failed' })).code).toBe(200);
    });

    it('is refused from another PC and for another person', async () => {
        const run = await taken();
        expect((await state(run._id, { state: 'working', computerId: pcB })).code).toBe(409);
        expect((await state(run._id, { state: 'working', computerId: miaPc }, MIA)).code).toBe(404);
    });

    it('working on a stopped run answers 409', async () => {
        const run = await taken();
        await runs.stop(CID, run._id, ANNA);
        expect((await state(run._id, { state: 'working' })).code).toBe(409);
    });
});

describe('an answer that was not on its task yet when the server stopped', () => {
    const MINUTE = 60 * 1000;
    const WORDS = 'The intro is written & it\'s in <h1>.';
    const COMMENT = '6f0000000000000000000cff';
    const report = (run) => state(run._id, { state: 'done', result: WORDS });

    beforeEach(() => {
        mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === AGENT_ID).actionChoices = { ...actionChoices.startingChoices(), comment: 'self' };
    });

    /* The job as the server left it, `ago` before now: ended, with its answer not posted. */
    const endedOnly = async (ago = 10 * MINUTE) => {
        const run = await queueRun();
        await take(run._id, pcA);
        const at = new Date(Date.now() - ago);
        Object.assign(runRows()[0], { status: 'done', result: WORDS, finishedAt: at, postingAt: at });
        return run;
    };

    it('is posted when the computer reports it again, and only once', async () => {
        const run = await endedOnly();
        const again = await report(run);
        expect(again.code).toBe(200);
        expect(again.body.data).toMatchObject({ repeated: true, comment: { posted: true } });
        expect(mockPosted.map(({ action, params }) => ({ action, params }))).toEqual([{ action: 'task.comment', params: { taskId: TASK_ID, body: escapeCommentText(WORDS) } }]);
        expect(runRows()[0]).toMatchObject({ status: 'done', commentId: '6f00000000000000000c01' });

        expect((await report(run)).code).toBe(200);
        expect(mockPosted).toHaveLength(1);
    });

    it('is posted once when two reports of it come at the same moment', async () => {
        const run = await endedOnly();
        const both = await Promise.all([report(run), report(run)]);
        expect(both.map((r) => r.code).sort()).toEqual([200, 503]);
        expect((await report(run)).code).toBe(200);
        expect(mockPosted).toHaveLength(1);
    });

    it('is left to a call that may still be posting it, and the computer is asked to report again', async () => {
        const run = await endedOnly(MINUTE);
        const r = await report(run);
        expect(r).toMatchObject({ code: 503, body: { status: false, statusText: expect.stringMatching(/report it again/) } });
        expect(mockPosted).toEqual([]);
    });

    it('is not posted again when its comment is there and only the job does not know it', async () => {
        const run = await endedOnly();
        mockDb.seed(SCHEMA_TYPE.COMMENTS, { _id: COMMENT, taskId: TASK_ID, runId: String(run._id), message: escapeCommentText(WORDS) });
        expect((await report(run)).body.data.comment).toEqual({ posted: true, commentId: COMMENT });
        expect(mockPosted).toEqual([]);
        expect(runRows()[0].commentId).toBe(COMMENT);
    });

    it('can be sent again at once after it was refused, and no longer says so once it is posted', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        mockRefuse.reason = 'An agent is not allowed to do this.';
        await report(run);
        expect(runRows()[0].error).toMatch(/was not posted/);
        mockRefuse.reason = '';
        expect((await report(run)).body.data.comment).toMatchObject({ posted: true });
        expect(mockPosted).toHaveLength(1);
        expect(runRows()[0]).toMatchObject({ commentId: '6f00000000000000000c01', error: null });
    });
});

describe('a person stops a computer run', () => {
    it('tells the owner\'s PC and takes its passes back', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        await passes(run._id);
        socketEmitter.emit.mockClear();
        await runs.stop(CID, run._id, ANNA);
        expect(notes('run.stop')).toEqual([expect.objectContaining({ data: expect.objectContaining({ userId: ANNA, runId: String(run._id), computerId: pcA }) })]);
        expect(tokenRows()[0].active).toBe(false);
    });
});

describe('the sign of life', () => {
    it('stamps lastSeenAt on this PC\'s running runs only, and lifts an offline wait', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        runRows()[0].waitReason = 'offline';
        runRows()[0].offlineToldAt = new Date();
        const later = new Date(Date.now() + HOUR);
        await computers.alive(CID, { ownerId: ANNA, id: pcA, now: later });
        expect(runRows()[0]).toMatchObject({ lastSeenAt: later, waitReason: null, offlineToldAt: null });
        await computers.alive(CID, { ownerId: ANNA, id: pcB, now: new Date(later.getTime() + HOUR) });
        expect(runRows()[0].lastSeenAt).toEqual(later);
    });
});

describe('the 24 h sweep', () => {
    it('marks a run whose PC has been silent a day as offline and tells the owner once; it does not fail it', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const now = new Date(runRows()[0].lastSeenAt.getTime() + 24 * HOUR + 1000);
        expect(await computerRuns.markSilent(CID, new Date(now.getTime() - 2 * HOUR))).toEqual({ marked: 0 });
        expect(await computerRuns.markSilent(CID, now)).toEqual({ marked: 1 });
        expect(runRows()[0]).toMatchObject({ status: 'running', waitReason: 'offline' });
        expect(handleNotificationtFun).toHaveBeenCalledTimes(1);
        expect(handleNotificationtFun.mock.calls[0][0].body).toMatchObject({ assigneeUsers: [ANNA], taskId: TASK_ID });
        expect(await computerRuns.markSilent(CID, new Date(now.getTime() + 5 * HOUR))).toEqual({ marked: 0 });
        expect(handleNotificationtFun).toHaveBeenCalledTimes(1);
    });

    it('leaves server runs and queued runs alone, and the boot reaper leaves computer runs alone', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        runRows()[0].lastSeenAt = new Date(Date.now() - 48 * HOUR);
        mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: AGENT_ID, status: 'running', lastSeenAt: new Date(0) });
        expect(await runs.reapStale(CID)).toEqual({ reaped: 1 });
        expect(runRows()[0].status).toBe('running');
        expect(await computerRuns.markSilent(CID)).toEqual({ marked: 1 });
        expect(runRows()[1].waitReason).toBeUndefined();
    });
});

describe('PATCH /computers/:id', () => {
    const rename = (id, name, uid = ANNA) => call(ctrl.renameComputer, req(uid, { params: { id }, body: { name } }));

    it('renames the PC, trimmed', async () => {
        const r = await rename(pcA, '  Studio PC  ');
        expect(r.code).toBe(200);
        expect(r.body.data.computer.name).toBe('Studio PC');
        expect(mockDb.store[SCHEMA_TYPE.AGENT_COMPUTERS].find((c) => String(c._id) === pcA).name).toBe('Studio PC');
    });

    it('takes 1 to 60 characters', async () => {
        expect((await rename(pcA, 'x'.repeat(60))).code).toBe(200);
        expect((await rename(pcA, 'x'.repeat(61))).code).toBe(400);
        expect((await rename(pcA, '   ')).code).toBe(400);
        expect((await rename(pcA, 42)).code).toBe(400);
    });

    it('is 404 for someone else\'s PC and 410 for a removed one', async () => {
        expect((await rename(pcA, 'Mine now', MIA)).code).toBe(404);
        await computers.remove(CID, { id: pcB, caller: { uid: ANNA, privileged: false } });
        expect((await rename(pcB, 'Back')).code).toBe(410);
    });
});

describe('removing a PC', () => {
    it('tells its owner\'s PC it was removed', async () => {
        await computers.remove(CID, { id: pcA, caller: { uid: ANNA, privileged: false } });
        expect(notes('computer.removed')).toEqual([expect.objectContaining({ data: expect.objectContaining({ userId: ANNA, computerId: pcA }) })]);
    });

    it('stops the job it was working on, and the job\'s pass is refused from then on', async () => {
        const run = await queueRun();
        await take(run._id, pcA);
        const [{ token }] = (await passes(run._id)).body.data.passes;
        expect((await apiTokens.resolveToken(CID, token)).token).toBeTruthy();

        const out = await computers.remove(CID, { id: pcA, caller: { uid: ANNA, privileged: false } });

        expect(out.stoppedRunIds).toEqual([String(run._id)]);
        expect(runRows()[0]).toMatchObject({ status: 'stopped', outcome: computers.REMOVED_OUTCOME });
        expect(runRows()[0].finishedAt).toBeInstanceOf(Date);
        expect(tokenRows().filter((row) => row.active)).toEqual([]);
        expect((await apiTokens.resolveToken(CID, token)).token).toBeNull();
    });

    it('leaves a job on another PC of the same person running', async () => {
        const run = await queueRun();
        await take(run._id, pcB);
        const out = await computers.remove(CID, { id: pcA, caller: { uid: ANNA, privileged: false } });
        expect(out).toMatchObject({ stoppedRunIds: [], skippedRunIds: [] });
        expect(runRows()[0]).toMatchObject({ status: 'running', computerId: pcB });
    });
});

describe('the socket notes', () => {
    const socketsOf = (uids) => uids.map((uid) => ({ socket: { identity: { uid }, emit: jest.fn() } }));

    it('go to the owner\'s sockets only, never the workspace room', async () => {
        mockRoom.entries = socketsOf([ANNA, MIA]);
        for (const [kind, data] of [['run.waiting', { runId: 'r1', agentId: 'a1' }], ['run.stop', { runId: 'r1', computerId: 'p1' }], ['computer.removed', { computerId: 'p1' }]]) {
            relay({ companyId: CID, data: { kind, userId: ANNA, ...data } });
        }
        const [anna, mia] = mockRoom.entries;
        expect(anna.socket.emit.mock.calls.map(([event, body]) => [event, body.kind])).toEqual([
            ['agentsChanged', 'run.waiting'], ['agentsChanged', 'run.stop'], ['agentsChanged', 'computer.removed'],
        ]);
        expect(anna.socket.emit.mock.calls[0][1]).toEqual({ kind: 'run.waiting', companyId: CID, runId: 'r1', agentId: 'a1' });
        expect(mia.socket.emit).not.toHaveBeenCalled();
    });
});

describe('the activity row', () => {
    it('keeps the tool, agent, run and PC of a pass\'s call', async () => {
        apiTokens.logTokenActivity(CID, '6f0000000000000000000101', { method: 'POST', path: '/mcp', statusCode: 200, durationMs: 0, ip: '1.1.1.1', tool: 'task.get', agentId: AGENT_ID, runId: 'r1', computerId: pcA });
        await new Promise((r) => setImmediate(r));
        expect(mockDb.store[SCHEMA_TYPE.API_ACTIVITY_LOGS][0]).toMatchObject({ tokenId: '6f0000000000000000000101', path: '/mcp', tool: 'task.get', agentId: AGENT_ID, runId: 'r1', computerId: pcA });
    });
});
