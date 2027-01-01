/* AlianHub Agents: the finished job, playing it again, lessons, the last 7 days and the try-out. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const Pages = require('../agents-app/renderer/pages');
const { createApi } = require('../agents-app/main/helpers/api');
const { createRecordings, summaryOf } = require('../agents-app/main/helpers/recordings');
const { createJobLoop, promptFor, lessonsFrom } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { createTryOut, SAMPLE_FILE, REPLY_FILE } = require('../agents-app/main/jobs/tryOut');
const { OUTCOME, KIND } = require('../agents-app/main/claude/parser');
const { buildArgs } = require('../agents-app/main/claude/runner');

const PC = 'pc1';
const NOW = 1800000000000;
const lookup = (key) => String(key).split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-results-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const tick = () => new Promise((r) => setImmediate(r));

describe('15.3 the local recording of a job', () => {
    it('keeps steps, files and the folder, lists newest first without the steps, and is deleted on request', () => {
        let now = NOW;
        const recordings = createRecordings({ dir: path.join(dir, 'recordings'), now: () => now });
        recordings.save('r1', { team: { roster: [{ key: 'lead', name: 'Lead' }] }, steps: [{ kind: 'reading' }], state: 'done', folder: 'F', root: 'R', made: ['a.txt'], agentName: 'Lead' });
        now += 1000;
        recordings.save('r2', { steps: [], state: 'stopped' });
        expect(recordings.get('r1')).toMatchObject({ runId: 'r1', state: 'done', made: ['a.txt'], steps: [{ kind: 'reading' }], folder: 'F', root: 'R' });
        expect(recordings.list().map((r) => [r.runId, r.stepCount, r.steps])).toEqual([['r2', 0, undefined], ['r1', 1, undefined]]);
        expect(recordings.get('../r1')).toBeNull();
        recordings.deleteAll();
        expect(recordings.list()).toEqual([]);
    });

    it('drops recordings older than 30 days', () => {
        const recordings = createRecordings({ dir: path.join(dir, 'recordings'), now: () => Date.now() + 31 * 24 * 60 * 60 * 1000 });
        recordings.save('r1', { steps: [] });
        expect(recordings.prune()).toBe(1);
        expect(recordings.list()).toEqual([]);
    });

    it('opens only a file the job named inside its own folder, and the folder only inside the root', () => {
        const root = path.join(dir, 'Agents');
        const folder = path.join(root, 'r1');
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, 'made.txt'), 'x');
        fs.writeFileSync(path.join(folder, 'unnamed.txt'), 'x');
        fs.writeFileSync(path.join(dir, 'outside.txt'), 'x');
        const recordings = createRecordings({ dir: path.join(dir, 'recordings') });
        recordings.save('r1', { root, folder, made: [path.join('r1', 'made.txt'), path.join('..', 'outside.txt')], changed: [] });
        recordings.save('r2', { root, folder: dir, made: [] });
        expect(recordings.jobFile('r1', path.join('r1', 'made.txt'))).toBe(fs.realpathSync.native(path.join(folder, 'made.txt')));
        expect(recordings.jobFile('r1', path.join('..', 'outside.txt'))).toBeNull();
        expect(recordings.jobFile('r1', path.join('r1', 'unnamed.txt'))).toBeNull();
        expect(recordings.jobFile('nope', 'made.txt')).toBeNull();
        expect(recordings.jobFolder('r1')).toBe(fs.realpathSync.native(folder));
        expect(recordings.jobFolder('r2')).toBeNull();
        expect(summaryOf(recordings.get('r1'))).toMatchObject({ runId: 'r1', made: [path.join('r1', 'made.txt'), path.join('..', 'outside.txt')], folderShort: expect.any(String), stepCount: 0 });
        expect(summaryOf(recordings.get('r1')).folder).toBeUndefined();
    });
});

/* A job that takes the lessons the server answers at the take. */
const lessonServer = (lessonsAtTake) => ({
    waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: [{ _id: 'r1', status: 'queued', computerId: null, agentName: 'Writer', taskId: 't1', projectId: 'p1', lessons: [{ _id: 'p1.old', text: 'An old lesson that was deleted' }] }] })),
    takeRun: jest.fn(async () => ({ outcome: 'ok', run: { _id: 'r1', status: 'running', computerId: PC, lessons: lessonsAtTake } })),
    getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { token: 'pass', role: 'lead' }, passes: [], mcpUrl: 'http://localhost/mcp' })),
    reportState: jest.fn(async () => ({ outcome: 'ok' })),
});

