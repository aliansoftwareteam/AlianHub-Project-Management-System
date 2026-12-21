// Step 6 real-job check: results, teaching, the last 7 days, the try-out and settings. Claude Code (haiku) jobs run
// through the app's own job loop against a throwaway local server; the try-out runs as the real script with no server.
// Needs E2E_MONGODB_URL on a disposable database (never 27017/27018). Sessions and passes live only in memory.
//   node spikes/results-teach/run.js
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { MongoClient, ObjectId } = require('mongodb');
const { startHarness } = require('../../../e2e/support/harness');
const { resolveMongoUrl } = require('../../../e2e/support/env');
const { listCompanyIds } = require('../../../e2e/support/database');
const { createApiClient } = require('../../../e2e/support/api');
const { createProject, createTask } = require('../../../e2e/support/fixtures');
const { startJob } = require('../../main/claude/runner');
const { findClaude } = require('../../main/claude/find');
const { OUTCOME } = require('../../main/claude/parser');
const { createJobLoop } = require('../../main/jobs/jobLoop');
const { createJobStore } = require('../../main/jobs/jobStore');
const { createApi } = require('../../main/helpers/api');
const { createRecords } = require('../../main/helpers/records');
const { createRecordings, summaryOf } = require('../../main/helpers/recordings');
const { createAlerts } = require('../../main/helpers/alerts');
const { createLog } = require('../../main/helpers/log');
const Pages = require('../../renderer/pages');
const TeamView = require('../../renderer/teamView');

