const crypto = require('node:crypto');
const path = require('node:path');
const { MongoClient, ObjectId } = require('mongodb');
const { STATE_DIR, resolveMongoUrl } = require('../../e2e/support/env');
const { createApiClient } = require('../../e2e/support/api');
const { createProject, createTask, emailFor, login, readState, uniqueSuffix } = require('../../e2e/support/fixtures');
const { startServer } = require('../../e2e/support/server');
const { createApi } = require('../../agents-app/main/helpers/api');

/* The app's own client against the real server and database: a computer takes a job, works with the job's pass and reports it. */

const state = readState();
const BOOT_TIMEOUT_MS = 180000;
const APP_VERSION = '0.1.0';
const BY_ITSELF = { choices: { comment: 'self' } };

let server;
let mongo;
let web;
let adminWeb;
let app;
let pc;
let project;

/* Each computer has a sign-in of its own, which ends when the computer is removed. */
const signedInApp = async () => {
    const session = await login(server.baseURL, emailFor('owner'));
    let kept = { accessToken: session.accessToken, refreshToken: session.refreshToken, userId: session.uid };
    const secrets = {
        accessToken: () => kept.accessToken, refreshToken: () => kept.refreshToken, userId: () => kept.userId,
        setSession: (next) => { kept = next; return { persisted: true }; },
    };
    return createApi({ workspace: () => server.baseURL, secrets });
};

const addComputer = async (name, on = app) => {
    const { outcome, computer } = await on.registerComputer({ installId: crypto.randomUUID(), name, appVersion: APP_VERSION });
    expect(outcome).toBe('ok');
    return String(computer._id);
};

const newAgent = async (name, choices) => {
    const made = await web.post('/api/v2/agents', { name, runsOn: 'computer' });
    expect(made.body).toMatchObject({ status: true });
    const agentId = String(made.body.data._id);
    if (choices) expect((await app.saveChoices(agentId, choices)).outcome).toBe('ok');
    return agentId;
};

const newTask = async (name) => String((await createTask(web, { project, name, user: state.users.owner, companyOwnerId: state.users.owner.userId }))._id);

const startJob = async (agentId, taskId) => {
    const started = await web.post('/api/v2/agents/runs', { agentId, taskId });
    expect(started.body).toMatchObject({ status: true });
    return String(started.body.data._id);
};

const takeJob = async (runId, computerId, on = app) => {
    expect((await on.waitingRuns(computerId)).runs.map((run) => run._id)).toContain(runId);
    expect((await on.takeRun(runId, computerId)).outcome).toBe('ok');
    const passes = await on.getPasses(runId, computerId);
    expect(passes.outcome).toBe('ok');
    return passes;
};

