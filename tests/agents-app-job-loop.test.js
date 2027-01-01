/* AlianHub Agents: the job loop takes this PC's jobs one at a time, never does one twice, and reports how each ended. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createJobLoop, RESUME_PROMPT, PHASE, promptFor } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { OUTCOME } = require('../agents-app/main/claude/parser');

const PC = 'pc1';
const PASS = 'ahp_secret_pass_for_the_test_0001';
const NOW = 1800000000000;

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-loop-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/* A server that holds runs the way task.md describes the routes. */
const fakeServer = (runs) => {
    const states = [];
    const api = {
        failState: null,
        waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: runs.filter((r) => r.status === 'queued' || (r.status === 'running' && r.computerId === PC)).map((r) => ({ ...r })) })),
        takeRun: jest.fn(async (id, cid) => {
            const run = runs.find((r) => r._id === id);
            if (!run) return { outcome: 'gone' };
            if (run.computerId && run.computerId !== cid) return { outcome: 'taken', takenBy: 'Other PC' };
            Object.assign(run, { status: 'running', computerId: cid });
            return { outcome: 'ok', run };
        }),
        getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { token: PASS, role: 'lead' }, passes: [], mcpUrl: 'http://localhost:4000/mcp?companyId=c1' })),
        reportState: jest.fn(async (id, cid, body) => {
            if (api.failState && body.state === api.failState) return { outcome: 'failed' };
            states.push({ id, ...body });
            const run = runs.find((r) => r._id === id);
            if (run && ['done', 'failed'].includes(body.state)) run.status = body.state;
            return { outcome: 'ok' };
        }),
    };
    return { api, states, runs };
};

/* Claude stand-in: each started job ends the way the test says. */
const fakeClaude = (ends) => {
    const started = [];
    const startJob = jest.fn((options) => {
        const end = ends.shift() || { outcome: OUTCOME.DONE, text: 'Done.' };
        let finish;
        const done = new Promise((resolve) => { finish = resolve; });
        const job = {
            options,
            done,
            stop: jest.fn(async () => { finish({ ...end, outcome: OUTCOME.FAILED, stopped: true }); return done; }),
            finish: () => finish({ sessionId: 'sess-1', ...end }),
        };
        started.push(job);
        options.onEvent({ type: 'session', sessionId: end.sessionId || 'sess-1' });
        if (!end.hold) setImmediate(job.finish);
        return job;
    });
    return { startJob, started };
};

const makeLoop = ({ server, claude, ready = async () => ({ ok: true, bin: 'C:\\claude.exe' }), onBusy = jest.fn(), store = createJobStore({ file: path.join(dir, 'job.json') }), ...more }) => {
    const later = jest.fn(() => 1);
    const loop = createJobLoop({
        api: server.api, computerId: () => PC, ready, startJob: claude.startJob, store,
        rootFolder: () => path.join(dir, 'AlianHub Agents'),
        timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: later, clearTimeout: () => {} },
        now: () => NOW, onBusy, ...more,
    });
    return { loop, store, onBusy, later };
};

const queued = (id, extra = {}) => ({ _id: id, status: 'queued', computerId: null, agentName: 'Writer', taskId: `task-${id}`, projectId: 'p1', ...extra });