const runOnce = async (api, recordings) => {
    const started = [];
    const startJob = (options) => {
        started.push(options);
        options.onEvent({ type: 'step', agent: 'lead', kind: KIND.WRITING, file: path.join(options.cwd, 'reply.txt') });
        fs.writeFileSync(path.join(options.cwd, 'reply.txt'), 'hi');
        return { done: Promise.resolve({ outcome: OUTCOME.DONE, text: 'Done.' }), stop: async () => {} };
    };
    const loop = createJobLoop({
        api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude' }), startJob,
        store: createJobStore({ file: path.join(dir, 'job.json') }), rootFolder: () => path.join(dir, 'Agents'), recordings,
        timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} }, now: () => NOW,
    });
    await loop.start();
    await tick();
    await loop.halt();
    return started;
};

describe('15.4 lessons in the lead\'s instructions', () => {
    it('puts the lessons from the take in the prompt, not the ones listed before', async () => {
        const started = await runOnce(lessonServer([{ _id: 'p1.always-offer-a-call', text: 'Always offer the client a call' }]));
        expect(started[0].prompt).toContain('- Always offer the client a call');
        expect(started[0].prompt).not.toContain('An old lesson that was deleted');
    });

    it('leaves the rules out once the lesson is deleted', async () => {
        const started = await runOnce(lessonServer([]));
        expect(started[0].prompt).not.toContain('taught these rules');
        expect(started[0].prompt).toBe(promptFor({ agentName: 'Writer', taskId: 't1', projectId: 'p1', lessons: [] }));
    });

    it('keeps the listed run when the take answers no lessons at all', () => {
        const run = { _id: 'r1', lessons: [{ text: 'x' }] };
        expect(lessonsFrom({ _id: 'r1' }, run)).toBe(run);
        expect(lessonsFrom(null, run)).toBe(run);
    });
});

describe('15.1 and 15.3 a finished job is recorded for its screen', () => {
    it('saves the steps, the job folder and the files that are there', async () => {
        const recordings = createRecordings({ dir: path.join(dir, 'recordings') });
        await runOnce(lessonServer([]), recordings);
        const rec = recordings.get('r1');
        expect(rec.state).toBe('done');
        expect(rec.made).toEqual([path.join('r1', 'reply.txt')]);
        expect(rec.root).toBe(fs.realpathSync.native(path.join(dir, 'Agents')));
        expect(rec.folder).toBe(fs.realpathSync.native(path.join(dir, 'Agents', 'r1')));
        expect(rec.steps.map((s) => s.kind)).toEqual([KIND.WRITING, 'jobDone']);
        expect(rec.team.roster[0]).toMatchObject({ key: 'lead', name: 'Writer' });
    });
});