const HERE = __dirname;
const APP = path.join(HERE, '..', '..');
const SANDBOX = path.join(HERE, '.sandbox');
const CHOSEN = path.join(SANDBOX, 'chosen folder');
const STORES = path.join(SANDBOX, 'stores');
const RECORDINGS = path.join(SANDBOX, 'recordings');
const SETTINGS_DIR = path.join(SANDBOX, 'user data');
const TRY_PARENT = path.join(SANDBOX, 'try-out parent');
const TRY_DIR = path.join(TRY_PARENT, 'try-out');
const RECORDS = { logsDir: path.join(SANDBOX, 'records', 'logs'), jobsDir: path.join(SANDBOX, 'records', 'jobs') };
const RESULTS = path.join(HERE, 'results');
const MAX_JOBS = 30;
const RUN_TIMEOUT_MS = 6 * 60 * 1000;
const POLL_MS = 5000;
const LESSON = 'Always answer in French.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const logLines = [];
const say = (line) => {
    const text = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${line}`;
    logLines.push(text);
    process.stdout.write(`${text}\n`);
};

class Stop extends Error {}

const budget = { jobs: 0, planOut: null };
const seenSecrets = new Set();

const memorySecrets = (session) => {
    let current = { ...session };
    return {
        accessToken: () => current.accessToken,
        refreshToken: () => current.refreshToken,
        userId: () => current.userId,
        setSession: (next) => {
            current = { ...current, ...next };
            [next.accessToken, next.refreshToken].forEach((s) => s && seenSecrets.add(s));
            return { persisted: false };
        },
    };
};

const signIn = async (baseURL, email, password) => {
    const res = await createApiClient({ baseURL }).post('/api/v2/auth/login', { email, password });
    if (!res.body || !res.body.accessToken) throw new Error(`sign-in failed (${res.status})`);
    seenSecrets.add(res.body.accessToken);
    seenSecrets.add(res.body.refreshToken);
    return { accessToken: res.body.accessToken, refreshToken: res.body.refreshToken, userId: String(res.body.uid) };
};

const walkFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walkFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])) : []);
const transcriptDirOf = (dir) => path.join(os.homedir(), '.claude', 'projects', fs.realpathSync.native(dir).replace(/[^A-Za-z0-9]/g, '-'));
const toolUsesIn = (dir) => walkFiles(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try {
        const content = (JSON.parse(line).message || {}).content;
        return Array.isArray(content) ? content.filter((c) => c.type === 'tool_use').map((c) => c.name) : [];
    } catch { return []; }
}));
const isFrench = (text) => (String(text).match(/\b(le|la|les|est|du|de|des|un|une|et|ciel|bleu|en|pour|avec|je|vous|nous|c'est|très)\b/gi) || []).length >= 2;
const isEnglish = (text) => (String(text).match(/\b(the|is|and|of|sky|blue|a|it|on|with|you)\b/gi) || []).length >= 2;

const record = (results, n, title, pass, extra) => {
    results.scenarios[n] = { title, pass, ...extra };
    say(`scenario ${n} (${title}): ${pass === null ? 'n/a' : pass ? 'PASS' : 'FAIL'} ${JSON.stringify(extra).slice(0, 3000)}; jobs so far ${budget.jobs}`);
};

/* 1: the real try-out script, before any server exists, with its programs and connections written down. */
const tryOutScenario = async (results, claudePath) => {
    if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
    fs.mkdirSync(TRY_DIR, { recursive: true });
    fs.writeFileSync(path.join(TRY_PARENT, 'keep-me.txt'), 'untouched');
    const hookOut = path.join(SANDBOX, 'try-out-hook.jsonl');
    const env = { ...process.env, SPIKE_HOOK_OUT: hookOut };
    Object.keys(env).filter((k) => k.startsWith('AH_')).forEach((k) => delete env[k]);
    budget.jobs += 1;
    say(`try-out: Claude job #${budget.jobs} starts`);
    const started = Date.now();
    const child = spawn(process.execPath, ['-r', path.join(HERE, 'spawn-hook.js'), path.join(APP, 'scripts', 'try-out.js'), '--model', 'haiku', '--dir', TRY_DIR], { cwd: APP, env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const code = await new Promise((resolve) => child.on('close', resolve));
    say(`try-out: Claude job #${budget.jobs} ended (exit ${code}) after ${((Date.now() - started) / 1000).toFixed(1)}s`);
    if (/hit your limit|usage limit/i.test(stdout + stderr)) budget.planOut = 'try-out reported a limit';
    const hooks = fs.existsSync(hookOut) ? fs.readFileSync(hookOut, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const spawns = hooks.filter((h) => h.kind === 'spawn');
    const jobSpawn = spawns.find((s) => s.args.includes('stream-json'));
    const connects = hooks.filter((h) => h.kind === 'connect' && !(h.target && h.target.path));
    const inFolder = fs.readdirSync(TRY_DIR).sort();
    const inParent = fs.readdirSync(TRY_PARENT).sort();
    const tools = toolUsesIn(transcriptDirOf(TRY_DIR));
    const allArgs = spawns.flatMap((s) => s.args).join(' ');
    const checks = {
        exit0: code === 0,
        phaseDone: /phase: done/.test(stdout),
        replyInFolder: inFolder.includes('reply.txt') && fs.readFileSync(path.join(TRY_DIR, 'reply.txt'), 'utf8').trim().length > 0,
        folderHoldsOnlySampleAndReply: inFolder.every((f) => ['note-from-a-made-up-client.txt', 'reply.txt'].includes(f)),
        parentUntouched: JSON.stringify(inParent) === JSON.stringify(['keep-me.txt', 'try-out']) && fs.readFileSync(path.join(TRY_PARENT, 'keep-me.txt'), 'utf8') === 'untouched',
        jobRanInFolder: Boolean(jobSpawn && jobSpawn.cwd && fs.realpathSync.native(jobSpawn.cwd) === fs.realpathSync.native(TRY_DIR)),
        noMcpConfig: spawns.every((sp) => !sp.args.includes('--mcp-config')) && !/mcp__|\/mcp\b|AH_PASS/.test(allArgs),
        strictMcp: Boolean(jobSpawn && jobSpawn.args.includes('--strict-mcp-config')),
        noPassInEnv: spawns.every((s) => !s.ahEnv.some((k) => k.startsWith('AH_PASS'))),
        noNetworkFromApp: connects.length === 0,
        noMcpToolsInTranscript: !tools.some((t) => t.startsWith('mcp__')),
        modelHaiku: Boolean(jobSpawn && jobSpawn.args.join(' ').includes('--model haiku')),
    };
    record(results, 1, 'the try-out touches nothing real (17.2)', Object.values(checks).every(Boolean), {
        checks, inFolder, inParent, programs: spawns.map((s) => ({ file: path.basename(s.file), args: s.args.filter((a) => a.startsWith('--')), ahEnv: s.ahEnv })),
        connects, toolsInTranscript: tools, reply: inFolder.includes('reply.txt') ? fs.readFileSync(path.join(TRY_DIR, 'reply.txt'), 'utf8').slice(0, 300) : null, claude: claudePath ? 'found' : 'missing',
    });
    return { stdout };
};

/* 6: settings written the way the window's set-prefs does, read back by fresh modules; alerts in quiet hours and locked. */
const settingsScenario = (results) => {
    const file = path.join(SETTINGS_DIR, 'settings.json');
    fs.mkdirSync(SETTINGS_DIR, { recursive: true });
    const fresh = () => {
        ['settings', 'preferences'].forEach((name) => { delete require.cache[require.resolve(`../../main/helpers/${name}`)]; });
        return { settingsMod: require('../../main/helpers/settings'), preferences: require('../../main/helpers/preferences') };
    };
    const first = fresh();
    const s1 = first.settingsMod.createSettings({ file });
    s1.load();
    const wanted = { stayAwake: false, byClock: false, sounds: true, quiet: { on: true, from: '22:30', to: '07:15' }, setupStep: 'connect' };
    const clean = first.preferences.cleanPrefs({ ...wanted, shortcut: 'Shift+X', evil: 'nope' });
    s1.set({ ...clean, setupStep: wanted.setupStep });
    const before = first.preferences.prefsOf(s1.all());
    const second = fresh();
    const s2 = second.settingsMod.createSettings({ file });
    s2.load();
    const after = second.preferences.prefsOf(s2.all());
    const survived = JSON.stringify(before) === JSON.stringify(after) && after.sounds === true && after.quiet.from === '22:30' && after.stayAwake === false
        && second.preferences.setupStepOf(s2.get('setupStep')) === 'connect' && !('evil' in s2.all()) && after.shortcut === second.preferences.PREFS.shortcut;

    const prefs = () => after;
    const q = { proposalId: 'p1', title: 'Send the client the price list', text: 'Client Acme asked for the 2027 prices', agentName: 'Writer' };
    const calls = { notify: [], popup: 0 };
    const quietAlerts = createAlerts({ notify: (o) => { calls.notify.push(o); return { close() {} }; }, openPopup: () => { calls.popup += 1; }, answer: async () => {}, prefs, now: () => new Date(2026, 11, 21, 23, 0) });
    const inQuiet = quietAlerts.questionsChanged([q]);
    const quietOk = inQuiet.shown === 0 && inQuiet.quiet === true && calls.notify.length === 0 && calls.popup === 0;
    const dayCalls = { notify: [], popup: 0 };
    const dayAlerts = createAlerts({ notify: (o) => { dayCalls.notify.push(o); return { close() {} }; }, openPopup: () => { dayCalls.popup += 1; }, answer: async () => {}, prefs, now: () => new Date(2026, 11, 21, 12, 0) });
    const inDay = dayAlerts.questionsChanged([q]);
    const dayOk = inDay.shown === 1 && dayCalls.notify.length === 1 && dayCalls.notify[0].silent === false;
    const lockedAlerts = createAlerts({ notify: () => ({ close() {} }), openPopup: () => {}, answer: async () => {}, prefs, locked: () => true, now: () => new Date(2026, 11, 21, 12, 0) });
    const lockedOne = lockedAlerts.optionsFor(q, 1);
    const lockedMany = lockedAlerts.optionsFor(null, 3);
    const clientWords = [q.title, q.text, 'Acme', q.agentName];
    const lockedOk = clientWords.every((w) => !JSON.stringify(lockedOne).includes(w)) && lockedMany.body === '' && lockedOne.actions.length === 0;
    record(results, 6, 'settings survive a restart (17.3), quiet hours and locked screen (16.4)', Boolean(survived && quietOk && dayOk && lockedOk), {
        survived, before, after, savedKeys: Object.keys(s2.all()), quiet: { result: inQuiet, notified: calls.notify.length, popups: calls.popup },
        daytime: { result: inDay, silent: dayCalls.notify[0] && dayCalls.notify[0].silent }, locked: { one: lockedOne, many: lockedMany },
    });
};

(async () => {
    const results = { at: new Date().toISOString(), claudeVersion: null, scenarios: {}, jobs: 0 };
    const serverEnv = { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const mongoUrl = resolveMongoUrl();
    if (/:(27017|27018)\b/.test(mongoUrl)) throw new Error('refusing to wipe a database on 27017 or 27018');
    const appLog = createLog({ dir: path.join(SANDBOX, 'logs') });
    const records = createRecords(RECORDS);
    const recordings = createRecordings({ dir: RECORDINGS });
    const allLines = [];
    const starts = [];
    let harness = null;
    let serverStopped = false;
    let serverLogScan = [];
    let mongo = null;
    let loop = null;
    let companyIds = [];

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version}`);

        await tryOutScenario(results, claude.path);
        if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);

        harness = await startHarness({ name: 'agents-results-teach', env: serverEnv });
        const { server, state } = harness;
        const { baseURL, companyId } = state;
        seenSecrets.add(state.password);
        mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
        await mongo.connect();
        const db = mongo.db(companyId);

        const session = await signIn(baseURL, state.users.owner.email, state.password);
        const secrets = memorySecrets(session);
        const owner = createApiClient({ baseURL, accessToken: session.accessToken, companyId });
        const app = createApi({ secrets, workspace: () => baseURL });
        const pc = await app.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Results PC', appVersion: '0.1.0' });
        if (pc.outcome !== 'ok') throw new Error(`registering the PC failed (${pc.outcome})`);
        const pcId = String(pc.computer._id);
        const mcpUrlFallback = () => `${baseURL}/mcp?companyId=${companyId}`;
        const project = await createProject(owner, { name: `Results ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [session.userId], createdBy: session.userId, isPrivate: true });
        const projectId = String(project._id);

        const makeAgent = async (name, description) => {
            const made = await owner.post('/api/v2/agents', { name, description, autonomy: 1, projectIds: [projectId], skills: [], allowedActions: ['task.get', 'task.comment'], rateLimitPerDay: 300 });
            if (!made.body || !made.body.status) throw new Error(`creating ${name} failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
            const id = String(made.body.data._id);
            const setOn = await owner.put(`/api/v2/agents/${id}`, { runsOn: 'computer' });
            if (!setOn.body || !setOn.body.status) throw new Error(`setting runsOn for ${name} failed (${setOn.status})`);
            const chose = await owner.put(`/api/v2/agents/${id}/choices`, { choices: { comment: 'self' } });
            const row = chose.body && chose.body.data && chose.body.data.kinds.find((k) => k.kind === 'comment');
            if (!row || row.choice !== 'self') throw new Error(`setting comment=self for ${name} failed (${chose.status})`);
            return id;
        };
        const makerId = await makeAgent('Maker', 'Makes small files and answers on the task');
        const writerId = await makeAgent('Writer', 'Answers one-line questions');

        const spawned = (opts) => {
            if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
            if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
            budget.jobs += 1;
            seenSecrets.add(opts.pass);
            Object.values(opts.helperPasses || {}).forEach((p) => seenSecrets.add(p));
            const start = { n: budget.jobs, at: Date.now(), prompt: opts.prompt, args: null, steps: [], end: null, cwd: opts.cwd };
            starts.push(start);
            say(`job: Claude job #${budget.jobs} starts`);
            const job = startJob({
                ...opts,
                spawnImpl: (bin, args, options) => { start.args = args.slice(); return spawn(bin, args, options); },
                onLine: (line) => { allLines.push(line); if (opts.onLine) opts.onLine(line); },
                onEvent: (event) => {
                    if (event.type === 'end' && (event.outcome === OUTCOME.LIMIT || event.outcome === OUTCOME.PLAN)) budget.planOut = `${event.outcome}: ${String(event.text || '').slice(0, 200)}`;
                    opts.onEvent(event);
                },
            });
            job.done.then((end) => {
                start.end = { at: Date.now(), outcome: end.outcome, text: String(end.text || '').slice(0, 300) };
                say(`job: Claude job #${start.n} ended (${end.outcome}) after ${((start.end.at - start.at) / 1000).toFixed(1)}s`);
            });
            return job;
        };

        const liveSteps = new Map();
        loop = createJobLoop({
            api: app, computerId: () => pcId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawned,
            store: createJobStore({ file: path.join(STORES, 'jobs.json') }), rootFolder: () => CHOSEN,
            records, recordings, model: 'haiku', pollMs: POLL_MS, mcpUrlFallback,
            onStep: (step, runId) => { if (!liveSteps.has(runId)) liveSteps.set(runId, []); liveSteps.get(runId).push(step); },
            log: (m) => { appLog.info(m); say(`loop: ${m}`); },
        });

        const runRow = (runId) => db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
        const until = async (test, ms) => {
            const deadline = Date.now() + ms;
            while (Date.now() < deadline) {
                if (await test()) return true;
                if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
                await sleep(300);
            }
            return false;
        };
        const waitEnd = async (runId) => {
            let row = null;
            await until(async () => {
                row = await runRow(runId).catch(() => null);
                return row && ['done', 'failed', 'stopped'].includes(row.status) && !loop.busy();
            }, RUN_TIMEOUT_MS);
            return row;
        };
        const newTask = (name) => createTask(owner, { project, name, user: state.users.owner, companyOwnerId: session.userId });
        const giveSolo = async (agentId, task) => {
            const res = await owner.post('/api/v2/agents/runs', { agentId, taskId: task._id, trigger: 'assignment' });
            if (!res.body || !res.body.status) throw new Error(`starting the run failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            return String(res.body.data._id);
        };
        const jobOfRun = (since) => starts.filter((s) => s.at >= since);

        loop.start();

        // 2: a finished job: what was made, where, which agent did what; the recording; screen 08; the open check.
        const task2 = await newTask('Make a file named hello.txt in the current folder that contains the words "hello from the agent". Then answer in one line.');
        const run2 = await giveSolo(makerId, task2);
        say(`S2: run ${run2} given`);
        const row2 = await waitEnd(run2);
        await sleep(1500);
        const detail = await app.runDetail(run2);
        const job = detail.job || {};
        const rec2 = recordings.get(run2);
        const local2 = summaryOf(rec2);
        const model2 = Pages.resultModel({ job: detail.job, local: local2 });
        const madeRel = rec2 && rec2.made.find((f) => path.basename(f) === 'hello.txt');
        const outside = path.join(SANDBOX, 'outside.txt');
        fs.writeFileSync(outside, 'not the job\'s');
        const relOutside = rec2 && rec2.root ? path.relative(rec2.root, outside) : null;
        const opened = madeRel ? recordings.jobFile(run2, madeRel) : null;
        const openCheck = {
            madeOpens: Boolean(opened && fs.readFileSync(opened, 'utf8').toLowerCase().includes('hello from the agent')),
            outsideRelRefused: recordings.jobFile(run2, relOutside) === null,
            outsideAbsRefused: recordings.jobFile(run2, outside) === null,
            unnamedRefused: (() => {
                if (!rec2 || !rec2.folder) return false;
                fs.writeFileSync(path.join(rec2.folder, 'not-named.txt'), 'x');
                return recordings.jobFile(run2, path.join(path.basename(rec2.folder), 'not-named.txt')) === null;
            })(),
            folderOpens: Boolean(rec2 && recordings.jobFolder(run2) === fs.realpathSync.native(rec2.folder)),
        };
        const lead = (job.agents || [])[0] || {};
        const checks2 = {
            runDone: Boolean(row2 && row2.status === 'done'),
            detailHasJob: detail.outcome === 'ok' && Boolean(detail.job),
            commentPosted: Boolean(job.comment && job.comment.commentId && String(job.comment.taskId) === String(task2._id)),
            taskInJob: Boolean(job.task && String(job.task._id) === String(task2._id) && String(job.projectId) === projectId),
            computerNamed: job.computerName === 'Results PC',
            leadIsMaker: lead.name === 'Maker' && lead.role === 'lead' && (lead.toolCalls || []).length > 0,
            recordingListsFile: Boolean(madeRel),
            recordingWhere: Boolean(rec2 && rec2.folder && rec2.root && fs.realpathSync.native(path.dirname(rec2.folder)) === fs.realpathSync.native(rec2.root)),
            screenListsFile: model2.files.some((f) => path.basename(f.file) === 'hello.txt' && f.kind === 'made'),
            screenTaskLink: Boolean(model2.task && model2.task.name && /^[a-f0-9]{24}$/.test(String(job.task && job.task._id)) && /^[a-f0-9]{24}$/.test(String(model2.projectId))),
            screenAnswerOnTask: Boolean(model2.answer && model2.answer.key === 'result.answerOnTask'),
            openCheck: Object.values(openCheck).every(Boolean),
        };
        record(results, 2, 'a finished job shows what was made, where and who did what (15.1/15.2)', Object.values(checks2).every(Boolean), {
            checks: checks2, openCheck, result: String((row2 && row2.result) || '').slice(0, 200),
            job: { status: job.status, comment: Boolean(job.comment), task: job.task && job.task.name, computerName: job.computerName, elapsedMs: job.elapsedMs, agents: (job.agents || []).map((a) => ({ name: a.name, role: a.role, actions: a.actions, toolCalls: a.toolCalls })) },
            recording: rec2 && { state: rec2.state, made: rec2.made, changed: rec2.changed, steps: rec2.steps.length, folderShort: local2.folderShort },
            screen08: { title: model2.title, sub: model2.sub, files: model2.files, task: model2.task, answer: model2.answer && model2.answer.key, agents: model2.agents.map((a) => ({ name: a.name, line: a.line, things: a.things })) },
        });

        // 4: a lesson taught for the project reaches the next job's instructions and is followed; deleted, it is gone.
        const taught = await app.addLesson({ projectId, text: LESSON });
        const listed = await app.listLessons(projectId);
        const task4a = await newTask('In one short sentence, what colour is the sky on a clear day?');
        const since4a = Date.now();
        const run4a = await giveSolo(writerId, task4a);
        say(`S4: run ${run4a} given with the lesson`);
        const row4a = await waitEnd(run4a);
        const job4a = jobOfRun(since4a)[0] || {};
        const removed = taught.lesson ? await app.deleteLesson(taught.lesson._id) : { outcome: 'none' };
        const listedAfter = await app.listLessons(projectId);
        const task4b = await newTask('In one short sentence, what colour is grass?');
        const since4b = Date.now();
        const run4b = await giveSolo(writerId, task4b);
        say(`S4: run ${run4b} given after the lesson was deleted`);
        const row4b = await waitEnd(run4b);
        const job4b = jobOfRun(since4b)[0] || {};
        const result4a = String((row4a && row4a.result) || '');
        const result4b = String((row4b && row4b.result) || '');
        const checks4 = {
            taught: taught.outcome === 'ok' && taught.status === 200 && Boolean(taught.lesson),
            listed: listed.lessons.some((l) => l.text === LESSON),
            promptHasLesson: String(job4a.prompt || '').includes(LESSON),
            runnerArgsPlain: Array.isArray(job4a.args) && job4a.args.includes('--model') && !job4a.args.join(' ').includes(LESSON),
            answerInFrench: row4a && row4a.status === 'done' && isFrench(result4a),
            deleted: removed.outcome === 'ok' && !listedAfter.lessons.some((l) => l.text === LESSON),
            nextPromptWithout: Boolean(job4b.prompt) && !String(job4b.prompt).includes(LESSON) && !/taught these rules/.test(job4b.prompt),
            nextRunDone: Boolean(row4b && row4b.status === 'done'),
        };
        record(results, 4, 'a lesson is used by the next job and gone once deleted (15.4)', Object.values(checks4).every(Boolean), {
            checks: checks4, lessonId: taught.lesson && taught.lesson._id, result4a: result4a.slice(0, 200), result4b: result4b.slice(0, 200), result4bEnglish: isEnglish(result4b),
            promptLessonLines: String(job4a.prompt || '').split('\n').filter((l) => /rules|French/.test(l)),
        });

        await loop.halt();

        // 5: the last 7 days match the runs of this check, the runs list, and the app's own records.
        const days = await app.agentDays(7);
        const today = Pages.todayModel(days.days);
        const rows = await db.collection('agent_runs').find({ status: { $in: ['done', 'failed', 'stopped'] } }).toArray();
        const local = recordings.list();
        const perAgent = [];
        for (const agent of (days.days && days.days.agents) || []) {
            const mine = rows.filter((r) => String(r.agentId) === String(agent.agentId));
            const listedRuns = {};
            for (const status of ['done', 'failed', 'stopped']) {
                const res = await owner.get(`/api/v2/agents/runs?agentId=${agent.agentId}&status=${status}`);
                listedRuns[status] = Array.isArray(res.body && res.body.data) ? res.body.data.length : -1;
            }
            const row = today.rows.find((r) => r.agentId === String(agent.agentId)) || { total: {}, days: [] };
            const todayCell = row.days.find((d) => d.date === days.days.to) || {};
            perAgent.push({
                name: agent.name, total: agent.total, db: { done: mine.filter((r) => r.status === 'done').length, failed: mine.filter((r) => r.status === 'failed').length, stopped: mine.filter((r) => r.status === 'stopped').length },
                runsList: listedRuns, screenTotal: row.total, screenToday: todayCell.done, localToday: Pages.localJobsOn(local, agent.name, days.days.to).length,
            });
        }
        const expectedDone = { Maker: 1, Writer: 2 };
        const checks5 = {
            answered: days.outcome === 'ok' && Boolean(days.days),
            bothAgents: ['Maker', 'Writer'].every((n) => perAgent.some((a) => a.name === n)),
            matchesThisCheck: perAgent.every((a) => a.total.done === (expectedDone[a.name] || 0)),
            matchesDb: perAgent.every((a) => a.total.done === a.db.done && a.total.failed === a.db.failed && a.total.stopped === a.db.stopped),
            matchesRunsList: perAgent.every((a) => a.total.done === a.runsList.done && a.total.failed === a.runsList.failed && a.total.stopped === a.runsList.stopped),
            screenAgrees: perAgent.every((a) => JSON.stringify(a.screenTotal) === JSON.stringify(a.total) && a.screenToday === a.total.done),
            localAgrees: perAgent.every((a) => a.localToday === a.total.done + a.total.failed + a.total.stopped),
            title: today.title.key === 'today.titleMany' && today.title.params.count === 3,
        };
        record(results, 5, 'the last 7 days match the jobs of this check (15.5)', Object.values(checks5).every(Boolean), { checks: checks5, timeZone: days.days && days.days.timeZone, from: days.days && days.days.from, to: days.days && days.days.to, perAgent, title: today.title });

        const serverLog = fs.readFileSync(server.logFile, 'latin1');
        const wantedNow = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
        serverLogScan = wantedNow.some((s) => serverLog.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(serverLog) ? [path.basename(server.logFile)] : [];

        // 3: no server, no database: the recording plays the same steps again.
        companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await mongo.close();
        mongo = null;
        await server.stop({ companyIds });
        serverStopped = true;
        const connects = [];
        const realConnect = net.Socket.prototype.connect;
        net.Socket.prototype.connect = function counted(...args) { connects.push(String(args[0] && (args[0].port || args[0]))); return realConnect.apply(this, args); };
        let offline;
        try {
            const reread = createRecordings({ dir: RECORDINGS });
            const rec = reread.get(run2);
            const summary = summaryOf(rec);
            const screen = Pages.resultModel({ job: null, local: summary });
            const strip = (s) => ({ agent: s.agent, kind: s.kind, text: s.text || null, file: s.file || null, at: s.at });
            const live = (liveSteps.get(run2) || []).map(strip);
            const played = (rec ? rec.steps : []).map(strip);
            const replayTeam = (steps) => {
                const team = TeamView.createTeam((rec && rec.team && rec.team.roster) || []);
                steps.forEach((s) => TeamView.applyStep(team, s));
                return JSON.stringify({ stage: team.stage, title: team.title, ended: team.ended, agents: [...team.agents.values()].map((a) => ({ name: a.name, mood: a.mood, line: a.line })) });
            };
            const fromLive = replayTeam(liveSteps.get(run2) || []);
            const fromDisk = replayTeam(rec ? rec.steps : []);
            const reachesServer = await new Promise((resolve) => {
                const socket = realConnect.call(new net.Socket(), { host: '127.0.0.1', port: Number(new URL(state.baseURL).port) });
                socket.on('connect', () => { socket.destroy(); resolve(true); });
                socket.on('error', () => resolve(false));
            });
            offline = {
                serverGone: !reachesServer,
                sameSteps: live.length > 0 && JSON.stringify(live) === JSON.stringify(played),
                sameScreen: fromLive === fromDisk,
                screenFromRecording: screen.sub.key === 'result.subLocal' && screen.canReplay && screen.files.some((f) => path.basename(f.file) === 'hello.txt'),
                noNetwork: connects.length === 0,
            };
            record(results, 3, 'a finished job plays again offline from this PC (15.3)', Object.values(offline).every(Boolean), {
                checks: offline, liveSteps: live.length, recordedSteps: played.length, kinds: played.map((s) => s.kind), connectsDuringReplay: connects.length, finalScreen: JSON.parse(fromDisk),
            });
        } finally {
            net.Socket.prototype.connect = realConnect;
        }
    } catch (e) {
        results.error = e instanceof Stop ? `stopped: ${e.message}` : e.stack;
        say(`ERROR ${results.error}`);
        process.exitCode = 1;
    }

    try {
        settingsScenario(results);
    } catch (e) {
        record(results, 6, 'settings survive a restart (17.3), quiet hours and locked screen (16.4)', false, { error: e.message });
    }

    if (loop) await loop.halt().catch(() => {});
    results.jobs = budget.jobs;
    results.planOut = budget.planOut;
    results.starts = starts.map((s) => ({ n: s.n, end: s.end && s.end.outcome, args: (s.args || []).filter((a) => a.startsWith('--')) }));

    // 7: nothing secret on disk.
    const wantedSecrets = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
    const leaks = (text) => wantedSecrets.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
    const scan = (files) => files.filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } });
    const dirs = [CHOSEN, TRY_DIR, ...walkFiles(CHOSEN).map((f) => path.dirname(f)), ...starts.map((s) => s.cwd).filter(Boolean)]
        .filter((d) => fs.existsSync(d)).map((d) => fs.realpathSync.native(d)).filter((d, i, all) => all.indexOf(d) === i);
    const transcriptDirs = dirs.map(transcriptDirOf);
    results.secretScan = {
        folders: scan([...walkFiles(CHOSEN), ...walkFiles(TRY_PARENT)]).map((f) => path.relative(HERE, f)),
        recordings: scan(walkFiles(RECORDINGS)).map((f) => path.relative(HERE, f)),
        recordingFiles: walkFiles(RECORDINGS).length,
        preferences: scan(walkFiles(SETTINGS_DIR)).map((f) => path.relative(HERE, f)),
        recordsAndLogs: scan([...walkFiles(path.join(SANDBOX, 'records')), ...walkFiles(path.join(SANDBOX, 'logs')), ...walkFiles(STORES), path.join(SANDBOX, 'try-out-hook.jsonl')]).map((f) => path.relative(HERE, f)),
        resultsFolder: scan(walkFiles(RESULTS)).map((f) => path.relative(HERE, f)),
        claudeTranscripts: scan(transcriptDirs.flatMap(walkFiles)),
        transcriptFilesScanned: transcriptDirs.flatMap(walkFiles).length,
        claudeStream: leaks(allLines.join('\n')),
        serverLog: serverLogScan,
        thisRunLog: leaks(logLines.join('\n')),
        argsOfJobs: starts.some((s) => leaks(JSON.stringify(s.args || []))),
    };
    results.secretScan.thisReport = leaks(JSON.stringify(results));
    const s = results.secretScan;
    s.pass = !s.folders.length && !s.recordings.length && !s.preferences.length && !s.recordsAndLogs.length && !s.resultsFolder.length
        && !s.claudeTranscripts.length && !s.claudeStream && !s.serverLog.length && !s.thisRunLog && !s.argsOfJobs && !s.thisReport && s.recordingFiles > 0;
    results.scenarios[7] = { title: 'secret scan', pass: s.pass };
    say(`scenario 7 (secret scan): ${s.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(s)}`);
    say(`${budget.jobs} real Claude jobs used (budget ${MAX_JOBS})`);

    fs.mkdirSync(RESULTS, { recursive: true });
    const stamp = results.at.replace(/[:.]/g, '-');
    const finalText = JSON.stringify(results, null, 2);
    if (!leaks(finalText)) fs.writeFileSync(path.join(RESULTS, `results-teach-${stamp}.json`), finalText);
    const finalLog = logLines.join('\n');
    if (!leaks(finalLog)) fs.writeFileSync(path.join(RESULTS, `results-teach-${stamp}.log`), `${finalLog}\n`);
    process.stdout.write(`Report: ${path.join(RESULTS, `results-teach-${stamp}.json`)}\n`);

    if (mongo) await mongo.close().catch(() => {});
    if (harness && !serverStopped) {
        companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await harness.server.stop({ companyIds });
    }
    setTimeout(() => process.exit(), 2000).unref();
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
