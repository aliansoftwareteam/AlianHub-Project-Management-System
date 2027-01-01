/* AlianHub Agents, server half: teams of a lead and helpers on the owner's PC, the suggestion
 * that saves nothing, a team's job as one run with a pass per agent, and jobs that wait. */
process.env.STORAGE_TYPE = 'server';
jest.setTimeout(30000);
const mongoose = require('mongoose');
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
jest.mock('../common-storage/common-server.js', () => ({ handleStoredFileCopy: jest.fn(), handleTaskAttachmentsDuplicateFunctionality: jest.fn() }));
jest.mock('../Modules/AICore/aiSwitch', () => ({ AI_OFF: 'ai_off', allowed: jest.fn(async () => true), assertAllowed: jest.fn(async () => {}), isAiOff: () => false }));
jest.mock('../Modules/AICore/usage', () => ({ checkConfiguredModelPriced: () => ({ ok: false, reason: 'No priced model.' }), summarize: jest.fn(() => ({ costUsd: 0, totalTokens: 0, model: 'm' })) }));
jest.mock('../Modules/Agents/budget', () => ({ check: jest.fn(async () => ({ ok: false, reason: 'No budget.' })), alertIfCrossed: jest.fn(async () => null) }));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => ({ status: true })) }));
jest.mock('../Modules/Inbox/helpers/workspaceNotice', () => ({ ownersAndAdmins: jest.fn(async () => []), sendNotice: jest.fn(async () => null) }));
jest.mock('../Modules/Knowledge/ingest/events', () => ({ publishCommentChanged: jest.fn(), publishGuideSaved: jest.fn() }));
jest.mock('../Modules/Agents/engine/graph', () => ({ runGraph: jest.fn(async () => ({ status: 'done' })) }));
const mockRoom = { entries: [] };
jest.mock('../socket/roomAccess', () => ({ toCompanyRoom: (companyId, send, only = () => true) => Promise.all(mockRoom.entries.filter((e) => only(e.socket.identity)).map(send)) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { dbCollections } = require('../Config/collections');
const { AI_RIGHT } = require('../Config/aiRights');
const createSchema = require('../utils/mongo-handler/createSchema');
const { schema } = require('../utils/mongo-handler/schema');
const { checkType, tableType } = jest.requireActual('../utils/mongo-handler/mongoQueries');
const { buildContext, listMigrations } = require('../migrations');
const socketEmitter = require('../event/socketEventEmitter');
const world = require('./fixtures/accessWorld');
const expressRequest = require('./fixtures/expressRequest');
const registry = require('../Modules/Agents/registry');
const actionChoices = require('../Modules/Agents/actionChoices');
const runStart = require('../Modules/Agents/runStart');
const computers = require('../Modules/Agents/computers');
const computerRuns = require('../Modules/Agents/computerRuns');
const agentsCtrl = require('../Modules/Agents/controller');
const teamsCtrl = require('../Modules/Agents/teamsController');
const computersCtrl = require('../Modules/Agents/computersController');
const apiTokens = require('../Modules/ApiTokens/controller');
const { relay } = require('../socket/controller/agentSocket');

const { CID, OWNER, INSIDER, OUTSIDER, P_OPEN, T_OPEN, settle } = world;
const { seed, rows } = world.create(mockDb);

const LEAD = '6f0000000000000000000e01';
const WRITER = '6f0000000000000000000e02';
const CHECKER = '6f0000000000000000000e03';
const RESEARCHER = '6f0000000000000000000e04';
const SERVER_AGENT = '6f0000000000000000000e05';
const MIAS = '6f0000000000000000000e06';
const SPARE = '6f0000000000000000000e07';

const respond = () => {
    const r = { code: 200, body: null, headers: {} };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    r.json = r.send;
    r.set = (k, v) => { r.headers[k] = v; return r; };
    return r;
};
const call = async (handler, uid, over = {}) => {
    const r = respond();
    await handler(expressRequest({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, uid, ...over }), r);
    await settle();
    return r;
};
const teamRows = () => rows(SCHEMA_TYPE.AGENT_TEAMS);
const agentRows = () => rows(SCHEMA_TYPE.AGENTS);
const runRows = () => rows(SCHEMA_TYPE.AGENT_RUNS);
const notes = (kind) => socketEmitter.emit.mock.calls.map(([, change]) => change).filter((c) => c && c.data && c.data.kind === kind);

const makeTeam = (uid, body) => call(teamsCtrl.createTeam, uid, { body });
const team = async (body = {}, uid = INSIDER) => (await makeTeam(uid, { name: 'Blog team', leadId: LEAD, helperIds: [WRITER, CHECKER], ...body })).body.data.team;
const job = (teamId, body = { text: 'Write the launch post' }, uid = INSIDER) => call(teamsCtrl.teamJob, uid, { params: { id: teamId }, body });
const take = (runId, computerId) => call(computersCtrl.takeRun, INSIDER, { params: { id: String(runId) }, body: { computerId } });
const passes = (runId, computerId) => call(computersCtrl.runPasses, INSIDER, { params: { id: String(runId) }, body: { computerId } });
const setState = (runId, computerId, body) => call(computersCtrl.runState, INSIDER, { params: { id: String(runId) }, body: { computerId, ...body } });
const waiting = (computerId) => call(computersCtrl.waitingRuns, INSIDER, { query: { computerId } });

let pc;

beforeAll(() => require('../Modules/AICore/persistence').useInMemory());

beforeEach(async () => {
    jest.clearAllMocks();
    seed();
    rows(SCHEMA_TYPE.RULES).filter((rule) => rule.key === AI_RIGHT.AGENTS).forEach((rule) => { rule.roles = [{ key: 3, permission: true }]; });
    const agent = (_id, name, over = {}) => mockDb.seed(SCHEMA_TYPE.AGENTS, {
        _id, name, autonomy: 1, allowedActions: ['task.get'], account: 'workspace', spendCapUsd: 10, paused: false, deletedStatusKey: 0, projectIds: [],
        skills: [], ownerId: INSIDER, runsOn: 'computer', visibility: 'private', ...over,
    });
    agent(LEAD, 'Lead', { description: 'Plans the work', allowedActions: ['task.get', 'task.comment'] });
    agent(WRITER, 'Writer', { description: 'Writes blog posts' });
    agent(CHECKER, 'Checker', { description: 'Reviews the text' });
    agent(RESEARCHER, 'Scout', { description: 'Does research' });
    agent(SPARE, 'Spare');
    agent(SERVER_AGENT, 'Server helper', { runsOn: 'server' });
    agent(MIAS, 'Mia\'s writer', { ownerId: OUTSIDER });
    pc = String((await computers.register(CID, { ownerId: INSIDER, installId: 'install-team-aaaaaaaa', name: 'DESK-I' })).computer._id);
    socketEmitter.emit.mockClear();
});

describe('the agent teams collection', () => {
    test('is registered everywhere collections are registered', () => {
        expect(SCHEMA_TYPE.AGENT_TEAMS).toBe('agent_teams');
        expect(dbCollections.AGENT_TEAMS).toBe('agent_teams');
        expect(checkType(SCHEMA_TYPE.AGENT_TEAMS)).toBe(createSchema.agentTeamsSchema);
        expect(tableType(SCHEMA_TYPE.AGENT_TEAMS)).toBe('agent_teams');
        expect(createSchema.agentTeamsSchema).toBeInstanceOf(mongoose.Schema);
        expect(Object.keys(schema.agentTeams)).toEqual(expect.arrayContaining(['ownerId', 'name', 'leadId', 'helperIds', 'folderName', 'visibility', 'deletedAt']));
        expect(Object.keys(schema.agentRuns)).toEqual(expect.arrayContaining(['teamId', 'helperIds']));
        expect(createSchema.agentTeamsSchema.indexes().map(([key]) => key)).toEqual(expect.arrayContaining([{ ownerId: 1, deletedAt: 1, createdAt: 1 }, { leadId: 1, deletedAt: 1 }, { helperIds: 1, deletedAt: 1 }]));
    });

    test('migration 096 is listed after 095, builds the indexes in every workspace and fails loudly without them', async () => {
        const migration = require('../migrations/096-agent-teams');
        const ids = listMigrations().map((m) => m.id);
        expect(ids.indexOf('096-agent-teams')).toBeGreaterThan(ids.indexOf('095-agent-computers'));
        const tenants = (built) => ({
            crud: async (companyId, q, method) => (method === 'listIndexes' ? built : undefined),
        });
        const logger = { info: jest.fn(), error: jest.fn() };
        const built = createSchema.agentTeamsSchema.indexes().map(([key], n) => ({ name: `i${n}`, key }));
        const ctx = (db) => buildContext({ MongoDbCrudOpration: db.crud, SCHEMA_TYPE, logger, listCompanies: async () => [{ _id: 'c1' }, { _id: 'c2' }] });
        await migration.up(ctx(tenants(built)));
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('096 c2'));
        await expect(migration.indexCompany(ctx(tenants([])), 'c1')).rejects.toThrow(/agent_teams indexes missing/);
    });
});

describe('POST /teams', () => {
    it('saves a lead and helpers in order for the person, and tells only their sockets', async () => {
        const r = await makeTeam(INSIDER, { name: '  Blog   team ', leadId: LEAD, helperIds: [CHECKER, WRITER] });
        expect(r.code).toBe(200);
        expect(r.body.data.team).toMatchObject({
            name: 'Blog team', ownerId: INSIDER, leadId: LEAD, helperIds: [CHECKER, WRITER], folderName: 'blog-team', visibility: 'owner', waitingForAdmin: false, openJobs: 0,
            agents: [{ _id: LEAD, role: 'lead', name: 'Lead', heldBack: null }, { _id: CHECKER, role: 'helper' }, { _id: WRITER, role: 'helper' }],
        });
        expect(notes('teams.changed')).toEqual([expect.objectContaining({ data: expect.objectContaining({ userId: INSIDER, teamId: r.body.data.team._id }) })]);
    });

    it('lets an agent be in more than one team', async () => {
        await team();
        expect((await makeTeam(INSIDER, { name: 'Research team', leadId: RESEARCHER, helperIds: [WRITER] })).code).toBe(200);
        expect(teamRows()).toHaveLength(2);
    });

    it.each([
        ['no name', { name: ' ' }, 'name'],
        ['no lead', { leadId: '' }, 'lead'],
        ['no helper', { helperIds: [] }, 'helpers'],
        ['six helpers', { helperIds: [WRITER, CHECKER, RESEARCHER, SPARE, '6f0000000000000000000e08', '6f0000000000000000000e09'] }, 'helpers'],
        ['a helper twice', { helperIds: [WRITER, WRITER] }, 'helpers'],
        ['the lead as a helper', { helperIds: [LEAD] }, 'helpers'],
        ['an agent that runs on the server', { helperIds: [SERVER_AGENT] }, 'member'],
        ['someone else\'s private agent', { helperIds: [MIAS] }, 'member'],
        ['an agent that does not exist', { helperIds: ['6f0000000000000000000eff'] }, 'member'],
        ['a bad folder name', { folderName: 'a/b' }, 'folder'],
        ['a new agent newAgents does not describe', { helperIds: ['new:writer'] }, 'new_ref'],
    ])('refuses %s', async (what, over, code) => {
        const r = await makeTeam(INSIDER, { name: 'Blog team', leadId: LEAD, helperIds: [WRITER], ...over });
        expect(r.code).toBe(400);
        expect(r.body).toMatchObject({ status: false, code });
        expect(teamRows()).toHaveLength(0);
    });

    it('takes an agent someone else shared as a helper, but not as the lead', async () => {
        agentRows().find((a) => String(a._id) === MIAS).visibility = 'everyone';
        const r = await makeTeam(INSIDER, { name: 'Blog team', leadId: MIAS, helperIds: [WRITER] });
        expect(r.code).toBe(400);
        expect(r.body).toMatchObject({ status: false, code: 'lead', agentId: MIAS });
        const t = await team({ helperIds: [MIAS] });
        expect((await call(teamsCtrl.updateTeam, INSIDER, { params: { id: t._id }, body: { leadId: MIAS, helperIds: [WRITER] } })).body).toMatchObject({ status: false, code: 'lead' });
    });

    it('refuses a deleted agent', async () => {
        agentRows().find((a) => String(a._id) === WRITER).deletedStatusKey = 1;
        expect((await makeTeam(INSIDER, { name: 'Blog team', leadId: LEAD, helperIds: [WRITER] })).body).toMatchObject({ code: 'member', agentId: WRITER });
    });
});

describe('GET, PUT and DELETE /teams', () => {
    it('lists only the person\'s own teams, oldest first, and leaves a removed one out', async () => {
        const first = await team();
        await team({ name: 'Second' });
        await makeTeam(OUTSIDER, { name: 'Mia\'s', leadId: MIAS, helperIds: [WRITER] });
        const list = await call(teamsCtrl.listTeams, INSIDER);
        expect(list.body.data.teams.map((t) => t.name)).toEqual(['Blog team', 'Second']);
        const gone = await call(teamsCtrl.removeTeam, INSIDER, { params: { id: first._id } });
        expect(gone.body.data).toMatchObject({ teamId: first._id });
        expect(teamRows().find((t) => String(t._id) === first._id).deletedAt).toBeInstanceOf(Date);
        expect((await call(teamsCtrl.listTeams, INSIDER)).body.data.teams.map((t) => t.name)).toEqual(['Second']);
    });

    it('changes the name, the helpers and the folder, and checks them as a new team is checked', async () => {
        const t = await team();
        const r = await call(teamsCtrl.updateTeam, INSIDER, { params: { id: t._id }, body: { name: 'Renamed', helperIds: [RESEARCHER], folderName: 'posts' } });
        expect(r.body.data.team).toMatchObject({ name: 'Renamed', leadId: LEAD, helperIds: [RESEARCHER], folderName: 'posts' });
        expect((await call(teamsCtrl.updateTeam, INSIDER, { params: { id: t._id }, body: { helperIds: [LEAD] } })).code).toBe(400);
        expect((await call(teamsCtrl.updateTeam, INSIDER, { params: { id: t._id }, body: {} })).body).toMatchObject({ code: 'nothing' });
    });

    it('answers another person\'s team as not found', async () => {
        const t = await team();
        expect((await call(teamsCtrl.updateTeam, OUTSIDER, { params: { id: t._id }, body: { name: 'Mine now' } })).code).toBe(404);
        expect((await call(teamsCtrl.removeTeam, OUTSIDER, { params: { id: t._id } })).code).toBe(404);
        expect((await job(t._id, { text: 'Do it' }, OUTSIDER)).code).toBe(404);
        expect(teamRows()[0]).toMatchObject({ name: 'Blog team' });
        expect(teamRows()[0].deletedAt).toBeUndefined();
    });
});

describe('each team\'s last job, for AlianHub\'s web', () => {
    const runRow = (id) => runRows().find((r) => String(r._id) === String(id));

    it('gives each team its newest job, with its task, and none to a team that never worked', async () => {
        const blog = await team();
        await team({ name: 'Quiet', leadId: RESEARCHER, helperIds: [WRITER] });
        const older = (await job(blog._id, { text: 'Write the launch post' })).body.data.run;
        const newer = (await job(blog._id, { text: 'Check the launch post', taskId: T_OPEN })).body.data.run;
        runRow(older._id).startedAt = new Date('2026-12-01T09:00:00Z');
        runRow(newer._id).startedAt = new Date('2026-12-02T09:00:00Z');
        const listed = (await call(teamsCtrl.listTeams, INSIDER)).body.data.teams;
        expect(listed.map((t) => [t.name, t.lastJob && t.lastJob._id])).toEqual([['Blog team', newer._id], ['Quiet', null]]);
        expect(listed[0].lastJob).toEqual({
            _id: newer._id, status: 'queued', note: 'Check the launch post',
            task: { _id: T_OPEN, key: 'OPE-1', name: 'Open task' }, at: new Date('2026-12-02T09:00:00Z'),
        });
    });

    it('shows when a finished job ended, and keeps a long note short', async () => {
        const blog = await team();
        const long = 'Write '.repeat(60).trim();
        const run = (await job(blog._id, { text: long })).body.data.run;
        await take(run._id, pc);
        await setState(run._id, pc, { state: 'done', result: 'Posted.' });
        const { lastJob } = (await call(teamsCtrl.listTeams, INSIDER)).body.data.teams[0];
        expect(lastJob).toMatchObject({ _id: run._id, status: 'done', task: null });
        expect(lastJob.note).toBe(long.slice(0, 200));
        expect(lastJob.at).toEqual(runRow(run._id).finishedAt);
        expect(lastJob.at).toBeInstanceOf(Date);
    });

    it('still lists the teams when their jobs cannot be read', async () => {
        await team();
        const crud = mockDb.crud.getMockImplementation();
        mockDb.crud.mockImplementation((companyId, q, method) => (method === 'aggregate' && q.type === SCHEMA_TYPE.AGENT_RUNS ? Promise.reject(new Error('down')) : crud(companyId, q, method)));
        try {
            const listed = (await call(teamsCtrl.listTeams, INSIDER)).body.data.teams;
            expect(listed.map((t) => [t.name, t.lastJob])).toEqual([['Blog team', null]]);
        } finally {
            mockDb.crud.mockImplementation(crud);
        }
    });
});

describe('what a team can do', () => {
    const update = (id, body) => call(teamsCtrl.updateTeam, INSIDER, { params: { id }, body });

    it('keeps an optional description of up to 500 characters, given when the team is made and changed later', async () => {
        const made = await makeTeam(INSIDER, { name: 'Blog team', description: '  Writes our launch posts.  ', leadId: LEAD, helperIds: [WRITER] });
        expect(made.body.data.team.description).toBe('Writes our launch posts.');
        const { _id: id } = made.body.data.team;
        expect((await update(id, { description: 'Writes posts and checks them.' })).body.data.team.description).toBe('Writes posts and checks them.');
        expect((await update(id, { description: 'x'.repeat(501) })).body).toMatchObject({ status: false, code: 'description' });
        expect((await call(teamsCtrl.listTeams, INSIDER)).body.data.teams[0].description).toBe('Writes posts and checks them.');
        expect((await update(id, { description: '' })).body.data.team.description).toBe('');
        expect((await update(id, { description: 'x'.repeat(500) })).code).toBe(200);
        expect((await makeTeam(INSIDER, { name: 'Long', description: 'x'.repeat(501), leadId: LEAD, helperIds: [WRITER] })).body).toMatchObject({ status: false, code: 'description' });
        expect((await team({ name: 'No words' })).description).toBe('');
    });

    it('gives each member its role and the skills that are on, named from the skill library', async () => {
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, { key: 'brand-voice', name: 'Brand voice', description: 'Writes in the brand\'s voice.', enabled: true, emits: [] });
        Object.assign(agentRows().find((a) => String(a._id) === LEAD), { role: 'agency/agency-brand-guardian', skills: [{ key: 'brand-voice', name: 'Old', enabled: true }, { key: 'not-on', name: 'Not on', enabled: false }] });
        Object.assign(agentRows().find((a) => String(a._id) === WRITER), { skills: [{ key: 'brand-voice', name: 'Brand voice', enabled: true }] });
        const t = await team();
        expect(t.agents).toEqual([
            expect.objectContaining({ _id: LEAD, role: 'lead', roleName: 'Agency Brand Guardian', skills: [{ key: 'brand-voice', name: 'Brand voice' }] }),
            expect.objectContaining({ _id: WRITER, role: 'helper', roleName: '', skills: [{ key: 'brand-voice', name: 'Brand voice' }] }),
            expect.objectContaining({ _id: CHECKER, role: 'helper', roleName: '', skills: [] }),
        ]);
    });

    it('suggests the person\'s own words as the description, cut after a whole word when they are long', async () => {
        const short = await call(teamsCtrl.draftTeam, INSIDER, { body: { words: 'Plan,  write and check a blog post about our launch' } });
        expect(short.body.data.description).toBe('Plan, write and check a blog post about our launch');
        const words = `Write a post ${'about our launch '.repeat(40)}`.trim();
        const long = (await call(teamsCtrl.draftTeam, INSIDER, { body: { words } })).body.data.description;
        expect(long.length).toBeLessThanOrEqual(500);
        expect(long.endsWith('…')).toBe(true);
        const kept = long.slice(0, -1);
        expect(words.startsWith(kept)).toBe(true);
        expect(words.charAt(kept.length)).toBe(' ');
    });
});

describe('POST /teams/draft', () => {
    it('suggests from the person\'s words and saves nothing', async () => {
        const before = { agents: agentRows().length, teams: teamRows().length };
        const r = await call(teamsCtrl.draftTeam, INSIDER, { body: { words: 'Plan, write and check a blog post about our launch' } });
        expect(r.code).toBe(200);
        expect(r.body.data.lead).toMatchObject({ existing: true, agentId: LEAD, ref: LEAD });
        expect(r.body.data.helpers).toEqual([
            expect.objectContaining({ existing: true, agentId: WRITER }),
            expect.objectContaining({ existing: true, agentId: CHECKER }),
        ]);
        expect(r.body.data).toMatchObject({ name: 'Plan, write and check a blog', folderName: 'plan-write-and-check-a-blog', newAgents: [] });
        expect({ agents: agentRows().length, teams: teamRows().length }).toEqual(before);
        expect(socketEmitter.emit).not.toHaveBeenCalled();
    });

    it.each([
        ['Plan and write a short post, and check it', 'Plan and write a short post', 'plan-and-write-a-short-post'],
        ['write my post.', 'Write my post', 'write-my-post'],
    ])('names the team after the first words of "%s", without the comma or full stop after them', async (words, name, folderName) => {
        const r = await call(teamsCtrl.draftTeam, INSIDER, { body: { words } });
        expect(r.body.data).toMatchObject({ name, folderName, description: words });
    });

    it('names a new agent for a role none of the person\'s agents fits, and the agents they name', async () => {
        agentRows().filter((a) => [LEAD, CHECKER].includes(String(a._id))).forEach((a) => { a.deletedStatusKey = 1; });
        const r = await call(teamsCtrl.draftTeam, INSIDER, { body: { words: 'Have Spare plan the steps, then proofread it' } });
        expect(r.body.data.lead).toMatchObject({ existing: false, agentId: null, ref: 'new:planner', name: 'Planner' });
        expect(r.body.data.helpers).toEqual([
            expect.objectContaining({ existing: false, ref: 'new:checker' }),
            expect.objectContaining({ existing: true, agentId: SPARE, why: 'named' }),
        ]);
        expect(r.body.data.newAgents.map((a) => a.key)).toEqual(['planner', 'checker']);
        expect(agentRows()).toHaveLength(7);
    });

    it('suggests no lead but the person\'s own, and takes an agent someone else shared as a helper', async () => {
        agentRows().find((a) => String(a._id) === LEAD).deletedStatusKey = 1;
        Object.assign(agentRows().find((a) => String(a._id) === MIAS), { name: 'Mia\'s planner', visibility: 'everyone' });
        const r = await call(teamsCtrl.draftTeam, INSIDER, { body: { words: 'Have Mia\'s planner plan and write a post' } });
        expect(r.body.data.lead).toMatchObject({ existing: false, ref: 'new:planner' });
        expect(r.body.data.helpers.map((h) => h.agentId)).toEqual([WRITER, MIAS]);
    });

    it('refuses empty words', async () => {
        expect((await call(teamsCtrl.draftTeam, INSIDER, { body: { words: '  ' } })).body).toMatchObject({ status: false, code: 'words' });
    });
});

describe('new agents saved with a team', () => {
    const withNew = (uid) => makeTeam(uid, {
        name: 'New team', leadId: 'new:planner', helperIds: [WRITER, 'new:checker'],
        newAgents: [{ key: 'planner', name: 'My planner' }, { key: 'checker', name: 'My checker' }, { key: 'unused', name: 'Never made' }],
    });

    it('are made by a member at the most careful level and wait for an admin, and so does the team', async () => {
        agentRows().find((a) => String(a._id) === WRITER).ownerId = INSIDER;
        const r = await withNew(INSIDER);
        expect(r.code).toBe(200);
        const made = agentRows().filter((a) => ['My planner', 'My checker'].includes(a.name));
        expect(made).toHaveLength(2);
        made.forEach((a) => {
            expect(a).toMatchObject({ ownerId: INSIDER, runsOn: 'computer', autonomy: 0, approval: { state: 'pending' } });
            expect(['read', 'comment', 'draft', 'tasks'].map((kind) => actionChoices.choiceOfKind(a, kind).choice)).toEqual(['self', 'ask', 'ask', 'ask']);
        });
        expect(agentRows().find((a) => a.name === 'Never made')).toBeUndefined();
        expect(r.body.data.team).toMatchObject({ waitingForAdmin: true, leadId: String(made.find((a) => a.name === 'My planner')._id) });
        expect(r.body.data.team.agents.find((a) => a.role === 'lead').heldBack).toBe('not_approved');
        const refused = await job(r.body.data.team._id);
        expect(refused.code).toBe(409);
        expect(refused.body).toMatchObject({ code: 'awaiting_approval' });
        expect(runRows()).toHaveLength(0);
    });

    it('are made the same way when a saved team is changed', async () => {
        const t = await team();
        const r = await call(teamsCtrl.updateTeam, INSIDER, { params: { id: t._id }, body: { helperIds: [WRITER, 'new:checker'], newAgents: [{ key: 'checker', name: 'My checker' }] } });
        expect(r.code).toBe(200);
        const made = agentRows().find((a) => a.name === 'My checker');
        expect(made).toMatchObject({ ownerId: INSIDER, runsOn: 'computer', approval: { state: 'pending' } });
        expect(r.body.data.team.helperIds).toEqual([WRITER, String(made._id)]);
    });

    it('are refused to someone whose role makes no agents, before the role\'s skill is made', async () => {
        rows(SCHEMA_TYPE.RULES).filter((rule) => rule.key === AI_RIGHT.AGENTS).forEach((rule) => { rule.roles = [{ key: 3, permission: false }]; });
        rows(SCHEMA_TYPE.RULES).filter((rule) => rule.key === AI_RIGHT.SKILL_RISK).forEach((rule) => { rule.roles = [{ key: 3, permission: 1 }]; });
        const r = await makeTeam(INSIDER, { name: 'New team', leadId: 'new:tech-lead', helperIds: [WRITER], newAgents: [{ key: 'tech-lead', name: 'Tech Lead', role: 'it-company/tech-lead' }] });
        expect(r.code).toBe(403);
        expect(r.body).toMatchObject({ status: false, code: 'new_agent', key: 'tech-lead' });
        expect(rows(SCHEMA_TYPE.AGENT_SKILLS)).toHaveLength(0);
        expect(teamRows()).toHaveLength(0);
    });

    it('start approved when an owner makes them', async () => {
        mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: '6f0000000000000000000e0a', name: 'Olive writer', ownerId: OWNER, runsOn: 'computer', deletedStatusKey: 0 });
        const r = await makeTeam(OWNER, { name: 'Owner team', leadId: 'new:planner', helperIds: ['6f0000000000000000000e0a'], newAgents: [{ key: 'planner', name: 'Olive planner' }] });
        expect(r.body.data.team.waitingForAdmin).toBe(false);
        expect(agentRows().find((a) => a.name === 'Olive planner').approval).toBeUndefined();
    });
});

