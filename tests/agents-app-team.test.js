/* AlianHub Agents: a team job is one conversation, the lead and each helper with its own pass, never in an argument. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const team = require('../agents-app/main/claude/team');
const { startJob } = require('../agents-app/main/claude/runner');
const { createJobLoop, PHASE, RESUME_PROMPT } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { OUTCOME, KIND } = require('../agents-app/main/claude/parser');

const PC = 'pc1';
const NOW = 1800000000000;
const MCP = 'http://localhost:4000/mcp?companyId=c1';
const LEAD = 'ahp_lead_pass_for_the_test_00001';
const RESEARCHER = 'ahp_researcher_pass_for_the_test_1';
const WRITER = 'ahp_writer_pass_for_the_test_00001';

const passes = [
    { agentId: 'a-lead', name: 'Planner', role: 'lead', token: LEAD },
    { agentId: 'a-res', name: 'Researcher', role: 'helper', token: RESEARCHER },
    { agentId: 'a-wri', name: 'Writer Bee', role: 'helper', token: WRITER },
];

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-team-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('a team as Claude Code sees it', () => {
    it('gives each helper its own key, pass name and server, and leaves out those the server held back', () => {
        const planned = team.planTeam({ passes, left: [{ agentId: 'a-off', heldBack: 'off' }] });
        expect(planned.lead).toEqual({ agentId: 'a-lead', name: 'Planner', token: LEAD, about: null, filesOff: false });
        expect(planned.helpers.map((h) => [h.key, h.envName, h.server])).toEqual([
            ['researcher', 'AH_PASS_RESEARCHER', 'ah_researcher'],
            ['writer-bee', 'AH_PASS_WRITER_BEE', 'ah_writer_bee'],
        ]);
        expect(planned.left).toEqual([{ agentId: 'a-off', heldBack: 'off' }]);
    });

    it('keeps keys unique and away from names Claude Code uses itself', () => {
        const taken = new Set();
        expect(['Writer', 'writer', 'Lead', '!!!', 'General purpose'].map((n) => team.helperKey(n, taken))).toEqual(['writer', 'writer-2', 'lead-helper', 'helper', 'general-purpose-helper']);
    });

    it('names each pass only as ${AH_PASS_…} and gives each helper only its own AlianHub server', () => {
        const planned = team.planTeam({ passes });
        const agents = team.helperAgents(planned, MCP, { model: 'haiku' });
        const text = JSON.stringify(agents);
        [LEAD, RESEARCHER, WRITER].forEach((secret) => expect(text).not.toContain(secret));
        expect(agents.researcher.mcpServers).toEqual([{ ah_researcher: { type: 'http', url: MCP, headers: { Authorization: 'Bearer ${AH_PASS_RESEARCHER}' } } }]);
        expect(agents.researcher.tools).toContain('mcp__ah_researcher');
        expect(agents.researcher.disallowedTools).toEqual(expect.arrayContaining(['Agent', 'mcp__alianhub', 'mcp__ah_writer_bee']));
        expect(agents.researcher.model).toBe('haiku');
        expect(team.helperPasses(planned)).toEqual({ AH_PASS_RESEARCHER: RESEARCHER, AH_PASS_WRITER_BEE: WRITER });
    });

    it('tells the lead its helpers and how many may work at once, kept between 1 and 5', () => {
        const planned = team.planTeam({ passes });
        expect(team.leadLines(planned, 2).join('\n')).toMatch(/"researcher" \(Researcher\), "writer-bee" \(Writer Bee\)[\s\S]*Never have more than 2 helpers/);
        expect(team.leadLines(planned, 1).join('\n')).toMatch(/more than 1 helper at work/);
        expect([0, 1, 3, 9, 'x', 2.6].map(team.clampAtOnce)).toEqual([1, 1, 3, 5, 3, 3]);
    });

    it('starts one program with every pass in its environment only, and the fence allows each helper server', () => {
        const child = new EventEmitter();
        child.stdout = new PassThrough();
        child.stderr = new PassThrough();
        child.stdin = new PassThrough();
        const spawnImpl = jest.fn(() => child);
        const planned = team.planTeam({ passes });
        startJob({
            bin: 'C:\\claude.exe', cwd: 'D:\\Agents\\job', mcpUrl: MCP, prompt: 'Lead the team.', runtime: 'C:\\e.exe', hookFile: 'C:\\h.js',
            baseEnv: { PATH: 'x', AH_PASS_STALE: 'old' }, spawnImpl, tmpDir: dir, ...team.teamJobOptions({ team: planned, mcpUrl: MCP }),
        });
        const [, args, options] = spawnImpl.mock.calls[0];
        const joined = args.join(' ');
        [LEAD, RESEARCHER, WRITER].forEach((secret) => expect(joined).not.toContain(secret));
        const agentsFile = args[args.indexOf('--agents') + 1];
        expect(path.dirname(path.dirname(agentsFile))).toBe(dir);
        const written = fs.readFileSync(agentsFile, 'utf8');
        expect(JSON.parse(written)).toEqual(expect.objectContaining({ researcher: expect.any(Object), 'writer-bee': expect.any(Object) }));
        [LEAD, RESEARCHER, WRITER].forEach((secret) => expect(written).not.toContain(secret));
        expect(JSON.parse(args[args.indexOf('--settings') + 1]).permissions.allow).toEqual(expect.arrayContaining(['mcp__alianhub', 'mcp__ah_researcher', 'mcp__ah_writer_bee']));
        expect(options.env).toEqual(expect.objectContaining({ AH_PASS_LEAD: LEAD, AH_PASS_RESEARCHER: RESEARCHER, AH_PASS_WRITER_BEE: WRITER }));
        expect(options.env.AH_PASS_STALE).toBeUndefined();
    });
});

const fakeServer = (runs, { passesFor = () => ({ passes, left: [] }) } = {}) => {
    const states = [];
    const api = {
        waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: runs.filter((r) => r.status === 'queued' || (r.status === 'running' && r.computerId === PC)).map((r) => ({ ...r })) })),
        takeRun: jest.fn(async (id, cid) => {
            const run = runs.find((r) => r._id === id);
            Object.assign(run, { status: 'running', computerId: cid });
            return { outcome: 'ok', code: null, run };
        }),
        getPasses: jest.fn(async (id) => {
            const answer = passesFor(id);
            return { outcome: 'ok', lead: answer.passes[0], passes: answer.passes, left: answer.left, mcpUrl: MCP };
        }),
        reportState: jest.fn(async (id, cid, body) => {
            states.push({ id, ...body });
            const run = runs.find((r) => r._id === id);
            if (run && ['done', 'failed'].includes(body.state)) run.status = body.state;
            return { outcome: 'ok' };
        }),
    };
    return { api, states, runs };
};

const fakeClaude = (script = []) => {
    const started = [];
    const startJob = jest.fn((options) => {
        const plan = script.shift() || {};
        let finish;
        const done = new Promise((resolve) => { finish = resolve; });
        const job = {
            options, done,
            stop: jest.fn(async () => { finish({ outcome: OUTCOME.FAILED, sessionId: 'sess-1', stopped: true }); return done; }),
            finish: (end = { outcome: OUTCOME.DONE, text: 'Done.' }) => finish({ sessionId: 'sess-1', ...end }),
        };
        started.push(job);
        options.onEvent({ type: 'session', sessionId: 'sess-1' });
        (plan.steps || []).forEach((step) => options.onEvent(step));
        if (plan.end) setImmediate(() => job.finish(plan.end));
        return job;
    });
    return { startJob, started };
};

const teamRun = (id, extra = {}) => ({ _id: id, status: 'queued', computerId: null, agentName: 'Planner', teamId: 't1', team: { _id: 't1', name: 'Blog team' }, note: 'Write the blog post', ...extra });

const makeLoop = ({ server, claude, timers, now = () => NOW, ...rest }) => createJobLoop({
    api: server.api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'C:\\claude.exe' }), startJob: claude.startJob,
    store: createJobStore({ file: path.join(dir, 'job.json') }), rootFolder: () => path.join(dir, 'Agents'),
    timers: timers || { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} },
    now, ...rest,
});

const tick = () => new Promise((r) => setImmediate(r));

describe('a team job on this PC', () => {
    it('starts the lead with its helpers, tells it the limit from Settings, and shows who is in the team', async () => {
        const server = fakeServer([teamRun('r1')], { passesFor: () => ({ passes, left: [{ agentId: 'a-off', heldBack: 'off' }] }) });
        const claude = fakeClaude();
        const loop = makeLoop({ server, claude, helpersAtOnce: () => 2 });
        loop.start();
        await tick();
        await tick();
        const { options } = claude.started[0];
        expect(options.pass).toBe(LEAD);
        expect(Object.keys(options.agents)).toEqual(['researcher', 'writer-bee']);
        expect(options.helperPasses).toEqual({ AH_PASS_RESEARCHER: RESEARCHER, AH_PASS_WRITER_BEE: WRITER });
        expect(options.helperServers).toEqual(['ah_researcher', 'ah_writer_bee']);
        expect(options.prompt).toMatch(/Your helpers: "researcher" \(Researcher\), "writer-bee" \(Writer Bee\)/);
        expect(options.prompt).toMatch(/Never have more than 2 helpers/);
        expect(options.prompt).toMatch(/Write the blog post/);
        expect(loop.status().team).toEqual(expect.objectContaining({
            runId: 'r1', teamId: 't1', teamName: 'Blog team', atOnce: 2, left: [{ agentId: 'a-off', heldBack: 'off' }],
            roster: [{ key: 'lead', agentId: 'a-lead', name: 'Planner', role: 'lead' }, { key: 'researcher', agentId: 'a-res', name: 'Researcher', role: 'helper' }, { key: 'writer-bee', agentId: 'a-wri', name: 'Writer Bee', role: 'helper' }],
        }));
        expect(JSON.stringify(loop.status())).not.toContain(LEAD);
        claude.started[0].finish();
        await tick();
        await tick();
        expect(server.states.map((s) => s.state)).toEqual(['working', 'done']);
    });

    it('sends every step to the screen at once, stamped, and keeps them for "See it from the start"', async () => {
        const server = fakeServer([teamRun('r1')]);
        const steps = [
            { type: 'step', agent: 'lead', kind: KIND.HELPER_STARTS, helper: 'researcher', text: 'Look it up' },
            { type: 'step', agent: 'researcher', kind: KIND.READING, file: 'notes.txt' },
        ];
        const claude = fakeClaude([{ steps }]);
        const onStep = jest.fn();
        const loop = makeLoop({ server, claude, onStep });
        loop.start();
        await tick();
        await tick();
        expect(onStep.mock.calls.map(([step, runId]) => [step.kind, step.at, runId])).toEqual([['helperStarts', NOW, 'r1'], ['reading', NOW, 'r1']]);
        expect(loop.steps()).toEqual(expect.objectContaining({ runId: 'r1', steps: [expect.objectContaining({ kind: 'helperStarts' }), expect.objectContaining({ kind: 'reading' })], lastStepAt: NOW }));
        claude.started[0].finish();
        await tick();
        await tick();
        expect(loop.steps().steps.pop()).toEqual(expect.objectContaining({ kind: 'jobDone' }));
    });

    it('does not start a second job of a busy team and says what it waits for', async () => {
        const server = fakeServer([teamRun('r2', { waitsFor: 'team' }), teamRun('r3')]);
        server.api.takeRun.mockResolvedValueOnce({ outcome: 'taken', code: 'team_busy', run: null, takenBy: null });
        const claude = fakeClaude();
        const loop = makeLoop({ server, claude });
        await loop.start();
        await tick();
        expect(server.api.takeRun).toHaveBeenCalledTimes(1);
        expect(server.api.takeRun).toHaveBeenCalledWith('r3', PC);
        expect(claude.startJob).not.toHaveBeenCalled();
        expect(loop.status().waiting).toEqual([{ runId: 'r2', teamId: 't1', waitsFor: 'team' }, { runId: 'r3', teamId: 't1', waitsFor: 'team' }]);
    });
});

describe('when work has to wait', () => {
    it('rests without internet, and tells no internet apart from AlianHub being down', async () => {
        const server = fakeServer([teamRun('r1')]);
        const claude = fakeClaude([{ end: { outcome: OUTCOME.OFFLINE, text: 'API Error: Connection error.' } }]);
        let online = true;
        const loop = makeLoop({ server, claude, isOnline: async () => online });
        await loop.start();
        await tick();
        await tick();
        expect(server.states[1]).toEqual(expect.objectContaining({ state: 'resting', reason: 'offline' }));

        server.api.waitingRuns.mockResolvedValue({ outcome: 'failed', runs: [] });
        await loop.check();
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, trouble: 'server_down', restReason: 'server_down' }));
        online = false;
        await loop.check();
        expect(loop.status()).toEqual(expect.objectContaining({ trouble: 'offline', restReason: 'offline' }));
    });

    it('rests while the PC sleeps and carries on in the same conversation after it wakes', async () => {
        const server = fakeServer([teamRun('r1')]);
        const claude = fakeClaude();
        const later = [];
        const timers = { setInterval: () => 1, clearInterval: () => {}, setTimeout: (fn) => { later.push(fn); return later.length; }, clearTimeout: () => {} };
        const loop = makeLoop({ server, claude, timers });
        loop.start();
        await tick();
        await tick();
        await loop.suspend();
        expect(server.states.pop()).toEqual(expect.objectContaining({ state: 'resting', reason: 'asleep' }));
        expect(loop.status().restReason).toBe('asleep');
        loop.resumed();
        expect(loop.status().wokeAt).toBe(NOW);
        later.splice(0).forEach((fn) => fn());
        await tick();
        await tick();
        expect(claude.started).toHaveLength(2);
        expect(claude.started[1].options).toEqual(expect.objectContaining({ resume: 'sess-1', prompt: RESUME_PROMPT }));
    });

    it('carries on by itself when the plan is back', async () => {
        let clock = NOW;
        const server = fakeServer([teamRun('r1')]);
        const until = NOW + 60 * 60 * 1000;
        const claude = fakeClaude([{ end: { outcome: OUTCOME.LIMIT, resetsAt: until } }]);
        const wakes = [];
        const timers = { setInterval: () => 1, clearInterval: () => {}, setTimeout: (fn, ms) => { wakes.push({ fn, ms }); return wakes.length; }, clearTimeout: () => {} };
        const loop = makeLoop({ server, claude, timers, now: () => clock });
        await loop.start();
        await tick();
        await tick();
        expect(server.states[1]).toEqual(expect.objectContaining({ state: 'resting', reason: 'plan_limit', resumeAt: until }));
        const wake = wakes.find((w) => w.ms > 60 * 60 * 1000 - 1);
        expect(wake).toBeDefined();
        clock = until + 1000;
        wake.fn();
        await tick();
        await tick();
        expect(claude.started[1].options).toEqual(expect.objectContaining({ resume: 'sess-1', prompt: RESUME_PROMPT }));
    });
});
