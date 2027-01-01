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

const fakeClaude = ({ onStop = { outcome: OUTCOME.FAILED } } = {}) => {
    const started = [];
    const startJob = jest.fn((options) => {
        let finish;
        const done = new Promise((resolve) => { finish = resolve; });
        const job = {
            options,
            done,
            stop: jest.fn(async () => { finish({ sessionId: 'sess-1', stopped: true, ...onStop }); return done; }),
            finish: (end) => finish({ sessionId: 'sess-1', ...end }),
        };
        started.push(job);
        options.onEvent({ type: 'session', sessionId: 'sess-1' });
        return job;
    });
    return { startJob, started };
};

const makeLoop = ({ server, claude, checkFolder, paused = false, ...more }) => {
    const store = createJobStore({ file: path.join(dir, 'job.json') });
    const written = [];
    const onPaused = jest.fn();
    const loop = createJobLoop({
        api: server.api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude.exe' }), startJob: claude.startJob, store,
        rootFolder: () => path.join(dir, 'Clients'), checkFolder, paused, onPaused,
        records: { write: (runId, record) => written.push({ runId, ...record }) },
        timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} },
        ...more,
    });
    return { loop, store, written, onPaused };
};

/* Holds the next answer of one server call until the test lets it go; the answer itself is made when the call comes in. */
const holdNext = (api, call) => {
    const answer = api[call].getMockImplementation();
    let letGo;
    const held = new Promise((resolve) => { letGo = resolve; });
    const reached = new Promise((resolve) => {
        api[call].mockImplementationOnce(async (...args) => {
            const ready = await answer(...args);
            resolve();
            await held;
            return ready;
        });
    });
    return { reached, letGo };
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

describe('a job that is ended before its program has started', () => {
    const rested = (reason) => ({ id: 'r1', state: 'resting', reason, resumeAt: undefined });
    const WAYS = [
        ['Pause everyone', (loop) => loop.pause(), rested('paused')],
        ['the PC going to sleep', (loop) => loop.suspend(), rested('asleep')],
        ['signing out or closing the app', (loop) => loop.halt(), null],
        ['Stop on this PC', (loop) => loop.stop(), null],
        ['Stop in AlianHub', (loop) => loop.notice('run.stop', { runId: 'r1' }), null],
    ];

    describe.each([['it is being taken', 'takeRun'], ['its passes are on their way', 'getPasses'], ['its start is being reported', 'reportState']])('while %s', (when, call) => {
        it.each(WAYS)('%s starts no program', async (way, end, report) => {
            const server = fakeServer([queued('r1')]);
            const claude = fakeClaude();
            const { loop, store } = makeLoop({ server, claude });
            const held = holdNext(server.api, call);
            const first = loop.start();
            await held.reached;
            const ending = end(loop);
            held.letGo();
            await ending;
            await tick();
            expect(claude.startJob).not.toHaveBeenCalled();
            await first;
            expect(server.states.filter((s) => s.state !== 'working')).toEqual(report ? [report] : []);
            expect(loop.runningId()).toBeNull();
            if (way.startsWith('Stop')) {
                expect(server.api.stopRun).toHaveBeenCalledTimes(way === 'Stop on this PC' ? 1 : 0);
                expect(loop.status().lastStop).toEqual(expect.objectContaining({ runId: 'r1', by: way === 'Stop on this PC' ? 'you' : 'alianhub' }));
                expect(store.get()).toBeNull();
            }
        });
    });

    it('a pause shows at once, without waiting for an answer that takes long, and Carry on starts the job', async () => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude();
        const { loop } = makeLoop({ server, claude });
        const held = holdNext(server.api, 'getPasses');
        const first = loop.start();
        await held.reached;
        await loop.pause();
        expect(loop.status()).toEqual(expect.objectContaining({ phase: PHASE.RESTING, restReason: 'paused', paused: true }));
        const again = loop.carryOn();
        held.letGo();
        await tick();
        expect(claude.startJob).toHaveBeenCalledTimes(1);
        claude.started[0].finish({ outcome: OUTCOME.DONE, text: 'Done.' });
        await Promise.all([first, again]);
        expect(server.states.slice(-1)).toEqual([{ id: 'r1', state: 'done', result: 'Done.' }]);
    });

    it.each([['Claude', 'ready'], ['the list of waiting jobs', 'waitingRuns']])('a pause or a sign-out while the app asks for %s takes no job', async (what, call) => {
        for (const end of [(loop) => loop.pause(), (loop) => loop.halt()]) {
            const server = fakeServer([queued('r1')]);
            const claude = fakeClaude();
            server.api.ready = jest.fn(async () => ({ ok: true, bin: 'claude.exe' }));
            const { loop } = makeLoop({ server, claude, ready: () => server.api.ready() });
            const held = holdNext(server.api, call);
            const first = loop.start();
            await held.reached;
            await end(loop);
            held.letGo();
            await tick();
            expect(server.api.takeRun).not.toHaveBeenCalled();
            await first;
        }
    });
});