describe('ready-made teams', () => {
    const readyMade = async (uid = INSIDER) => (await call(teamsCtrl.readyMadeTeams, uid)).body.data;
    const teamOf = (data, kind, key) => data.kinds.find((k) => k.key === kind).teams.find((t) => t.key === key);
    const allowSkills = (permission) => rows(SCHEMA_TYPE.RULES).filter((rule) => rule.key === AI_RIGHT.SKILL_RISK).forEach((rule) => { rule.roles = [{ key: 3, permission }]; });
    const engineering = (over = {}) => ({
        name: 'Engineering', description: 'Builds and ships.', leadId: 'new:tech-lead', helperIds: ['new:qa-engineer', 'new:code-reviewer'],
        newAgents: [
            { key: 'tech-lead', name: 'Tech Lead', role: 'it-company/tech-lead' },
            { key: 'qa-engineer', name: 'QA Engineer', role: 'it-company/qa-engineer' },
            { key: 'code-reviewer', name: 'Code Reviewer', role: 'it-company/code-reviewer' },
        ],
        ...over,
    });
    const made = () => agentRows().filter((a) => ['Tech Lead', 'QA Engineer', 'Code Reviewer'].includes(a.name));
    const skillRows = () => rows(SCHEMA_TYPE.AGENT_SKILLS);
    const playbooks = require('../Modules/Agents/rolePlaybooks');
    const dataSkill = (key, over = {}) => ({
        key, name: 'Kept', description: 'Our own.', enabled: true, emits: [], inputs: [], gather: [],
        prompt: { partials: ['in_tool'], instructions: 'Our own way.', output: '{"text":"..."}', template: 'x' }, ...over,
    });

    it('lists AlianHub\'s roles by kind of company and team, each team\'s lead first, summed up in the company\'s own words', async () => {
        mockDb.seed(SCHEMA_TYPE.ROLE_PLAYBOOK_OVERRIDES, { key: 'it-company/qa-engineer', body: '## Who it is\n\nTests our way. Always.\n\n## How it works\n\nCarefully.' });
        const data = await readyMade();
        expect(data.kinds.map((k) => k.key)).toEqual(['it-company', 'manufacturing', 'agency', 'ecommerce', 'construction', 'professional-services', 'education', 'clinic']);
        const teams = data.kinds.flatMap((k) => k.teams);
        expect(teams).toHaveLength(58);
        expect(teams.flatMap((t) => t.roles)).toHaveLength(130);
        expect(teams.filter((t) => t.roles.length >= 2)).toHaveLength(37);
        const engineers = teamOf(data, 'it-company', 'engineering').roles;
        expect(engineers).toHaveLength(9);
        expect(engineers[0]).toEqual({ key: 'it-company/tech-lead', name: 'Tech Lead', summary: expect.any(String), agent: null });
        expect(engineers.find((r) => r.key === 'it-company/qa-engineer').summary).toBe('Tests our way. Always.');
        expect(teamOf(data, 'agency', 'delivery').roles[0].name).toBe('Project Planner');
        expect(teamOf(data, 'ecommerce', 'support').roles[0].name).toBe('Customer Service Lead');
        expect(teamOf(data, 'agency', 'creative').roles[0].name).toBe('Agency Design Lead');
        teams.flatMap((t) => t.roles).forEach((role) => expect(role.summary.length).toBeGreaterThan(0));
        teams.flatMap((t) => t.roles).forEach((role) => expect(role.summary.length).toBeLessThanOrEqual(280));
    });

    it('offers a role one of the person\'s own agents already plays as that agent, and nobody else\'s', async () => {
        Object.assign(agentRows().find((a) => String(a._id) === WRITER), { role: 'it-company/tech-lead' });
        Object.assign(agentRows().find((a) => String(a._id) === MIAS), { role: 'it-company/qa-engineer', visibility: 'everyone' });
        const roles = teamOf(await readyMade(), 'it-company', 'engineering').roles;
        expect(roles.find((r) => r.key === 'it-company/tech-lead').agent).toEqual({ _id: WRITER, name: 'Writer' });
        expect(roles.find((r) => r.key === 'it-company/qa-engineer').agent).toBeNull();
    });

    it('saves a team from them as a member: each agent plays its role, says what it does in its playbook\'s words and has the role\'s skill, live at once, while the agents wait for an admin', async () => {
        allowSkills(1);
        const r = await makeTeam(INSIDER, engineering());
        expect(r.code).toBe(200);
        expect(r.body.data.team).toMatchObject({ waitingForAdmin: true, description: 'Builds and ships.', leadId: String(made().find((a) => a.name === 'Tech Lead')._id) });
        expect(made()).toHaveLength(3);
        made().forEach((agent) => {
            const slug = agent.role.split('/')[1];
            expect(agent).toMatchObject({ runsOn: 'computer', autonomy: 0, ownerId: INSIDER, approval: { state: 'pending' }, skills: [{ key: `role.${slug}`, name: agent.name, enabled: true }] });
            expect(agent.description).toBe(playbooks.summary(playbooks.find('it-company', slug), 1000));
            expect(agent.description.length).toBeGreaterThan(20);
        });
        expect(skillRows().map((s) => s.key).sort()).toEqual(['role.code-reviewer', 'role.qa-engineer', 'role.tech-lead']);
        skillRows().forEach((skill) => expect(skill).toMatchObject({ createdBy: INSIDER }));
        skillRows().forEach((skill) => expect(skill.approval).toBeFalsy());
        skillRows().forEach((skill) => expect(skill.enabled).not.toBe(false));
        expect(skillRows().find((s) => s.key === 'role.tech-lead').prompt.instructions).toBe(playbooks.find('it-company', 'tech-lead').body);
    });

    it('saves them approved, skill and all, when an owner makes the team', async () => {
        const r = await makeTeam(OWNER, engineering());
        expect(r.body.data.team.waitingForAdmin).toBe(false);
        expect(made()).toHaveLength(3);
        made().forEach((agent) => expect(agent.approval).toBeUndefined());
        made().forEach((agent) => expect(agent.skills).toHaveLength(1));
    });

    it('gives the role\'s skill to no one AlianHub lets give no skill and leaves the library alone, but still makes each agent for its role', async () => {
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, dataSkill('role.tech-lead'));
        const r = await makeTeam(INSIDER, engineering());
        expect(r.code).toBe(200);
        expect(made()).toHaveLength(3);
        made().forEach((agent) => expect(agent.role).toMatch(/^it-company\//));
        made().forEach((agent) => expect(agent.skills || []).toEqual([]));
        expect(skillRows().map((s) => s.key)).toEqual(['role.tech-lead']);
    });

    it('keeps a role skill the company already has as it is, and leaves out one it has switched off', async () => {
        allowSkills(1);
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, dataSkill('role.tech-lead'));
        mockDb.seed(SCHEMA_TYPE.AGENT_SKILLS, dataSkill('role.qa-engineer', { enabled: false }));
        expect((await makeTeam(INSIDER, engineering())).code).toBe(200);
        expect(skillRows().find((s) => s.key === 'role.tech-lead').prompt.instructions).toBe('Our own way.');
        expect(made().find((a) => a.name === 'Tech Lead').skills).toEqual([{ key: 'role.tech-lead', name: 'Tech Lead', enabled: true }]);
        expect(made().find((a) => a.name === 'QA Engineer').skills || []).toEqual([]);
        expect(skillRows().filter((s) => s.key === 'role.qa-engineer')).toHaveLength(1);
    });

    it('refuses a role AlianHub does not have, and makes nothing', async () => {
        const [, ...rest] = engineering().newAgents;
        const r = await makeTeam(INSIDER, engineering({ newAgents: [{ key: 'tech-lead', name: 'Tech Lead', role: 'it-company/no-such-role' }, ...rest] }));
        expect(r.code).toBe(400);
        expect(r.body).toMatchObject({ status: false, code: 'role' });
        expect(made()).toHaveLength(0);
        expect(teamRows()).toHaveLength(0);
    });
});