describe('the routes for a finished job, lessons and the last 7 days', () => {
    const session = () => {
        const calls = [];
        const fetchImpl = async (url, options) => {
            calls.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : undefined });
            const answers = {
                '/api/v2/agents/runs/r1': { data: { run: { _id: 'r1' }, job: { runId: 'r1', agents: [] } } },
                '/api/v2/agents/lessons?projectId=p1': { data: { projectId: 'p1', lessons: [{ _id: 'p1.a', text: 'A', canDelete: true }] } },
                '/api/v2/agents/lessons': { data: { lesson: { _id: 'p1.b', text: 'B' } } },
                '/api/v2/agents/lessons/p1.b': { data: { lessonId: 'p1.b', deleted: true } },
                '/api/v2/agents/days?days=7': { data: { from: '2026-12-15', to: '2026-12-21', agents: [] } },
            };
            const pathOnly = url.replace('http://h', '');
            const conflict = options.method === 'POST' && pathOnly === '/api/v2/agents/lessons' && JSON.parse(options.body).text === 'same';
            return { status: conflict ? 409 : 200, json: async () => (conflict ? { status: false, code: 'exists' } : { status: true, ...answers[pathOnly] }) };
        };
        const secrets = { accessToken: () => 'x.e30.y', refreshToken: () => 'r', userId: () => 'u', setSession: () => {} };
        return { api: createApi({ fetchImpl, secrets, workspace: () => 'http://h' }), calls };
    };

    it('reads the finished job, the lessons and the last 7 days, and saves and deletes a lesson', async () => {
        const { api, calls } = session();
        expect(await api.runDetail('r1')).toEqual({ outcome: 'ok', run: { _id: 'r1' }, job: { runId: 'r1', agents: [] } });
        expect((await api.listLessons('p1')).lessons).toHaveLength(1);
        expect(await api.addLesson({ projectId: 'p1', text: 'B' })).toMatchObject({ outcome: 'ok', lesson: { _id: 'p1.b' } });
        expect(await api.addLesson({ projectId: 'p1', text: 'same' })).toMatchObject({ outcome: 'taken', code: 'exists' });
        expect(await api.deleteLesson('p1.b')).toEqual({ outcome: 'ok' });
        expect((await api.agentDays(7)).days.to).toBe('2026-12-21');
        expect(calls.map((c) => `${c.method} ${c.url.replace('http://h', '')}`)).toEqual([
            'GET /api/v2/agents/runs/r1', 'GET /api/v2/agents/lessons?projectId=p1', 'POST /api/v2/agents/lessons', 'POST /api/v2/agents/lessons',
            'DELETE /api/v2/agents/lessons/p1.b', 'GET /api/v2/agents/days?days=7',
        ]);
    });
});

describe('15.5 screen 09 shows the server\'s counts as they are', () => {
    const data = {
        timeZone: 'UTC', from: '2026-12-15', to: '2026-12-21',
        agents: [
            { agentId: 'a1', name: 'Lead', deleted: false, days: ['15', '16', '17', '18', '19', '20', '21'].map((d, i) => ({ date: `2026-12-${d}`, done: i === 6 ? 2 : 1, failed: i === 3 ? 1 : 0, stopped: 0 })), total: { done: 8, failed: 1, stopped: 0 } },
            { agentId: 'a2', name: 'Writer', deleted: true, days: ['15', '16', '17', '18', '19', '20', '21'].map((d, i) => ({ date: `2026-12-${d}`, done: i === 6 ? 1 : 0, failed: 0, stopped: i === 0 ? 3 : 0 })), total: { done: 1, failed: 0, stopped: 3 } },
        ],
    };

    it('keeps every day\'s done, failed and stopped, so each bar matches the runs list', () => {
        const model = Pages.todayModel(data);
        model.rows.forEach((row, index) => {
            const agent = data.agents[index];
            expect(row.days.map((d) => [d.date, d.done, d.failed, d.stopped])).toEqual(agent.days.map((d) => [d.date, d.done, d.failed, d.stopped]));
            const sum = (key) => row.days.reduce((n, d) => n + d[key], 0);
            expect({ done: sum('done'), failed: sum('failed'), stopped: sum('stopped') }).toEqual(agent.total);
        });
        expect(model.dates).toHaveLength(7);
        expect(model.max).toBe(3);
        expect(model.rows[1].days[0].share).toBe(1);
        expect(model.rows[1].deleted).toBe(true);
    });

    it('names today\'s finished jobs in the title, in words from the locale', () => {
        expect(Pages.todayModel(data).title).toEqual({ key: 'today.titleMany', params: { count: 3 } });
        expect(Pages.todayModel({ to: '2026-12-21', agents: [] }).title.key).toBe('today.titleNone');
        expect(typeof lookup('today.titleMany')).toBe('string');
    });

    it('finds this PC\'s recordings of an agent on a day', () => {
        const at = new Date(2026, 11, 21, 10, 0).getTime();
        const local = [{ runId: 'r1', agentName: 'Lead', endedAt: at }, { runId: 'r2', agentName: 'Writer', endedAt: at }];
        expect(Pages.localJobsOn(local, 'Lead', '2026-12-21').map((j) => j.runId)).toEqual(['r1']);
        expect(Pages.localJobsOn(local, 'Lead', '2026-12-20')).toEqual([]);
    });

    it('puts a late job under the day AlianHub counts it on', () => {
        const local = [{ runId: 'r1', agentName: 'Lead', endedAt: Date.UTC(2026, 11, 20, 20, 30) }];
        const on = (date, timeZone) => Pages.localJobsOn(local, 'Lead', date, Pages.todayModel({ ...data, timeZone }).timeZone).length;
        expect([on('2026-12-20', 'UTC'), on('2026-12-21', 'UTC')]).toEqual([1, 0]);
        expect([on('2026-12-20', 'Asia/Kolkata'), on('2026-12-21', 'Asia/Kolkata')]).toEqual([0, 1]);
    });
});