const mcp = async ({ mcpUrl, lead }, name, args) => {
    const res = await fetch(mcpUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${lead.token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    return { status: res.status, answer: body && body.result ? JSON.parse(body.result.content[0].text) : null };
};

const commentsOn = (taskId) => mongo.db(state.companyId).collection('comments').find({ taskId: { $in: [taskId, new ObjectId(taskId)] } }).toArray();

beforeAll(async () => {
    mongo = await MongoClient.connect(resolveMongoUrl());
    server = await startServer({ mongoUrl: resolveMongoUrl(), logFile: path.join(STATE_DIR, 'agents-app-jobs-server.log'), env: { NODE_ENV: 'test' } });
    const owner = await login(server.baseURL, emailFor('owner'));
    const admin = await login(server.baseURL, emailFor('admin'));
    web = createApiClient({ baseURL: server.baseURL, accessToken: owner.accessToken, companyId: state.companyId });
    adminWeb = createApiClient({ baseURL: server.baseURL, accessToken: admin.accessToken, companyId: state.companyId });
    app = await signedInApp();
    expect(app.identity()).toEqual({ companyId: state.companyId, userId: owner.uid });
    project = await createProject(web, { assigneeIds: [owner.uid, admin.uid], createdBy: owner.uid, isPrivate: true });
    pc = await addComputer('DESK-1');
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
    if (server) await server.stop();
    if (mongo) await mongo.close();
}, BOOT_TIMEOUT_MS);

describe('a job on its owner\'s computer', () => {
    it('is taken once, works over MCP alone with its own pass, and its answer is posted once', async () => {
        const agentId = await newAgent('Anna', BY_ITSELF);
        const taskId = await newTask('Write the note');
        const runId = await startJob(agentId, taskId);
        const passes = await takeJob(runId, pc);

        const other = await addComputer('DESK-2');
        expect((await app.takeRun(runId, other)).outcome).toBe('taken');

        expect((await mcp(passes, 'task.get', { taskId })).answer).toMatchObject({ taskId, title: 'Write the note' });
        const asWeb = createApiClient({ baseURL: server.baseURL, accessToken: passes.lead.token, companyId: state.companyId });
        expect((await asWeb.get('/api/v2/agents')).status).toBe(403);

        const answer = `The note is done ${uniqueSuffix()}.`;
        const report = () => app.reportState(runId, pc, { state: 'done', result: answer });
        const atOnce = await Promise.all([report(), report()]);
        expect(atOnce.map(({ outcome }) => outcome)).toContain('ok');
        expect((await report()).outcome).toBe('ok');

        const posted = (await commentsOn(taskId)).filter((comment) => String(comment.message).includes(answer));
        expect(posted).toHaveLength(1);
        expect(posted[0]).toMatchObject({ runId, agentId });
        expect((await mcp(passes, 'task.get', { taskId })).status).toBe(401);
    });

    it('asks first when the agent\'s comments wait for a yes, and posts the answer after it', async () => {
        const agentId = await newAgent('Bella');
        const taskId = await newTask('Answer the client');
        const runId = await startJob(agentId, taskId);
        await takeJob(runId, pc);
        const answer = `Here is the answer ${uniqueSuffix()}.`;
        expect((await app.reportState(runId, pc, { state: 'done', result: answer })).outcome).toBe('ok');
        expect(await commentsOn(taskId)).toEqual([]);

        const [question] = (await app.listQuestions(pc)).questions.filter((one) => one.runId === runId);
        expect((await app.answerProposal(question.proposalId, true)).outcome).toBe('ok');
        expect((await commentsOn(taskId)).map(({ message, runId: by }) => [message, by])).toEqual([[answer, runId]]);
    });

    it('is refused to anyone but the agent\'s owner, an admin too', async () => {
        const agentId = await newAgent('Clara');
        const taskId = await newTask('Do my work');
        const refused = await adminWeb.post('/api/v2/agents/runs', { agentId, taskId });
        expect(refused.status).toBe(409);
        expect(refused.body.statusText).toContain('only Olivia Owner can give it work');
        expect((await app.waitingRuns(pc)).runs.filter((run) => run.agentId === agentId)).toEqual([]);
    });

    it('ends with the computer: once that is removed, its pass opens nothing', async () => {
        const lost = await signedInApp();
        const lostPc = await addComputer('DESK-3', lost);
        const agentId = await newAgent('Dora');
        const taskId = await newTask('Long job');
        const runId = await startJob(agentId, taskId);
        const passes = await takeJob(runId, lostPc, lost);
        expect((await web.delete(`/api/v2/agents/computers/${lostPc}`)).body).toMatchObject({ status: true });
        expect((await mcp(passes, 'task.get', { taskId })).status).toBe(401);
        expect((await lost.sendAlive(lostPc, APP_VERSION)).outcome).toBe('signedOut');
        expect((await app.runDetail(runId)).run.status).toBe('stopped');
    });
});

describe('a team', () => {
    it('is made with new agents, and every one of them gets a pass for its job', async () => {
        const saved = await app.saveTeam({
            name: `Writers ${uniqueSuffix()}`, leadId: 'new:planner', helperIds: ['new:writer'],
            newAgents: [{ key: 'planner', name: 'Petra' }, { key: 'writer', name: 'Wanda' }],
        });
        expect(saved).toMatchObject({ outcome: 'ok', data: { team: { agents: [{ name: 'Petra', role: 'lead', heldBack: null }, { name: 'Wanda', role: 'helper', heldBack: null }] } } });
        const given = await app.giveTeamJob(saved.data.team._id, 'Write a short note');
        expect(given.outcome).toBe('ok');
        const passes = await takeJob(given.data.run._id, pc);
        expect(passes.passes.map(({ role, name }) => [role, name])).toEqual([['lead', 'Petra'], ['helper', 'Wanda']]);
        expect((await app.reportState(given.data.run._id, pc, { state: 'done', result: 'Done.' })).outcome).toBe('ok');
    });
});

describe('a talk with one agent', () => {
    it('is read by its owner alone', async () => {
        const agentId = await newAgent('Ella');
        const talk = await app.startTalk(agentId, pc, 'What can you do?');
        expect(talk.outcome).toBe('ok');
        const runId = talk.run._id;
        expect((await app.getPasses(runId, pc)).outcome).toBe('ok');
        expect((await app.reportState(runId, pc, { state: 'done', result: 'I write notes.' })).outcome).toBe('ok');

        const own = await web.get(`/api/v2/agents/runs/${runId}/talk`);
        expect(own.body.data.turns.map(({ from, text }) => [from, text])).toEqual([['person', 'What can you do?'], ['agent', 'I write notes.']]);
        expect((await adminWeb.get(`/api/v2/agents/runs/${runId}/talk`)).status).toBe(404);
        expect(JSON.stringify((await adminWeb.get(`/api/v2/agents/runs/${runId}`)).body)).not.toMatch(/What can you do|I write notes/);
        expect(JSON.stringify((await adminWeb.get('/api/v2/agents/runs?limit=200')).body)).not.toMatch(/What can you do|I write notes/);
    });
});