describe('a job for a team', () => {
    it('is one run of the lead with the team, from the app', async () => {
        const t = await team();
        const r = await job(t._id);
        expect(r.code).toBe(200);
        expect(r.body.data.run).toMatchObject({ agentId: LEAD, status: 'queued', teamId: t._id, team: { _id: t._id, name: 'Blog team' }, teamFolder: 'blog-team', helperIds: [WRITER, CHECKER], note: 'Write the launch post' });
        expect(runRows()).toEqual([expect.objectContaining({ agentId: LEAD, teamId: t._id, helperIds: [WRITER, CHECKER], runsOn: 'computer' })]);
        expect(notes('run.waiting')).toHaveLength(1);
        expect((await job(t._id, { text: ' ' })).body).toMatchObject({ code: 'text' });
    });

    it('is one run of the lead with the team when a task is given to the lead', async () => {
        const t = await team();
        const r = await call(agentsCtrl.startRun, INSIDER, { body: { agentId: LEAD, taskId: T_OPEN, trigger: 'assignment' } });
        expect(r.body).toMatchObject({ status: true, data: { status: 'queued', teamId: t._id } });
        expect(runRows()).toHaveLength(1);
    });

    it('is refused, in words, when its lead has become someone else\'s agent', async () => {
        const saved = await team();
        Object.assign(agentRows().find((row) => String(row._id) === LEAD), { ownerId: OUTSIDER, visibility: 'everyone' });
        const r = await job(saved._id);
        expect(r.code).toBe(409);
        expect(r.body).toMatchObject({ code: 'only_its_owner', statusText: "Lead runs on Mia Member's computer and with Mia Member's Claude plan, so only Mia Member can give it work." });
        expect(runRows()).toEqual([]);
    });

    it('leaves a run of an agent that leads no team alone', async () => {
        await team();
        await call(agentsCtrl.startRun, INSIDER, { body: { agentId: WRITER, taskId: T_OPEN, trigger: 'assignment' } });
        expect(runRows()[0].teamId).toBeUndefined();
    });
});