describe('15.1 screen 08 from the run detail', () => {
    const job = {
        runId: 'r1', status: 'done', result: 'Three codes.', comment: { taskId: 't1', commentId: 'c1' }, task: { _id: 't1', key: 'AC-1', name: 'Coupon codes' }, projectId: 'p1', team: { _id: 'tm', name: 'Client requests' },
        agents: [
            { agentId: 'l', name: 'Lead', role: 'lead', actions: [{ state: 'applied', entityName: 'Coupon codes' }, { state: 'applied', entityName: 'Plan' }], toolCalls: [] },
            { agentId: 'w', name: 'Writer', role: 'helper', actions: [{ state: 'pending', entityName: 'Reply' }], toolCalls: [] },
        ],
    };

    it('shows which agent did what, the answer on the task, and the files on this PC', () => {
        const model = Pages.resultModel({ job, local: { made: ['r1/plan.md'], changed: ['notes.txt'], stepCount: 4 } });
        expect(model.title).toEqual({ key: 'result.titleDone', params: { name: 'Lead' } });
        expect(model.agents.map((a) => [a.name, a.colour, a.line.key])).toEqual([['Lead', 'lead', 'result.changesMany'], ['Writer', 'researcher', 'result.worked']]);
        expect(model.agents[1].notes).toEqual([{ key: 'result.waitingOne', params: { count: 1 } }]);
        expect(model.answer).toMatchObject({ key: 'result.answerOnTask', params: { name: 'Coupon codes' }, text: 'Three codes.' });
        expect(model.files).toEqual([{ file: 'r1/plan.md', kind: 'made' }, { file: 'notes.txt', kind: 'changed' }]);
        expect(model.canReplay).toBe(true);
        expect(model.projectId).toBe('p1');
        const keys = [model.title.key, model.sub.key, model.answer.key, ...model.agents.flatMap((a) => [a.line.key, ...a.notes.map((n) => n.key)])];
        keys.forEach((key) => expect(typeof lookup(key)).toBe('string'));
    });

    it('works from this PC\'s recording alone when AlianHub can\'t be reached', () => {
        const model = Pages.resultModel({ job: null, local: { state: 'stopped', agentName: 'Lead', team: { roster: [{ key: 'lead', name: 'Lead' }, { key: 'w', name: 'Writer' }] }, made: [], changed: [], stepCount: 2 } });
        expect(model.title).toEqual({ key: 'result.titleStopped', params: { name: 'Lead' } });
        expect(model.sub.key).toBe('result.subLocal');
        expect(model.agents.map((a) => a.name)).toEqual(['Lead', 'Writer']);
        expect(model.projectId).toBeNull();
        expect(model.canReplay).toBe(true);
    });
});

