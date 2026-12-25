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
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../common-storage/common-server.js', () => ({ handleStoredFileCopy: jest.fn(), handleTaskAttachmentsDuplicateFunctionality: jest.fn() }));
jest.mock('../Modules/notification-count/controller', () => ({ updateUnReadCommentsCountFun: jest.fn(async () => ({})) }));
jest.mock('../Modules/AICore/aiSwitch', () => ({ AI_OFF: 'ai_off', allowed: jest.fn(async () => true), assertAllowed: jest.fn(async () => {}), isAiOff: () => false }));
jest.mock('../Modules/AICore/usage', () => ({ checkConfiguredModelPriced: () => ({ ok: true, reason: '' }), summarize: jest.fn(() => ({ costUsd: 0, totalTokens: 0, model: 'm' })) }));
jest.mock('../Modules/Knowledge/ingest/events', () => ({ publishCommentChanged: jest.fn(), publishGuideSaved: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const world = require('./fixtures/accessWorld');
const ctrl = require('../Modules/Agents/controller');
const skillsCtrl = require('../Modules/Agents/skillsController');
const skillRecord = require('../Modules/Agents/skillRecord');
const abilities = require('../Modules/Agents/agentAbilities');
const orchestrator = require('../Modules/Agents/engine/orchestrator');
const codeSkills = require('../Modules/Agents/skills');
const words = require('../Modules/Agents/skills/wordsSkill');
const { agentSkillsSchema } = require('../utils/mongo-handler/createSchema');

const { CID, OWNER, ADMIN, INSIDER, OUTSIDER } = world;
const { seed, rows } = world.create(mockDb);

const res = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.send = (b) => { r.body = b; return r; }; r.json = r.send; return r; };
const req = (uid, over = {}) => ({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, uid, ip: '', ...over });
const call = async (handler, request) => { const r = res(); await handler(request, r); await world.settle(); return r; };

const grant = (key, permission) => {
    const rule = rows(SCHEMA_TYPE.RULES).find((row) => row.key === key);
    rule.roles = [...rule.roles.filter((role) => role.key !== 3), { key: 3, permission }];
};

const PLAN = { form: 'words', name: 'Plan the week', description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week, the oldest first.\nSay which ones are late.' };
const write = (uid, body = PLAN) => call(skillsCtrl.createSkill, req(uid, { body }));
const skillRow = (key) => rows(SCHEMA_TYPE.AGENT_SKILLS).find((row) => row.key === key);
const fakeToken = () => `ghp_${'a1'.repeat(18)}`;
const told = () => socketEmitter.emit.mock.calls.filter(([event, sent]) => event === 'update' && sent.module === 'agent' && sent.data.kind === 'skills').map(([, sent]) => sent);

const makeAgent = (uid, body) => call(ctrl.createAgent, req(uid, { body: { name: 'Planner', autonomy: 1, spendCapUsd: 5, ...body } }));
const agentRow = (id) => rows(SCHEMA_TYPE.AGENTS).find((row) => String(row._id) === String(id));

beforeAll(() => {
    require('../Modules/AICore/persistence').useInMemory();
    mockDb.uniqueFromSchema(SCHEMA_TYPE.AGENT_SKILLS, agentSkillsSchema);
});

beforeEach(() => {
    seed();
    jest.clearAllMocks();
});

describe('a words skill and its limits', () => {
    it('needs a name, what it is for and how to do it, each within its limit', () => {
        expect(words.validateWords({}).errors.map((e) => [e.field, e.code])).toEqual([['name', 'required'], ['description', 'required'], ['instructions', 'required']]);
        const long = words.validateWords({ name: 'n'.repeat(81), description: 'd'.repeat(1001), instructions: 'i'.repeat(4001) });
        expect(long.errors.map((e) => [e.field, e.code, e.max])).toEqual([['name', 'too_long', 80], ['description', 'too_long', 1000], ['instructions', 'too_long', 4000]]);
        expect(words.validateWords({ name: 'n'.repeat(80), description: 'd'.repeat(1000), instructions: 'i'.repeat(4000) }).ok).toBe(true);
        expect(words.validateWords({ ...PLAN, instructions: 42 }).errors).toEqual([expect.objectContaining({ field: 'instructions', code: 'invalid' })]);
    });

    it('keeps the lines of how to do it and puts a name on one line', () => {
        const { value } = words.validateWords({ name: '  Plan \n the   week ', description: ' For the week. ', instructions: '  One.\nTwo.  ' });
        expect(value).toEqual({ name: 'Plan the week', description: 'For the week.', instructions: 'One.\nTwo.' });
    });

    it('makes a valid key from any name', () => {
        expect(words.baseKeyOf('Plan the week!')).toBe('plan-the-week');
        expect(words.baseKeyOf('Résumé  Review')).toBe('resume-review');
        expect(words.baseKeyOf('週報')).toBe('skill');
        expect(words.baseKeyOf('A')).toBe('skill-a');
        const long = words.baseKeyOf('word '.repeat(40));
        expect(long.length).toBeLessThanOrEqual(72);
        expect(long.endsWith('-')).toBe(false);
        ['plan-the-week', 'resume-review', 'skill', 'skill-a', long].forEach((key) => expect(require('../Modules/Agents/skills/validateSkill').KEY.test(key)).toBe(true));
    });
});

describe('writing a words skill', () => {
    it('saves an owner\'s at once, on, with a key made from its name and nothing a server run needs', async () => {
        const r = await write(OWNER);
        expect(r.code).toBe(201);
        expect(r.body.data).toMatchObject({ key: 'plan-the-week', form: 'words', enabled: true, risk: 'low', emit: [], emits: [], gather: [], prompt: { instructions: PLAN.instructions }, createdBy: OWNER });
        expect(r.body.data.approval).toBeUndefined();
    });

    it('adds -2, -3 when the key is taken, by a skill of the workspace, a retired one or one built into AlianHub', async () => {
        await write(OWNER);
        expect((await write(OWNER)).body.data.key).toBe('plan-the-week-2');
        await call(skillsCtrl.retireSkill, req(OWNER, { params: { key: 'plan-the-week-2' } }));
        expect((await write(OWNER)).body.data.key).toBe('plan-the-week-3');
        expect(codeSkills.all().map((skill) => skill.slug)).toContain('qa-review');
        expect((await write(OWNER, { ...PLAN, name: 'QA review' })).body.data.key).toBe('qa-review-2');
    });

    it('says which part is wrong', async () => {
        const r = await write(OWNER, { ...PLAN, name: '', instructions: 'i'.repeat(4001) });
        expect(r.code).toBe(400);
        expect(r.body.data.errors.map((e) => [e.field, e.code])).toEqual([['name', 'required'], ['instructions', 'too_long']]);
        expect(rows(SCHEMA_TYPE.AGENT_SKILLS)).toHaveLength(0);
    });

    it('refuses one that looks like it holds a token, naming the part and never the value, though reads of outside sites are off', async () => {
        expect(require('../Modules/Agents/skills/externalReads').enabled()).toBe(false);
        const r = await write(OWNER, { ...PLAN, instructions: `Sign in with ${fakeToken()} first.` });
        expect(r.code).toBe(400);
        expect(r.body.data.errors).toEqual([expect.objectContaining({ field: 'instructions', code: 'secret_in_body' })]);
        expect(JSON.stringify(r.body)).not.toContain(fakeToken());
        expect(rows(SCHEMA_TYPE.AGENT_SKILLS)).toHaveLength(0);
        const named = await write(OWNER, { ...PLAN, description: `For https://bot:${'p4ss'.repeat(3)}@example.com` });
        expect(named.body.data.errors).toEqual([expect.objectContaining({ field: 'description', code: 'secret_in_body' })]);
    });

    it('is refused to a member whose role does not write skills', async () => {
        const r = await write(INSIDER);
        expect(r.code).toBe(403);
        expect(rows(SCHEMA_TYPE.AGENT_SKILLS)).toHaveLength(0);
    });

    it('keeps a member\'s off until an owner or admin approves it, with the audit entry and the notice', async () => {
        grant('ai_skills', true);
        const r = await write(INSIDER);
        expect(r.code).toBe(201);
        expect(r.body.data).toMatchObject({ form: 'words', enabled: false, approval: { state: 'pending', requestedBy: INSIDER } });
        expect(rows(SCHEMA_TYPE.AUDIT_LOGS).some((row) => row.action === 'agent.approval_requested' && row.entityType === 'agent_skill' && row.entityId === 'plan-the-week')).toBe(true);
        const notices = rows(SCHEMA_TYPE.NOTIFICATIONS).filter((row) => row.changeType === 'agent_approval_requested' && !row.notificationId);
        expect(notices.map((row) => row.receiverID).sort()).toEqual([OWNER, ADMIN].sort());
        expect(await skillRecord.checkAgentSkills(CID, [{ key: 'plan-the-week' }], { runsOn: 'computer' })).toEqual([expect.objectContaining({ code: 'skill_not_approved' })]);

        await call(skillsCtrl.decideSkill(true), req(ADMIN, { params: { key: 'plan-the-week' } }));
        expect(skillRow('plan-the-week')).toMatchObject({ enabled: true, approval: { state: 'approved' } });
        expect(await skillRecord.checkAgentSkills(CID, [{ key: 'plan-the-week' }], { runsOn: 'computer' })).toEqual([]);
    });

    it('lists it with its form and its words, beside full skills', async () => {
        await write(OWNER);
        const listed = (await call(skillsCtrl.listSkills, req(OWNER))).body.data;
        expect(listed.find((skill) => skill.key === 'plan-the-week')).toMatchObject({ form: 'words', instructions: PLAN.instructions, description: PLAN.description, risk: 'low', source: 'data' });
        expect(listed.filter((skill) => skill.key !== 'plan-the-week').every((skill) => skill.form === 'full' && skill.instructions === undefined)).toBe(true);
    });

    it('says what the caller may write: owners and admins any skill of the workspace, members with the right their own', async () => {
        grant('ai_agents', true);
        await write(OWNER);
        const asOwner = (await call(skillsCtrl.listSkills, req(OWNER))).body;
        expect(asOwner.rights).toEqual({ write: true, changeAny: true });
        expect(asOwner.data.find((skill) => skill.key === 'plan-the-week').mayChange).toBe(true);
        expect(asOwner.data.filter((skill) => skill.source === 'code').every((skill) => skill.mayChange === false)).toBe(true);

        const withoutRight = (await call(skillsCtrl.listSkills, req(INSIDER))).body;
        expect(withoutRight.rights).toEqual({ write: false, changeAny: false });
        expect(withoutRight.data.every((skill) => skill.mayChange === false)).toBe(true);

        grant('ai_skills', true);
        await write(INSIDER, { ...PLAN, name: 'My plan' });
        const member = (await call(skillsCtrl.listSkills, req(INSIDER))).body;
        expect(member.rights).toEqual({ write: true, changeAny: false });
        expect(member.data.filter((skill) => skill.mayChange).map((skill) => skill.key)).toEqual(['my-plan']);
    });
});

describe('changing and retiring a words skill', () => {
    it('lets an owner change its words at once, and only its words', async () => {
        await write(OWNER);
        const r = await call(skillsCtrl.updateSkill, req(OWNER, { params: { key: 'plan-the-week' }, body: { instructions: 'Only the late ones.', template: 'ignored', emit: [{ action: 'task.comment' }] } }));
        expect(r.body.status).toBe(true);
        expect(skillRow('plan-the-week')).toMatchObject({ name: PLAN.name, form: 'words', prompt: { instructions: 'Only the late ones.' }, emit: [] });
    });

    it('refuses a change with a part that is wrong or holds a token', async () => {
        await write(OWNER);
        const tooLong = await call(skillsCtrl.updateSkill, req(OWNER, { params: { key: 'plan-the-week' }, body: { description: 'd'.repeat(1001) } }));
        expect(tooLong.body.data.errors).toEqual([expect.objectContaining({ field: 'description', code: 'too_long' })]);
        const secret = await call(skillsCtrl.updateSkill, req(OWNER, { params: { key: 'plan-the-week' }, body: { name: fakeToken() } }));
        expect(secret.body.data.errors).toEqual([expect.objectContaining({ field: 'name', code: 'secret_in_body' })]);
        expect(skillRow('plan-the-week').description).toBe(PLAN.description);
    });

    it('holds a member\'s change to their live skill while agents keep the words it had', async () => {
        grant('ai_skills', true);
        await write(INSIDER);
        await call(skillsCtrl.decideSkill(true), req(OWNER, { params: { key: 'plan-the-week' } }));
        await call(skillsCtrl.updateSkill, req(INSIDER, { params: { key: 'plan-the-week' }, body: { instructions: 'Only the late ones.' } }));
        expect(skillRow('plan-the-week')).toMatchObject({ prompt: { instructions: PLAN.instructions }, pendingChange: expect.objectContaining({ requestedBy: INSIDER }) });
        expect(await abilities.instructionsOf(CID, 'plan-the-week')).toBe(PLAN.instructions);

        await call(skillsCtrl.decideSkill(true), req(ADMIN, { params: { key: 'plan-the-week' } }));
        expect(skillRow('plan-the-week')).toMatchObject({ prompt: { instructions: 'Only the late ones.' }, enabled: true, pendingChange: null });
        expect(await abilities.instructionsOf(CID, 'plan-the-week')).toBe('Only the late ones.');
    });

    it('lets a member change and retire only the skills they wrote', async () => {
        grant('ai_skills', true);
        await write(OWNER);
        expect((await call(skillsCtrl.updateSkill, req(INSIDER, { params: { key: 'plan-the-week' }, body: { name: 'Mine' } }))).code).toBe(403);
        expect((await call(skillsCtrl.retireSkill, req(INSIDER, { params: { key: 'plan-the-week' } }))).code).toBe(403);
        await write(INSIDER, { ...PLAN, name: 'My plan' });
        expect((await call(skillsCtrl.retireSkill, req(INSIDER, { params: { key: 'my-plan' } }))).body.status).toBe(true);
    });

    it('stops every agent using it once retired', async () => {
        await write(OWNER);
        await call(skillsCtrl.retireSkill, req(OWNER, { params: { key: 'plan-the-week' } }));
        expect(await skillRecord.getSkill(CID, 'plan-the-week')).toBeNull();
        expect(await abilities.instructionsOf(CID, 'plan-the-week')).toBeNull();
    });
});

describe('a words skill runs only on a PC', () => {
    beforeEach(async () => { await write(OWNER); });

    it('can be switched on for an agent that runs on a PC', async () => {
        const r = await makeAgent(OWNER, { runsOn: 'computer', skills: [{ key: 'plan-the-week', name: 'Plan the week' }] });
        expect(r.body.status).toBe(true);
        expect(agentRow(r.body.data._id).skills).toEqual([expect.objectContaining({ key: 'plan-the-week', enabled: true })]);
    });

    it('is refused for an agent on AlianHub\'s server, by name, unless it is switched off', async () => {
        const r = await makeAgent(OWNER, { skills: [{ key: 'plan-the-week', name: 'Plan the week' }] });
        expect(r.code).toBe(400);
        expect(r.body).toMatchObject({ code: 'skill_pc_only', data: { errors: [expect.objectContaining({ field: 'skills[0].key', code: 'skill_pc_only' })] } });
        expect(r.body.statusText).toContain('"Plan the week" runs only on a PC');
        expect(rows(SCHEMA_TYPE.AGENTS)).toHaveLength(0);
        expect((await makeAgent(OWNER, { skills: [{ key: 'plan-the-week', name: 'Plan the week', enabled: false }] })).body.status).toBe(true);
    });

    it('keeps an agent that has it switched on from moving to the server', async () => {
        const made = await makeAgent(OWNER, { runsOn: 'computer', skills: [{ key: 'plan-the-week', name: 'Plan the week' }] });
        const id = made.body.data._id;
        const moved = await call(ctrl.updateAgent, req(OWNER, { params: { id }, body: { runsOn: 'server' } }));
        expect(moved.code).toBe(400);
        expect(moved.body.code).toBe('skill_pc_only');
        expect(agentRow(id).runsOn).toBe('computer');
        const switchedOff = await call(ctrl.updateAgent, req(OWNER, { params: { id }, body: { runsOn: 'server', skills: [{ key: 'plan-the-week', name: 'Plan the week', enabled: false }] } }));
        expect(switchedOff.body.status).toBe(true);
        expect(agentRow(id).runsOn).toBe('server');
    });

    it('is never started by AlianHub\'s own runs, tried out or offered to a drafted agent', async () => {
        await expect(orchestrator.gather({ skillSlug: 'plan-the-week', task: { _id: 't1', TaskName: 'x' }, companyId: CID })).rejects.toMatchObject({ message: 'skill "plan-the-week" runs only on a PC', deterministic: true });
        grant('ai_skills', true);
        const tried = await call(skillsCtrl.dryRunSkill, req(OWNER, { params: { key: 'plan-the-week' }, body: { taskId: world.T_OPEN } }));
        expect(tried.code).toBe(400);
        expect(tried.body.data.errors).toEqual([expect.objectContaining({ code: 'skill_pc_only' })]);
        const library = await skillRecord.listSkills(CID);
        expect(library.some((skill) => skill.key === 'plan-the-week')).toBe(true);
        const offered = await require('../Modules/Agents/builder').runnableSkills(CID);
        expect(offered.length).toBeGreaterThan(0);
        expect(offered.some((skill) => skill.key === 'plan-the-week')).toBe(false);
    });

    it('shows its form on an agent\'s skills, so AlianHub\'s pages can tell it apart', async () => {
        const made = await makeAgent(OWNER, { runsOn: 'computer', skills: [{ key: 'plan-the-week', name: 'Plan the week' }, { key: 'qa-review', name: 'QA review' }] });
        const [agent] = await skillRecord.enrichAgentSkills(CID, [agentRow(made.body.data._id)]);
        expect(agent.skills.map((skill) => [skill.key, skill.form, skill.resolved])).toEqual([['plan-the-week', 'words', true], ['qa-review', 'full', true]]);
    });

    it('gives its words to a job on the PC', async () => {
        const made = await makeAgent(OWNER, { runsOn: 'computer', description: 'Plans.', skills: [{ key: 'plan-the-week', name: 'Plan the week' }] });
        const about = await abilities.aboutOf(CID, agentRow(made.body.data._id), await abilities.libraryOf(CID));
        expect(about.skills).toEqual([{ name: PLAN.name, description: PLAN.description, instructions: PLAN.instructions }]);
    });

    it('gives nothing of one still waiting for approval', async () => {
        grant('ai_skills', true);
        await write(INSIDER, { ...PLAN, name: 'Waiting plan' });
        expect(await abilities.instructionsOf(CID, 'waiting-plan')).toBeNull();
    });
});

describe('the live notice of a skill change', () => {
    it('tells the web and the desktop app when a skill is written, changed, approved, declined or retired, naming only its key', async () => {
        grant('ai_skills', true);
        await write(OWNER);
        await call(skillsCtrl.updateSkill, req(OWNER, { params: { key: 'plan-the-week' }, body: { name: 'Plan the week ahead' } }));
        await write(INSIDER, { ...PLAN, name: 'Waiting plan' });
        await call(skillsCtrl.decideSkill(false), req(OWNER, { params: { key: 'waiting-plan' }, body: { reason: 'Say which week.' } }));
        await write(INSIDER, { ...PLAN, name: 'Second plan' });
        await call(skillsCtrl.decideSkill(true), req(ADMIN, { params: { key: 'second-plan' } }));
        await call(skillsCtrl.retireSkill, req(OWNER, { params: { key: 'plan-the-week' } }));
        expect(told().map((sent) => sent.data.key)).toEqual(['plan-the-week', 'plan-the-week', 'waiting-plan', 'waiting-plan', 'second-plan', 'second-plan', 'plan-the-week']);
        expect(told()[0]).toMatchObject({ companyId: CID, data: { kind: 'skills' } });
        expect(Object.keys(told()[0].data).sort()).toEqual(['key', 'kind']);
    });

    it('says nothing when a save is refused', async () => {
        await write(OUTSIDER);
        await write(OWNER, { ...PLAN, name: '' });
        expect(told()).toHaveLength(0);
    });
});