describe('POST /runs/:id/passes for a team\'s job', () => {
    const takenJob = async () => {
        const t = await team();
        const run = (await job(t._id)).body.data.run;
        expect((await take(run._id, pc)).code).toBe(200);
        return { t, run };
    };

    it('makes one pass per agent, each bound to its own agent and rights', async () => {
        const { run } = await takenJob();
        const r = await passes(run._id, pc);
        expect(r.code).toBe(200);
        expect(r.headers['Cache-Control']).toBe('no-store');
        expect(r.body.data.passes.map((p) => [p.agentId, p.role, p.name])).toEqual([[LEAD, 'lead', 'Lead'], [WRITER, 'helper', 'Writer'], [CHECKER, 'helper', 'Checker']]);
        expect(r.body.data.left).toEqual([]);
        const byAgent = Object.fromEntries(await Promise.all(r.body.data.passes.map(async (p) => [p.agentId, await apiTokens.verifyToken(CID, p.token)])));
        expect(byAgent[LEAD]).toMatchObject({ agentId: LEAD, runId: run._id, allowedActions: ['task.get', 'task.comment'], computerId: pc });
        expect(byAgent[WRITER]).toMatchObject({ agentId: WRITER, runId: run._id, allowedActions: ['task.get'] });
        expect(registry.evaluate('task.comment', {}, { allowedActions: byAgent[LEAD].allowedActions }).allowed).toBe(true);
        expect(registry.evaluate('task.comment', {}, { allowedActions: byAgent[WRITER].allowedActions }).allowed).toBe(false);
        expect(registry.evaluate('task.get', {}, { allowedActions: byAgent[WRITER].allowedActions }).allowed).toBe(true);
    });

    it('takes every pass back when the job ends', async () => {
        const { run } = await takenJob();
        const minted = (await passes(run._id, pc)).body.data.passes;
        await setState(run._id, pc, { state: 'failed', reason: 'The folder is gone.' });
        for (const p of minted) {
            // eslint-disable-next-line no-await-in-loop
            expect(await apiTokens.verifyToken(CID, p.token)).toBeNull();
        }
    });

    it('gives no pass to a helper that is paused, waits for an admin or is switched off on this PC, and says why', async () => {
        const { run } = await takenJob();
        agentRows().find((a) => String(a._id) === WRITER).paused = true;
        rows(SCHEMA_TYPE.AGENT_COMPUTERS).find((c) => String(c._id) === pc).agentSwitches = { [CHECKER]: false };
        const r = await passes(run._id, pc);
        expect(r.body.data.passes.map((p) => p.agentId)).toEqual([LEAD]);
        expect(r.body.data.left).toEqual([{ agentId: WRITER, heldBack: 'paused' }, { agentId: CHECKER, heldBack: 'off' }]);
    });

    it('gives no pass to a helper whose owner no longer shares it, also where this PC has it switched on', async () => {
        const shared = agentRows().find((a) => String(a._id) === MIAS);
        Object.assign(shared, { visibility: 'shared', sharedWith: { userIds: [INSIDER], teamIds: [] } });
        rows(SCHEMA_TYPE.AGENT_COMPUTERS).find((c) => String(c._id) === pc).agentSwitches = { [MIAS]: true };
        const t = await team({ helperIds: [WRITER, MIAS] });
        const run = (await job(t._id)).body.data.run;
        await take(run._id, pc);
        const agentsWithAPass = async () => (await passes(run._id, pc)).body.data;
        expect((await agentsWithAPass()).passes.map((p) => p.agentId)).toEqual([LEAD, WRITER, MIAS]);
        Object.assign(shared, { visibility: 'private', sharedWith: { userIds: [], teamIds: [] } });
        const after = await agentsWithAPass();
        expect(after.passes.map((p) => p.agentId)).toEqual([LEAD, WRITER]);
        expect(after.left).toEqual([{ agentId: MIAS, heldBack: 'not_shared' }]);
    });

    it('gives each pass what its own agent brings to the job', async () => {
        const { run } = await takenJob();
        Object.assign(agentRows().find((a) => String(a._id) === WRITER), { description: 'Writes the reply.', role: 'agency/agency-brand-guardian' });
        const abouts = Object.fromEntries((await passes(run._id, pc)).body.data.passes.map((p) => [p.agentId, p.about]));
        expect(abouts[WRITER]).toEqual(expect.objectContaining({ description: 'Writes the reply.', role: expect.objectContaining({ name: 'Agency Brand Guardian' }) }));
        expect(abouts[CHECKER]).toEqual(expect.objectContaining({ role: null, skills: [] }));
        expect(Object.keys(abouts)).toEqual([LEAD, WRITER, CHECKER]);
    });

    it('does not let a helper\'s pass outlive a team change: it is for the helpers the job was made with', async () => {
        const { t, run } = await takenJob();
        await call(teamsCtrl.updateTeam, INSIDER, { params: { id: t._id }, body: { helperIds: [RESEARCHER] } });
        const r = await passes(run._id, pc);
        expect(r.body.data.passes.map((p) => p.agentId)).toEqual([LEAD, WRITER, CHECKER]);
    });
});

