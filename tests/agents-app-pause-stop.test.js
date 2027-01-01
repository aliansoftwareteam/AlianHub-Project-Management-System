/* AlianHub Agents: pause, carry on and stop. Pause keeps the conversation, stop keeps the files and says what was done, and no program is left. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { createJobLoop, RESUME_PROMPT, PHASE } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { startJob } = require('../agents-app/main/claude/runner');
const { OUTCOME, KIND } = require('../agents-app/main/claude/parser');

const PC = 'pc1';
const tick = () => new Promise((r) => setTimeout(r, 20));

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-pause-')); });
// Windows lets go of an ended program's folder a little later, and only the promised delete tries again.
afterEach(() => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));

const fakeServer = (runs) => {
    const states = [];
    const api = {
        waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: runs.filter((r) => r.status === 'queued' || (r.status === 'running' && r.computerId === PC)).map((r) => ({ ...r })) })),
        takeRun: jest.fn(async (id, cid) => {
            const run = runs.find((r) => r._id === id);
            Object.assign(run, { status: 'running', computerId: cid });
            return { outcome: 'ok', run };
        }),
        getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { token: 'ahp_test_pass', role: 'lead' }, passes: [], mcpUrl: 'http://localhost:4000/mcp' })),
        reportState: jest.fn(async (id, cid, body) => {
            states.push({ id, ...body });
            const run = runs.find((r) => r._id === id);
            if (run && ['done', 'failed'].includes(body.state)) run.status = body.state;
            return { outcome: 'ok' };
        }),
        stopRun: jest.fn(async (id) => {
            const run = runs.find((r) => r._id === id);
            if (run) run.status = 'stopped';
            return { outcome: 'ok' };
        }),
    };
    return { api, states, runs };
};

const fakeClaude = () => {
    const started = [];
    const startJob = jest.fn((options) => {
        let finish;
        const done = new Promise((resolve) => { finish = resolve; });
        const job = {
            options,
            done,
            stop: jest.fn(async () => { finish({ outcome: OUTCOME.FAILED, sessionId: 'sess-1', stopped: true }); return done; }),
            finish: (end) => finish({ sessionId: 'sess-1', ...end }),
        };
        started.push(job);
        options.onEvent({ type: 'session', sessionId: 'sess-1' });
        return job;
    });
    return { startJob, started };
};

const makeLoop = ({ server, claude, checkFolder, paused = false }) => {
    const store = createJobStore({ file: path.join(dir, 'job.json') });
    const written = [];
    const onPaused = jest.fn();
    const loop = createJobLoop({
        api: server.api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude.exe' }), startJob: claude.startJob, store,
        rootFolder: () => path.join(dir, 'Clients'), checkFolder, paused, onPaused,
        records: { write: (runId, record) => written.push({ runId, ...record }) },
        timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} },
    });
    return { loop, store, written, onPaused };
};

const queued = (id) => ({ _id: id, status: 'queued', computerId: null, agentName: 'Writer', taskId: `task-${id}` });

describe('pause and carry on', () => {
    it('pause ends the job\'s Claude, keeps the conversation and rests as paused; carry on resumes it', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        const { loop, store, onPaused } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        await loop.pause();
        await first;
        expect(claude.started[0].stop).toHaveBeenCalled();
        expect(onPaused).toHaveBeenCalledWith(true);
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }, { id: 'r1', state: 'resting', reason: 'paused', resumeAt: undefined }]);
        expect(store.get()).toEqual(expect.objectContaining({ runId: 'r1', sessionId: 'sess-1', restReason: 'paused' }));
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, restReason: 'paused', paused: true, runId: 'r1' }));

        await loop.check();
        expect(claude.startJob).toHaveBeenCalledTimes(1);

        const again = loop.carryOn();
        await tick();
        expect(onPaused).toHaveBeenLastCalledWith(false);
        expect(claude.startJob).toHaveBeenCalledTimes(2);
        expect(claude.started[1].options.resume).toBe('sess-1');
        expect(claude.started[1].options.prompt).toBe(RESUME_PROMPT);
        claude.started[1].finish({ outcome: OUTCOME.DONE, text: 'Done.' });
        await again;
        expect(server.states.slice(-2)).toEqual([{ id: 'r1', state: 'working' }, { id: 'r1', state: 'done', result: 'Done.' }]);
    });

    it('takes no new job while paused, even after a restart', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        const { loop } = makeLoop({ server, claude, paused: true });
        await loop.start();
        expect(claude.startJob).not.toHaveBeenCalled();
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, restReason: 'paused' }));
    });
});

describe('stop', () => {
    it('stops the job as a person\'s stop, keeps the files and says which were made or changed and what did not happen', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        const { loop, store, written } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        const { options } = claude.started[0];
        fs.writeFileSync(path.join(options.root, 'brief.txt'), 'old');
        options.onEvent({ type: 'step', agent: 'lead', kind: KIND.WRITING, file: path.join(options.root, 'brief.txt') });
        options.onEvent({ type: 'step', agent: 'lead', kind: KIND.WRITING, file: path.join(options.cwd, 'reply.txt') });
        fs.writeFileSync(path.join(options.cwd, 'reply.txt'), 'new');
        options.onEvent({ type: 'step', agent: 'lead', kind: KIND.HELPER_STARTS, helper: 'checker', text: 'Check the reply' });
        await loop.stop();
        await first;
        expect(server.api.stopRun).toHaveBeenCalledWith('r1');
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }]);
        expect(store.get()).toBeNull();
        expect(fs.existsSync(path.join(options.root, 'brief.txt'))).toBe(true);
        const stop = loop.status().lastStop;
        expect(stop).toEqual(expect.objectContaining({ runId: 'r1', by: 'you', agentName: 'Writer', made: [path.join('r1', 'reply.txt')], changed: ['brief.txt'] }));
        expect(stop.notDone).toEqual([{ kind: 'helper', helper: 'checker', text: 'Check the reply' }, { kind: 'answer' }]);
        expect(written).toEqual([expect.objectContaining({ runId: 'r1', state: 'stopped', by: 'you' })]);
        expect(JSON.stringify(written)).not.toContain('Check the reply');
    });

    it('does not list a write the fence refused, after a stop or in the finished job\'s record', async () => {
        const server = fakeServer([queued('r1'), queued('r2')]);
        const claude = fakeClaude();
        const { loop, written } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        const one = claude.started[0].options;
        one.onEvent({ type: 'step', agent: 'lead', kind: KIND.WRITING, file: path.join(one.cwd, '.env') });
        one.onEvent({ type: 'step', agent: 'lead', kind: KIND.WRITING, file: path.join(one.cwd, 'a.txt') });
        fs.writeFileSync(path.join(one.cwd, 'a.txt'), 'sea');
        await loop.stop();
        await first;
        expect(loop.status().lastStop).toEqual(expect.objectContaining({ made: [path.join('r1', 'a.txt')], changed: [] }));

        const second = loop.check();
        await tick();
        const two = claude.started[1].options;
        two.onEvent({ type: 'step', agent: 'lead', kind: KIND.WRITING, file: path.join(two.cwd, '.env') });
        claude.started[1].finish({ outcome: OUTCOME.DONE, text: 'Done.' });
        await second;
        expect(written.slice(-1)).toEqual([expect.objectContaining({ runId: 'r2', state: 'done', made: [], changed: [] })]);
    });

    it('when AlianHub can\'t be reached, the stop waits on disk as failed "Stopped by you"', async () => {
        const server = fakeServer([queued('r1')]);
        server.api.stopRun.mockResolvedValueOnce({ outcome: 'failed' });
        const claude = fakeClaude();
        const { loop } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        await loop.stop();
        await first;
        expect(server.states.slice(-1)).toEqual([{ id: 'r1', state: 'failed', reason: 'Stopped by you.' }]);
    });

    it('stops a paused job, which has no program left to end', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        const { loop, store } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        await loop.pause();
        await first;
        expect(await loop.stop()).toBe(true);
        expect(server.api.stopRun).toHaveBeenCalledWith('r1');
        expect(store.get()).toBeNull();
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, restReason: 'paused', runId: null }));
    });

    it('follows a stop made in AlianHub, and says so', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        const { loop } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        await loop.notice('run.stop', { runId: 'r1' });
        await first;
        expect(server.api.stopRun).not.toHaveBeenCalled();
        expect(loop.status().lastStop).toEqual(expect.objectContaining({ runId: 'r1', by: 'alianhub' }));
    });
});

describe('the folder', () => {
    it('rests with "the folder is missing" and takes nothing until it is back', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        let ok = false;
        const { loop } = makeLoop({ server, claude, checkFolder: () => (ok ? { ok: true } : { ok: false, reason: 'missing' }) });
        await loop.start();
        expect(server.api.takeRun).not.toHaveBeenCalled();
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, restReason: 'folder_missing' }));
        ok = true;
        const next = loop.check();
        await tick();
        expect(server.api.takeRun).toHaveBeenCalled();
        claude.started[0].finish({ outcome: OUTCOME.DONE, text: 'ok' });
        await next;
    });

    it('holds a job with a team folder to that folder, and keeps copies in the chosen one', async () => {
        const server = fakeServer([{ ...queued('r1'), teamFolder: 'Acme' }]);
        const claude = fakeClaude();
        const { loop } = makeLoop({ server, claude });
        const first = loop.start();
        await tick();
        const { options } = claude.started[0];
        const chosen = fs.realpathSync.native(path.join(dir, 'Clients'));
        expect(options.root).toBe(path.join(chosen, 'Acme'));
        expect(options.copiesRoot).toBe(chosen);
        expect(options.cwd).toBe(path.join(chosen, 'Acme', 'r1'));
        claude.started[0].finish({ outcome: OUTCOME.DONE, text: 'ok' });
        await first;
    });
});

describe('no program left (13.5)', () => {
    const alive = (pid) => {
        try {
            process.kill(pid, 0);
            return true;
        } catch (error) {
            return error.code === 'EPERM';
        }
    };

    it('stopping a job ends its whole program tree within 2 seconds, checked by process id', async () => {
        const childPidFile = path.join(dir, 'child.pid');
        const script = path.join(dir, 'fake-claude.js');
        fs.writeFileSync(script, [
            "const { spawn } = require('child_process');",
            "const fs = require('fs');",
            "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });",
            `fs.writeFileSync(${JSON.stringify(childPidFile)}, String(child.pid));`,
            'process.stdin.resume();',
            'setInterval(() => {}, 1000);',
        ].join('\n'));
        const job = startJob({
            bin: 'claude.exe', cwd: dir, prompt: 'hello', baseEnv: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
            spawnImpl: (bin, args, options) => spawn(process.execPath, [script], options),
        });
        for (let i = 0; i < 100 && !fs.existsSync(childPidFile); i += 1) await new Promise((r) => setTimeout(r, 50));
        const childPid = Number(fs.readFileSync(childPidFile, 'utf8'));
        expect(alive(job.pid)).toBe(true);
        expect(alive(childPid)).toBe(true);
        const started = Date.now();
        await job.stop();
        expect(Date.now() - started).toBeLessThan(2000);
        expect(alive(job.pid)).toBe(false);
        for (let i = 0; i < 20 && alive(childPid); i += 1) await new Promise((r) => setTimeout(r, 50));
        expect(alive(childPid)).toBe(false);
    }, 15000);
});