describe('the job loop', () => {
    it('takes the oldest waiting job, runs it in its own folder, and reports working then done with the answer', async () => {
        const server = fakeServer([queued('r1'), queued('r2')]);
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'Three coupon codes.' }]);
        const { loop, onBusy, store } = makeLoop({ server, claude });
        await loop.start();
        await new Promise((r) => setImmediate(r));
        expect(server.api.takeRun).toHaveBeenCalledWith('r1', PC);
        const options = claude.started[0].options;
        expect(options.cwd).toBe(fs.realpathSync.native(path.join(dir, 'AlianHub Agents', 'r1')));
        expect(options.root).toBe(fs.realpathSync.native(path.join(dir, 'AlianHub Agents')));
        expect(options.copiesRoot).toBe(options.root);
        expect(options.pass).toBe(PASS);
        expect(options.resume).toBeNull();
        expect(options.prompt).toBe(promptFor(queued('r1')));
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }, { id: 'r1', state: 'done', result: 'Three coupon codes.' }]);
        expect(onBusy.mock.calls.map((c) => c[0])).toEqual([true, false]);
        expect(store.get()).toBeNull();
    });

    it('opens the job with the workspace\'s master rules and keeps the lead\'s limit on files', async () => {
        const RULES = 'These rules come first.\n\nNever share client names.';
        const server = fakeServer([queued('r1')]);
        server.api.getPasses.mockResolvedValue({ outcome: 'ok', lead: { token: PASS, role: 'lead', files: 'never' }, passes: [], mcpUrl: 'http://localhost:4000/mcp?companyId=c1', rules: RULES });
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'Done.' }]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        await new Promise((r) => setImmediate(r));
        const { options } = claude.started[0];
        expect(options.instructions).toBe(RULES);
        expect(options.files).toEqual({ '': 'off' });
        expect(options.tools).toBe('Agent');
        expect(options.prompt).toBe(promptFor(queued('r1'), null, 3, [], { filesOff: true }));
        expect(options.prompt).toMatch(/You may not open or change files on this computer/);
    });

    it('runs a "Change it" job like any other, with the first request and the person\'s change in its prompt', async () => {
        const change = { proposalId: 'p1', fromRunId: 'r0', words: 'Make it two lines.', was: 'Writer wants to post its answer on the task' };
        const server = fakeServer([queued('r1', { trigger: 'change', note: 'Write the intro.', change })]);
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'Two lines now.' }]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        await new Promise((r) => setImmediate(r));
        const { prompt } = claude.started[0].options;
        expect(prompt).toMatch(/task-r1/);
        expect(prompt).toMatch(/The message that started this job: Write the intro\./);
        expect(prompt).toMatch(/What you asked: Writer wants to post its answer on the task/);
        expect(prompt).toMatch(/"Change it"\. Their words: Make it two lines\./);
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }, { id: 'r1', state: 'done', result: 'Two lines now.' }]);
        expect(promptFor(queued('r2'))).not.toMatch(/Change it/);
    });

    it('asks every job, a "Change it" job too, for the answer alone, naming the files it made, with no words about the task before or after it', () => {
        const change = { words: 'Make it one line in French.', was: 'Asker wants to post its answer on the task' };
        [promptFor(queued('r1')), promptFor(queued('r2', { trigger: 'change', change }))].forEach((prompt) => {
            expect(prompt).toMatch(/your final message is posted on the task for you, word for word\. Make it the answer in plain words\./);
            expect(prompt).toMatch(/If you made or changed files, say which ones and what is in them, in a line or two\./);
            expect(prompt).toMatch(/nothing before the answer about the task or the change, such as "The task asks…" or "Here is the answer", no account of the steps you took, and nothing after it, such as "Posting"\./);
            expect(prompt).not.toMatch(/what you did/);
        });
    });

    it('tells Claude not to post the comment itself', () => {
        expect(promptFor(queued('r1'))).toMatch(/Do not post your result as a comment yourself/);
        expect(promptFor(queued('r1'))).toMatch(/task-r1/);
    });

    it('skips a job another PC won', async () => {
        const server = fakeServer([queued('r1', { status: 'queued' })]);
        server.api.takeRun.mockResolvedValueOnce({ outcome: 'taken', takenBy: 'Laptop' });
        const claude = fakeClaude([]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        expect(claude.startJob).not.toHaveBeenCalled();
        expect(server.states).toEqual([]);
    });

    it('runs one job at a time', async () => {
        const server = fakeServer([queued('r1'), queued('r2')]);
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'A', hold: true }]);
        const { loop } = makeLoop({ server, claude });
        const first = loop.start();
        await new Promise((r) => setTimeout(r, 20));
        await loop.notice('run.waiting');
        await loop.check();
        expect(claude.startJob).toHaveBeenCalledTimes(1);
        expect(loop.status().phase).toBe(PHASE.WORKING);
        claude.started[0].finish();
        await first;
        expect(claude.startJob).toHaveBeenCalledTimes(2);
        expect(server.states.filter((s) => s.state === 'done').map((s) => s.id)).toEqual(['r1', 'r2']);
    });

    it('does not lose a job notice that arrives while it is already checking', async () => {
        const runs = [];
        const server = fakeServer(runs);
        let release;
        server.api.waitingRuns.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ outcome: 'ok', runs: [] }); }));
        const claude = fakeClaude([]);
        const { loop } = makeLoop({ server, claude });
        const first = loop.start();
        await new Promise((r) => setImmediate(r));
        runs.push(queued('r1'));
        await loop.notice('run.waiting');
        release();
        await first;
        expect(server.api.takeRun).toHaveBeenCalledWith('r1', PC);
        expect(server.states.filter((s) => s.state === 'done').map((s) => s.id)).toEqual(['r1']);
    });

    it('does not take a job while Claude is not ready here', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude([]);
        const { loop } = makeLoop({ server, claude, ready: async () => ({ ok: false }) });
        await loop.start();
        expect(server.api.takeRun).not.toHaveBeenCalled();
        expect(loop.status().phase).toBe(PHASE.NOT_READY);
    });

    it('after a restart takes its own running job again and carries on the same conversation', async () => {
        const server = fakeServer([{ ...queued('r1'), status: 'running', computerId: PC }, queued('r2')]);
        const store = createJobStore({ file: path.join(dir, 'job.json') });
        store.set({ runId: 'r1', sessionId: 'sess-old', folder: 'x' });
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'Finished.' }]);
        const { loop } = makeLoop({ server, claude, store });
        await loop.start();
        expect(server.api.takeRun).toHaveBeenCalledWith('r1', PC);
        expect(claude.started[0].options.resume).toBe('sess-old');
        expect(claude.started[0].options.prompt).toBe(RESUME_PROMPT);
        expect(server.states.filter((s) => s.state === 'done')).toEqual([{ id: 'r1', state: 'done', result: 'Finished.' }]);
    });

    it('keeps the conversation id on disk, and never the pass', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'x', hold: true, sessionId: 'sess-77' }]);
        const { loop } = makeLoop({ server, claude });
        const running = loop.start();
        await new Promise((r) => setTimeout(r, 20));
        const onDisk = fs.readFileSync(path.join(dir, 'job.json'), 'utf8');
        expect(JSON.parse(onDisk)).toEqual(expect.objectContaining({ runId: 'r1', sessionId: 'sess-77' }));
        expect(onDisk).not.toContain(PASS);
        claude.started[0].finish();
        await running;
    });

    it('rests when the plan is used up, with the time it is back, and carries on after it', async () => {
        const resetsAt = NOW + 3600 * 1000;
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude([{ outcome: OUTCOME.LIMIT, resetsAt, sessionId: 'sess-1' }, { outcome: OUTCOME.DONE, text: 'Back and done.' }]);
        let now = NOW;
        const store = createJobStore({ file: path.join(dir, 'job.json') });
        const loop = createJobLoop({
            api: server.api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'c' }), startJob: claude.startJob, store,
            rootFolder: () => dir, timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} }, now: () => now,
        });
        await loop.start();
        expect(server.states[1]).toEqual({ id: 'r1', state: 'resting', reason: 'plan_limit', resumeAt: resetsAt });
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, restingUntil: resetsAt }));
        await loop.check();
        expect(claude.startJob).toHaveBeenCalledTimes(1);
        now = resetsAt + 1;
        await loop.check();
        expect(claude.started[1].options.resume).toBe('sess-1');
        expect(server.states.filter((s) => s.state === 'done')).toEqual([{ id: 'r1', state: 'done', result: 'Back and done.' }]);
    });

    it('rests when Claude is signed out, and fails a plan without Claude Code in plain words', async () => {
        const server = fakeServer([queued('r1'), queued('r2')]);
        const claude = fakeClaude([{ outcome: OUTCOME.SIGNED_OUT }]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        expect(server.states[1]).toEqual(expect.objectContaining({ id: 'r1', state: 'resting', reason: 'claude_signed_out' }));

        const server2 = fakeServer([queued('r3')]);
        const { loop: loop2 } = makeLoop({ server: server2, claude: fakeClaude([{ outcome: OUTCOME.PLAN }]), store: createJobStore({ file: path.join(dir, 'job2.json') }) });
        await loop2.start();
        expect(server2.states[1]).toEqual({ id: 'r3', state: 'failed', reason: expect.stringMatching(/Claude Pro, Max, Team or Enterprise/) });
    });

    it('fails a job in plain words when Claude errs or gives no answer', async () => {
        const server = fakeServer([queued('r1'), queued('r2')]);
        const claude = fakeClaude([{ outcome: OUTCOME.FAILED, text: 'stack trace', sessionId: 's' }, { outcome: OUTCOME.DONE, text: '  ' }]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        await loop.check();
        const ends = server.states.filter((s) => s.state === 'failed');
        expect(ends.map((s) => s.reason)).toEqual(['Claude Code stopped with an error and couldn’t finish the job.', 'The job ended without an answer.']);
        expect(JSON.stringify(ends)).not.toContain('stack trace');
    });

    it('keeps a finished job\'s answer until the server has it, and never runs it again', async () => {
        const server = fakeServer([queued('r1')]);
        server.api.failState = 'done';
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'The answer.' }]);
        const { loop, store } = makeLoop({ server, claude });
        await loop.start();
        expect(store.get()).toEqual(expect.objectContaining({ runId: 'r1', finished: { state: 'done', result: 'The answer.' } }));
        server.api.failState = null;
        await loop.check();
        expect(server.states.filter((s) => s.state === 'done')).toEqual([{ id: 'r1', state: 'done', result: 'The answer.' }]);
        expect(claude.startJob).toHaveBeenCalledTimes(1);
        expect(store.get()).toBeNull();
    });

    it('stops the job a person stopped, without reporting it', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'x', hold: true }]);
        const { loop, store } = makeLoop({ server, claude });
        const running = loop.start();
        await new Promise((r) => setTimeout(r, 20));
        await loop.notice('run.stop', { runId: 'other' });
        expect(claude.started[0].stop).not.toHaveBeenCalled();
        await loop.notice('run.stop', { runId: 'r1' });
        await running;
        expect(claude.started[0].stop).toHaveBeenCalled();
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }]);
        expect(store.get()).toBeNull();
    });

    it('on sign-out stops the job but keeps its record for the next sign-in', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'x', hold: true }]);
        const { loop, store } = makeLoop({ server, claude });
        const running = loop.start();
        await new Promise((r) => setTimeout(r, 20));
        await loop.halt();
        await running;
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }]);
        expect(store.get()).toEqual(expect.objectContaining({ runId: 'r1', sessionId: 'sess-1' }));
        expect(loop.status().phase).toBe(PHASE.OFF);
        await loop.check();
        expect(claude.startJob).toHaveBeenCalledTimes(1);
    });

    it('forgets a kept job the server no longer has open for this PC', async () => {
        const server = fakeServer([]);
        const store = createJobStore({ file: path.join(dir, 'job.json') });
        store.set({ runId: 'gone', sessionId: 's' });
        const { loop } = makeLoop({ server, claude: fakeClaude([]), store });
        await loop.start();
        expect(store.get()).toBeNull();
        expect(loop.status().phase).toBe(PHASE.IDLE);
    });

    it('leaves a job running when no pass comes, to try again later', async () => {
        const server = fakeServer([queued('r1')]);
        server.api.getPasses.mockResolvedValueOnce({ outcome: 'failed', lead: null, passes: [] });
        const claude = fakeClaude([]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        expect(claude.startJob).not.toHaveBeenCalled();
        expect(server.states).toEqual([]);
    });

    it.each(['takeRun', 'getPasses'])('goes on with the next job when AlianHub refuses one (%s), and does not ask again at once', async (call) => {
        const server = fakeServer([queued('r1'), queued('r2')]);
        server.api[call].mockResolvedValueOnce({ outcome: 'refused' });
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'The second job.' }]);
        const { loop } = makeLoop({ server, claude });
        await loop.start();
        expect(server.states).toEqual([{ id: 'r2', state: 'working' }, { id: 'r2', state: 'done', result: 'The second job.' }]);

        const alone = fakeServer([queued('r3')]);
        alone.api[call].mockResolvedValue({ outcome: 'refused' });
        const { loop: loop3, later } = makeLoop({ server: alone, claude, store: createJobStore({ file: path.join(dir, 'job3.json') }) });
        await loop3.start();
        expect(alone.api[call]).toHaveBeenCalledTimes(1);
        expect(later).not.toHaveBeenCalled();
        expect(loop3.status()).toEqual(expect.objectContaining({ phase: PHASE.IDLE, runId: null }));
    });
});