describe('17.2 the try-out touches nothing real', () => {
    const fakeStart = (text = 'Here is the reply.') => jest.fn((options) => {
        options.onEvent({ type: 'step', agent: 'lead', kind: KIND.READING, file: SAMPLE_FILE });
        fs.writeFileSync(path.join(options.cwd, REPLY_FILE), 'Dear Maya, yes.');
        return { done: Promise.resolve({ outcome: OUTCOME.DONE, text }), stop: async () => {} };
    });

    it('runs Claude on the sample in its own folder with no AlianHub pass, no task and no server', async () => {
        const sample = path.join(dir, 'try-out');
        const realFolder = path.join(dir, 'Documents', 'AlianHub Agents');
        fs.mkdirSync(realFolder, { recursive: true });
        fs.writeFileSync(path.join(realFolder, 'client.txt'), 'real client work');
        const startJob = fakeStart();
        const steps = [];
        const tryOut = createTryOut({ ready: async () => ({ ok: true, bin: 'claude' }), startJob, dir: sample, onStep: (s) => steps.push(s.kind) });
        const end = await tryOut.start();
        const options = startJob.mock.calls[0][0];
        expect(options.cwd).toBe(sample);
        expect(options.root).toBe(sample);
        expect(options.mcpUrl).toBeUndefined();
        expect(options.pass).toBeUndefined();
        expect(options.prompt).not.toMatch(/AlianHub task|task with id/);
        expect(fs.readFileSync(path.join(sample, SAMPLE_FILE), 'utf8')).toBe(strings.tryOut.sampleText);
        expect(end).toMatchObject({ phase: 'done', answer: 'Here is the reply.', reply: 'Dear Maya, yes.' });
        expect(steps).toEqual([KIND.READING]);
        expect(fs.readdirSync(realFolder)).toEqual(['client.txt']);
        const args = buildArgs({ root: sample, runtime: 'node', hookFile: 'hook.js' });
        expect(args).toContain('--strict-mcp-config');
        expect(args).not.toContain('--mcp-config');
    });

    it('says so when Claude is not ready, without starting anything', async () => {
        const startJob = fakeStart();
        const tryOut = createTryOut({ ready: async () => ({ ok: false }), startJob, dir: path.join(dir, 't') });
        expect(await tryOut.start()).toMatchObject({ phase: 'failed', reason: 'notReady' });
        expect(startJob).not.toHaveBeenCalled();
    });

    it('fails in plain words when the plan is used up', async () => {
        const startJob = jest.fn(() => ({ done: Promise.resolve({ outcome: OUTCOME.LIMIT }), stop: async () => {} }));
        const tryOut = createTryOut({ ready: async () => ({ ok: true, bin: 'claude' }), startJob, dir: path.join(dir, 't') });
        expect(await tryOut.start()).toMatchObject({ phase: 'failed', reason: 'limit' });
        expect(typeof strings.tryOut.limit).toBe('string');
    });

    it.each(['ready', 'rules'])('starts no program when it is stopped before that (%s), and can be started again', async (call) => {
        const asked = { ready: async () => ({ ok: true, bin: 'claude' }), rules: async () => '' };
        const startJob = fakeStart();
        let letGo;
        const held = new Promise((resolve) => { letGo = resolve; });
        const tryOut = createTryOut({
            ready: async () => { if (call === 'ready') await held; return asked.ready(); },
            rules: async () => { if (call === 'rules') await held; return asked.rules(); },
            startJob, dir: path.join(dir, 't'),
        });
        const started = tryOut.start();
        await new Promise((resolve) => setImmediate(resolve));
        await tryOut.stop();
        letGo();
        expect(await started).toMatchObject({ phase: 'idle', reason: null });
        expect(startJob).not.toHaveBeenCalled();
        expect(await tryOut.start()).toMatchObject({ phase: 'done' });
    });
});