describe('the project\'s places for agents at work', () => {
    it('count a team\'s job as one, however many agents work in it', async () => {
        rows(SCHEMA_TYPE.PROJECTS).find((p) => String(p._id) === P_OPEN).agentLimits = { atOnce: 2 };
        const t = await team({ helperIds: [WRITER, CHECKER, RESEARCHER] });
        const run = (await job(t._id, { text: 'Write it', taskId: T_OPEN })).body.data.run;
        await take(run._id, pc);
        expect(runRows()[0]).toMatchObject({ status: 'running', projectId: P_OPEN });
        const task = rows(SCHEMA_TYPE.TASKS).find((row) => String(row._id) === T_OPEN);
        const actor = { kind: 'agent', userId: INSIDER, agentId: SPARE, agentName: 'Spare' };
        expect(await runStart.heldBy(CID, actor, task, { asked: true })).toBe('');
        mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { agentId: SPARE, status: 'running', projectId: P_OPEN, startedAt: new Date() });
        expect(await runStart.heldBy(CID, actor, task, { asked: true })).toMatch(/already has 2 agents at work/);
    });
});

describe('a second job for the same team', () => {
    it('waits: it stays queued, the PC cannot take it, and the waiting list shows it after the first', async () => {
        const t = await team();
        const first = (await job(t._id, { text: 'First' })).body.data.run;
        const second = (await job(t._id, { text: 'Second' })).body.data.run;
        expect((await take(first._id, pc)).code).toBe(200);
        const refused = await take(second._id, pc);
        expect(refused.code).toBe(409);
        expect(refused.body).toMatchObject({ code: 'team_busy', takenBy: null });
        expect(runRows().find((r) => String(r._id) === second._id).status).toBe('queued');
        const list = (await waiting(pc)).body.data.runs;
        expect(list.map((r) => [r._id, r.status, r.waitsFor])).toEqual([[first._id, 'running', null], [second._id, 'queued', 'team']]);
        await setState(first._id, pc, { state: 'done', result: 'Posted.' });
        expect((await waiting(pc)).body.data.runs.map((r) => [r._id, r.waitsFor])).toEqual([[second._id, null]]);
        expect((await take(second._id, pc)).code).toBe(200);
    });

    it('waits too when one of its agents is working in another team\'s job', async () => {
        const blog = await team();
        const research = await team({ name: 'Research', leadId: RESEARCHER, helperIds: [WRITER] });
        const a = (await job(blog._id)).body.data.run;
        const b = (await job(research._id)).body.data.run;
        await take(a._id, pc);
        expect((await take(b._id, pc)).body).toMatchObject({ code: 'agent_busy' });
        expect((await waiting(pc)).body.data.runs.find((r) => r._id === b._id).waitsFor).toBe('agent');
    });
});