describe('an open job whose agent is switched off on this PC', () => {
    const MAYA = 'agent-maya';
    const SAM = 'agent-sam';
    const openJob = () => ({ ...queued('r1', { agentId: MAYA, agentName: 'Maya' }), status: 'running', computerId: PC });
    const switchedOff = (server) => {
        const off = new Set([MAYA]);
        const take = server.api.takeRun.getMockImplementation();
        server.api.takeRun.mockImplementation(async (...args) => {
            const taken = await take(...args);
            return off.has(taken.run.agentId) ? { ...taken, code: 'agent_off' } : taken;
        });
        return off;
    };

    it('waits without holding up the other jobs, and goes on in the same conversation when the agent is switched on again', async () => {
        const server = fakeServer([openJob(), queued('r2', { agentId: SAM })]);
        const off = switchedOff(server);
        const store = createJobStore({ file: path.join(dir, 'job.json') });
        store.set({ runId: 'r1', sessionId: 'sess-maya', files: { made: [], changed: [] } });
        const claude = fakeClaude([{ outcome: OUTCOME.DONE, text: 'From Sam.', sessionId: 'sess-sam' }, { outcome: OUTCOME.DONE, text: 'From Maya.' }]);
        const { loop } = makeLoop({ server, claude, store });
        await loop.start();
        expect(server.states).toEqual([{ id: 'r2', state: 'working' }, { id: 'r2', state: 'done', result: 'From Sam.' }]);

        await loop.check();
        expect(claude.started).toHaveLength(1);
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.IDLE, runId: null }));

        off.clear();
        await loop.notice('agents.changed');
        expect(claude.started[1].options).toEqual(expect.objectContaining({ resume: 'sess-maya', prompt: RESUME_PROMPT }));
        expect(server.states.slice(-1)).toEqual([{ id: 'r1', state: 'done', result: 'From Maya.' }]);
        expect(store.get()).toBeNull();
    });

    it('is not asked for again and again, and shows no rest', async () => {
        const server = fakeServer([openJob()]);
        switchedOff(server);
        const claude = fakeClaude([]);
        const { loop, later } = makeLoop({ server, claude });
        await loop.start();
        expect(claude.startJob).not.toHaveBeenCalled();
        expect(server.api.takeRun).toHaveBeenCalledTimes(1);
        expect(later).not.toHaveBeenCalled();
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.IDLE, runId: null, restReason: null }));
    });

    it('leaves nothing behind when it is stopped in AlianHub meanwhile', async () => {
        const job = openJob();
        const server = fakeServer([job, queued('r2', { agentId: SAM })]);
        switchedOff(server);
        const store = createJobStore({ file: path.join(dir, 'job.json') });
        store.set({ runId: 'r1', sessionId: 'sess-maya' });
        const { loop } = makeLoop({ server, claude: fakeClaude([]), store });
        await loop.start();
        expect(JSON.parse(fs.readFileSync(path.join(dir, 'job.json'), 'utf8')).others).toEqual([{ runId: 'r1', sessionId: 'sess-maya' }]);
        job.status = 'stopped';
        await loop.check();
        expect(fs.existsSync(path.join(dir, 'job.json'))).toBe(false);
    });
});

describe('the job store', () => {
    it('keeps each open job\'s own record, and only the jobs that are still open', () => {
        const file = path.join(dir, 'kept', 'job.json');
        const store = createJobStore({ file });
        expect(store.open('r1')).toBeNull();
        expect(fs.existsSync(file)).toBe(false);
        store.set({ runId: 'r1', sessionId: 's1', pass: PASS });
        expect(store.open('r2')).toBeNull();
        store.set({ runId: 'r2', sessionId: 's2' });
        expect(createJobStore({ file }).open('r1')).toEqual({ runId: 'r1', sessionId: 's1' });
        expect(store.get()).toEqual({ runId: 'r1', sessionId: 's1' });
        store.clear();
        expect(store.get()).toBeNull();
        expect(store.open('r2')).toEqual({ runId: 'r2', sessionId: 's2' });
        store.keepOnly(['r2', 'r3']);
        expect(store.get()).toEqual({ runId: 'r2', sessionId: 's2' });
        store.keepOnly([]);
        expect(fs.existsSync(file)).toBe(false);
    });
});