describe('an answer that came just before the program was ended', () => {
    const ANSWER = { outcome: OUTCOME.DONE, text: 'Three codes.' };
    const runUntilStarted = async (more) => {
        const server = fakeServer([queued('r1')]);
        const claude = fakeClaude({ onStop: ANSWER });
        const made = makeLoop({ server, claude, ...more });
        const first = made.loop.start();
        await tick();
        return { server, claude, first, ...made };
    };

    it.each([['Pause everyone', (loop) => loop.pause()], ['the PC going to sleep', (loop) => loop.suspend()], ['signing out or closing the app', (loop) => loop.halt()]])('%s still delivers it', async (way, end) => {
        const { server, claude, loop, store, first, written } = await runUntilStarted();
        await end(loop);
        await first;
        expect(server.states).toEqual([{ id: 'r1', state: 'working' }, { id: 'r1', state: 'done', result: 'Three codes.' }]);
        expect(written).toEqual([expect.objectContaining({ runId: 'r1', state: 'done' })]);
        expect(loop.steps().steps.slice(-1)[0]).toEqual(expect.objectContaining({ kind: 'jobDone' }));
        expect(store.get()).toBeNull();
        expect(claude.startJob).toHaveBeenCalledTimes(1);
    });

    it('closing the app while AlianHub can\'t be reached keeps it for the next start, which delivers it without a second run', async () => {
        const { server, claude, loop, store, first } = await runUntilStarted();
        server.api.reportState.mockResolvedValueOnce({ outcome: 'failed' });
        await loop.halt();
        await first;
        expect(store.get()).toEqual(expect.objectContaining({ runId: 'r1', finished: { state: 'done', result: 'Three codes.' } }));
        await makeLoop({ server, claude }).loop.start();
        expect(server.states.slice(-1)).toEqual([{ id: 'r1', state: 'done', result: 'Three codes.' }]);
        expect(claude.startJob).toHaveBeenCalledTimes(1);
    });

    it('a stop still ends the job without it, also when a pause or a quit follows', async () => {
        for (const after of [() => {}, (loop) => loop.pause(), (loop) => loop.halt()]) {
            const { server, loop, first } = await runUntilStarted();
            const stopping = loop.stop();
            await after(loop);
            await stopping;
            await first;
            expect(server.api.stopRun).toHaveBeenCalledWith('r1');
            expect(server.states).toEqual([{ id: 'r1', state: 'working' }]);
        }
    });
});

describe('stop', () => {
    it('a job stopped here while AlianHub can\'t be reached is not started again by a check that was already under way', async () => {
        const server = fakeServer([{ ...queued('r1'), status: 'running', computerId: PC }]);
        const claude = fakeClaude();
        const { loop, store } = makeLoop({ server, claude });
        store.set({ runId: 'r1', sessionId: 'sess-1' });
        const held = holdNext(server.api, 'waitingRuns');
        const first = loop.start();
        await held.reached;
        server.api.stopRun.mockResolvedValueOnce({ outcome: 'failed' });
        server.api.reportState.mockResolvedValueOnce({ outcome: 'failed' });
        expect(await loop.stop()).toBe(true);
        held.letGo();
        await tick();
        expect(claude.startJob).not.toHaveBeenCalled();
        await first;
        await loop.check();
        expect(server.states).toEqual([{ id: 'r1', state: 'failed', reason: 'Stopped by you.' }]);
        expect(claude.startJob).not.toHaveBeenCalled();
    });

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

    describe('with a link in it', () => {
        const link = (from, to) => {
            fs.mkdirSync(to, { recursive: true });
            fs.mkdirSync(path.dirname(from), { recursive: true });
            fs.symlinkSync(to, from, 'junction');
        };

        it.each([
            ['a team folder that leads out of the chosen folder', 'Acme', 'Acme'],
            ['a team folder below a link that leads out', 'Acme', path.join('Acme', 'Notes')],
            ['a job folder that leads out', 'r1', undefined],
        ])('starts no job in %s, and makes nothing there', async (what, name, teamFolder) => {
            const outside = path.join(dir, 'outside');
            link(path.join(dir, 'Clients', name), outside);
            const server = fakeServer([{ ...queued('r1'), teamFolder }]);
            const claude = fakeClaude();
            const { loop } = makeLoop({ server, claude });
            const first = loop.start();
            await tick();
            expect(claude.startJob).not.toHaveBeenCalled();
            await first;
            expect(server.states).toEqual([{ id: 'r1', state: 'failed', reason: 'The job’s folder couldn’t be made in your agents’ folder.' }]);
            expect(fs.readdirSync(outside)).toEqual([]);
        });

        it('takes a team folder whose link stays inside the chosen folder', async () => {
            link(path.join(dir, 'Clients', 'Acme'), path.join(dir, 'Clients', 'Archive', 'Acme'));
            const server = fakeServer([{ ...queued('r1'), teamFolder: 'Acme' }]);
            const claude = fakeClaude();
            const { loop } = makeLoop({ server, claude });
            const first = loop.start();
            await tick();
            expect(claude.started[0].options.root).toBe(fs.realpathSync.native(path.join(dir, 'Clients', 'Archive', 'Acme')));
            claude.started[0].finish({ outcome: OUTCOME.DONE, text: 'ok' });
            await first;
        });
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