describe('two jobs of one team taken by two computers at the same moment', () => {
    let laptop;
    let first;
    let second;
    const rowOf = (run) => runRows().find((r) => String(r._id) === run._id);

    beforeEach(async () => {
        const t = await team();
        laptop = String((await computers.register(CID, { ownerId: INSIDER, installId: 'install-team-bbbbbbbb', name: 'LAPTOP-I' })).computer._id);
        first = (await job(t._id, { text: 'First' })).body.data.run;
        second = (await job(t._id, { text: 'Second' })).body.data.run;
    });

    it('leaves one at work and gives the other back to the queue, to be taken once that ended', async () => {
        const answers = await Promise.all([take(first._id, pc), take(second._id, laptop)]);
        expect(answers.map((r) => [r.code, r.body.code])).toEqual([[200, undefined], [409, 'team_busy']]);
        expect(answers[1].body.takenBy).toBeNull();
        expect(rowOf(first)).toMatchObject({ status: 'running', computerId: pc });
        expect(rowOf(second)).toMatchObject({ status: 'queued', computerId: null, takenAt: null, lastSeenAt: null });
        await setState(first._id, pc, { state: 'done', result: 'Posted.' });
        expect((await take(second._id, laptop)).code).toBe(200);
    });

    it('gives back the one that was taken last, whatever the clock of the server that took it says', async () => {
        const crud = mockDb.crud.getMockImplementation();
        let taken = null;
        mockDb.crud.mockImplementation(async (companyId, query, method) => {
            if (!taken && method === 'findOneAndUpdate' && String(query.data[0]._id) === second._id) {
                taken = take(first._id, pc);
                await taken;
            }
            return crud(companyId, query, method);
        });
        const late = await computerRuns.take(CID, { ownerId: INSIDER, runId: second._id, computerId: laptop, now: new Date(Date.now() - 60 * 1000) }).finally(() => mockDb.crud.mockImplementation(crud));
        expect((await taken).code).toBe(200);
        expect(late).toMatchObject({ status: 409, code: 'team_busy' });
        expect([rowOf(first).status, rowOf(second).status]).toEqual(['running', 'queued']);
    });
});

