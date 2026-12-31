/* AlianHub Agents 2.4: with personal accounts or AI switched off in the workspace no job starts here, and the app says who can change it. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const strings = require('../agents-app/locales/en.json');
const { createApi } = require('../agents-app/main/helpers/api');
const { createLiveNotes } = require('../agents-app/main/helpers/liveNotes');
const { createJobLoop, PHASE } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { createFreeTalk } = require('../agents-app/main/jobs/freeTalk');
const { createQuestions } = require('../agents-app/main/jobs/questions');
const { createTalk } = require('../agents-app/main/jobs/talk');
const { OUTCOME } = require('../agents-app/main/claude/parser');
const { PATHS } = require('../agents-app/renderer/icons');
const WaitView = require('../agents-app/renderer/waitView');
const { loadRenderer } = require('./support/agentsRenderer');

const PC = 'pc1';
const TEAM = '6f00000000000000000000e1';
const CODES = ['personal_off', 'ai_off'];
const words = (key) => String(key).split('.').reduce((node, part) => (node ? node[part] : undefined), strings);
const settled = () => new Promise((resolve) => { setImmediate(resolve); });

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-off-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const openLoop = ({ runs, held }) => {
    const server = { held };
    const api = {
        waitingRuns: jest.fn(async () => ({ outcome: 'ok', held: server.held, runs: runs.filter((r) => ['queued', 'running'].includes(r.status)).map((r) => ({ ...r })) })),
        takeRun: jest.fn(async (id) => { Object.assign(runs.find((r) => r._id === id), { status: 'running', computerId: PC }); return { outcome: 'ok' }; }),
        getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { token: 'ahp_x', role: 'lead' }, passes: [], mcpUrl: 'http://localhost:4000/mcp' })),
        reportState: jest.fn(async (id, cid, body) => { if (body.state === 'done') runs.find((r) => r._id === id).status = 'done'; return { outcome: 'ok' }; }),
    };
    const startJob = jest.fn(() => ({ done: Promise.resolve({ outcome: OUTCOME.DONE, text: 'Ready.', sessionId: 's1' }), stop: async () => {} }));
    const loop = createJobLoop({
        api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude' }), startJob,
        store: createJobStore({ file: path.join(dir, 'job.json') }), rootFolder: () => path.join(dir, 'Agents'),
        timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} }, now: () => 1800000000000,
    });
    return { loop, api, startJob, server };
};
const cardOf = (loop) => WaitView.waitFor({ phase: 'connected', setupDone: true, folder: { ok: true }, jobs: loop.status() });

describe.each(CODES)('the jobs on this PC while the workspace says %s', (code) => {
    it('starts none and shows why, and starts them by itself once it is allowed again', async () => {
        const { loop, api, startJob, server } = openLoop({ runs: [{ _id: 'r1', status: 'queued', computerId: null, agentName: 'Writer' }], held: code });
        await loop.start();
        expect(api.takeRun).not.toHaveBeenCalled();
        expect(loop.status()).toMatchObject({ phase: PHASE.IDLE, trouble: code });
        expect(cardOf(loop).reason).toBe(code);

        server.held = null;
        await loop.notice('policy');
        await settled();
        expect(startJob).toHaveBeenCalledTimes(1);
        expect(loop.status().trouble).toBeNull();
        expect(cardOf(loop)).toBeNull();
    });

    it('does not take up a job that was resting here', async () => {
        const { loop, api, startJob } = openLoop({ runs: [{ _id: 'r1', status: 'running', computerId: PC, agentName: 'Writer' }], held: code });
        await loop.start();
        expect(api.takeRun).not.toHaveBeenCalled();
        expect(startJob).not.toHaveBeenCalled();
        expect(loop.status()).toMatchObject({ phase: PHASE.RESTING, runId: 'r1', restReason: code, restingUntil: null });
        expect(cardOf(loop).reason).toBe(code);
    });

    it('says who can change it, with one button and an icon the app has', () => {
        const wait = WaitView.waitFor({ phase: 'connected', jobs: { phase: 'idle', trouble: code } });
        expect(words(wait.title.key)).toEqual(expect.any(String));
        expect(words(wait.body.key)).toMatch(/An owner or admin can/);
        expect(words(wait.button.key)).toBe('Try again');
        expect(wait.action).toBe('retry');
        expect(PATHS[wait.icon]).toEqual(expect.any(Array));
        expect(WaitView.heldWords(code)).toBe(wait.body.key);
    });
});

describe('the wait card', () => {
    it('has no such words for another code, so an unknown one never hides a job', async () => {
        expect(WaitView.heldWords('team_busy')).toBeNull();
        expect(WaitView.heldWords(undefined)).toBeNull();
        const { loop, startJob } = openLoop({ runs: [{ _id: 'r1', status: 'queued', computerId: null, agentName: 'Writer' }], held: 'something_new' });
        await loop.start();
        await settled();
        expect(startJob).toHaveBeenCalledTimes(1);
    });
});

describe.each(CODES)('asking for work while the workspace says %s', (code) => {
    const says = () => words(WaitView.heldWords(code));
    const refused = { outcome: 'taken', code };

    it('tells it in the talk, for a new job and for a free helper', async () => {
        const jobs = { status: () => ({ phase: 'idle', runId: null, team: null }), say: () => false, steps: () => ({ steps: [] }), paused: () => false, pause: jest.fn(), carryOn: jest.fn() };
        const freeTalk = createFreeTalk({
            api: { startTalk: async () => refused }, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude' }), rootFolder: () => dir, startJob: jest.fn(), model: () => null,
        });
        const talk = createTalk({ jobs, api: { postTalk: jest.fn(async () => ({ outcome: 'ok' })) }, giveTeamJob: async () => refused, freeTalk });
        const last = (teamId) => talk.snapshot(teamId).entries.slice(-1)[0];

        expect(await talk.send({ to: 'lead', text: 'Plan the week', teamId: TEAM })).toEqual({ outcome: 'failed', key: WaitView.heldWords(code) });
        expect(words(last(TEAM).key)).toBe(says());

        expect((await talk.send({ to: 'helper-1', text: 'Hello', teamId: TEAM, name: 'Checker' })).outcome).toBe('asking');
        await talk.freeSettled();
        expect(words(last(TEAM).key)).toBe(says());
    });

    it('keeps the question open when "Change it" cannot start its new job', async () => {
        const api = { listQuestions: async () => ({ outcome: 'ok', questions: [{ proposalId: 'p1', runId: 'r1', agentId: 'a1' }] }), changeProposal: async () => refused };
        const questions = createQuestions({ api, computerId: () => PC });
        await questions.refresh();
        expect(await questions.change('p1', 'Shorter, please.')).toEqual({ outcome: 'held', key: WaitView.heldWords(code) });
        expect(questions.count()).toBe(1);
    });

    it('tells it under "What do you need done?"', async () => {
        const state = {
            phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme', claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' },
            agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [{ _id: TEAM, name: 'Office', agents: [] }] }, jobs: { phase: 'idle' }, questions: { phase: 'ok', list: [], count: 0 },
        };
        const known = { state: async () => state, giveTeamJob: async () => refused };
        const handlers = {};
        const agents = new Proxy({}, {
            get: (target, name) => {
                if (typeof name !== 'string' || name === 'then') return undefined;
                return (...args) => {
                    if (known[name]) return known[name](...args);
                    if (!name.startsWith('on')) return Promise.resolve(null);
                    handlers[name] = args[0];
                    return undefined;
                };
            },
        });
        const ui = loadRenderer({ agents });
        await ui.settle();
        ui.byId('give-text').value = 'Plan the week';
        ui.byId('give-team').value = TEAM;
        ui.submit('give-form');
        await ui.settle();
        await ui.settle();
        expect(ui.byId('give-message').textContent).toBe(says());
        expect(ui.byId('give-text').value).toBe('Plan the week');

        const lines = () => [ui.byId('jobs-status').textContent, ui.byId('teams-grid').textContent];
        expect(lines()).toEqual([strings.jobs.idle, expect.stringContaining(strings.teams.lineReady)]);
        handlers.onState({ ...state, jobs: { phase: 'idle', trouble: code } });
        expect(lines()).toEqual([expect.stringMatching(/^Resting\. .* switched off\.$/), expect.stringContaining(strings.teams.lineResting)]);
        expect(ui.byId('give-message').textContent).toBe(says());

        handlers.onState({ ...state, jobs: { phase: 'idle', trouble: null } });
        expect(ui.byId('give-message').textContent).toBe('');
        expect(ui.byId('give-text').value).toBe('Plan the week');
    });
});

describe('what AlianHub tells the app', () => {
    it('reads why the jobs wait with the list', async () => {
        const access = `h.${Buffer.from(JSON.stringify({ aud: '6f00000000000000000000c1' })).toString('base64url')}.s`;
        const answers = [{ held: 'personal_off', runs: [{ _id: 'r1' }] }, { runs: [] }];
        const fetchImpl = jest.fn(async () => ({ status: 200, json: async () => ({ status: true, data: answers.shift() }) }));
        const api = createApi({ fetchImpl, secrets: { accessToken: () => access, refreshToken: () => 'r', userId: () => 'u1', setSession: jest.fn() }, workspace: () => 'http://localhost:4000' });
        expect(await api.waitingRuns(PC)).toEqual({ outcome: 'ok', held: 'personal_off', runs: [{ _id: 'r1' }] });
        expect(await api.waitingRuns(PC)).toEqual({ outcome: 'ok', held: null, runs: [] });
    });

    it('hears when an admin changes what the workspace allows', () => {
        const socket = new EventEmitter();
        const tell = socket.emit.bind(socket);
        Object.assign(socket, { emit: () => true, connect: jest.fn() });
        const heard = [];
        createLiveNotes({ io: () => socket, workspace: () => 'http://localhost:4000', identity: () => ({ companyId: 'c1', userId: 'u1' }), token: () => 'value', onNote: (kind) => heard.push(kind) }).connect();
        tell('agentsChanged', { kind: 'policy' });
        expect(heard).toEqual(['policy']);
    });
});