describe('a job that rests', () => {
    it.each(['folder_missing', 'paused', 'claude_signed_out', 'plan_limit'])('rests for %s and stays listed for its PC with when it carries on', async (reason) => {
        const t = await team();
        const run = (await job(t._id)).body.data.run;
        await take(run._id, pc);
        const resumeAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        expect((await setState(run._id, pc, { state: 'resting', reason, resumeAt })).code).toBe(200);
        const listed = (await waiting(pc)).body.data.runs;
        expect(listed).toEqual([expect.objectContaining({ _id: run._id, status: 'running', waitReason: reason, teamId: t._id })]);
        expect(new Date(listed[0].resumeAt).toISOString()).toBe(resumeAt);
    });

    it('refuses a reason it does not know', async () => {
        const t = await team();
        const run = (await job(t._id)).body.data.run;
        await take(run._id, pc);
        expect((await setState(run._id, pc, { state: 'resting', reason: 'bored' })).code).toBe(400);
    });
});

describe('the teams.changed note', () => {
    it('reaches only the owner\'s sockets, with the team id', async () => {
        const socket = (uid) => ({ socket: { identity: { uid }, emit: jest.fn() } });
        const mine = socket(INSIDER);
        const theirs = socket(OUTSIDER);
        mockRoom.entries = [mine, theirs];
        await relay({ companyId: CID, data: { kind: 'teams.changed', userId: INSIDER, teamId: 'T1' } });
        expect(mine.socket.emit).toHaveBeenCalledWith('agentsChanged', { kind: 'teams.changed', companyId: CID, teamId: 'T1' });
        expect(theirs.socket.emit).not.toHaveBeenCalled();
        mockRoom.entries = [];
    });
});
