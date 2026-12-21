// Step 5 real-job check: talk and approve. The app's own job loop, talk panel, questions and free talk run Claude Code
// (haiku) jobs from a throwaway local server, with the live notes on the server's socket. A message mid-job is used,
// the app answers "What's everyone doing?" and "Pause" itself, a question answered in the app leaves the Inbox and the
// other way round, "Change it" supersedes, a guest-readable comment is always asked, a free helper talks as itself,
// the talk is kept for the owner only, and nothing secret is left on disk.
// Needs E2E_MONGODB_URL on a disposable database (never 27017/27018). Sessions and passes live only in memory.
//   node spikes/talk-approve/run.js [--only=1,3,4,5,6]   (1 also runs 2; 7 and 8 always run)
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');
const { io } = require('socket.io-client');
const { startHarness } = require('../../../e2e/support/harness');
const { resolveMongoUrl } = require('../../../e2e/support/env');
const { listCompanyIds } = require('../../../e2e/support/database');
const { createApiClient } = require('../../../e2e/support/api');
const { createProject, createTask } = require('../../../e2e/support/fixtures');
const { startJob } = require('../../main/claude/runner');
const { findClaude } = require('../../main/claude/find');
const { OUTCOME, KIND } = require('../../main/claude/parser');
const { createJobLoop } = require('../../main/jobs/jobLoop');
const { createJobStore } = require('../../main/jobs/jobStore');
const { createTalk } = require('../../main/jobs/talk');
const { createQuestions } = require('../../main/jobs/questions');
const { createFreeTalk } = require('../../main/jobs/freeTalk');
const { createApi } = require('../../main/helpers/api');
const { createLiveNotes } = require('../../main/helpers/liveNotes');
const { createRecords } = require('../../main/helpers/records');
const { createLog } = require('../../main/helpers/log');

const HERE = __dirname;
const SANDBOX = path.join(HERE, '.sandbox');
const CHOSEN = path.join(SANDBOX, 'chosen folder');
const STORES = path.join(SANDBOX, 'stores');
const RECORDS = { logsDir: path.join(SANDBOX, 'records', 'logs'), jobsDir: path.join(SANDBOX, 'records', 'jobs') };
const RESULTS = path.join(HERE, 'results');
const MAX_JOBS = 35;
const RUN_TIMEOUT_MS = 6 * 60 * 1000;
const NOTE_WAIT_MS = 20000;
const POLL_MS = 5000;
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean).map(Number);
const wanted = (n) => !ONLY.length || ONLY.includes(n);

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

(async () => {
    const results = { at: new Date().toISOString(), claudeVersion: null, scenarios: {}, jobs: 0 };
    const serverEnv = { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const mongoUrl = resolveMongoUrl();
    if (/:(27017|27018)\b/.test(mongoUrl)) throw new Error('refusing to wipe a database on 27017 or 27018');
    const harness = await startHarness({ name: 'agents-talk-approve', env: serverEnv });
    const { server, state } = harness;
    const { baseURL, companyId } = state;
    const mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
    await mongo.connect();
    const db = mongo.db(companyId);
    const appLog = createLog({ dir: path.join(SANDBOX, 'logs') });
    const records = createRecords(RECORDS);
    seenSecrets.add(state.password);
    const allLines = [];
    const starts = [];
    const notes = [];
    let liveNotes = null;
    let loop = null;

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version} at ${claude.path}`);

        const session = await signIn(baseURL, state.users.owner.email, state.password);
        const secrets = memorySecrets(session);
        const owner = createApiClient({ baseURL, accessToken: session.accessToken, companyId });
        const app = createApi({ secrets, workspace: () => baseURL });
        const pc = await app.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Talk PC', appVersion: '0.1.0' });
        if (pc.outcome !== 'ok') throw new Error(`registering the PC failed (${pc.outcome})`);
        const pcId = String(pc.computer._id);
        const mcpUrlFallback = () => `${baseURL}/mcp?companyId=${companyId}`;

        const privateProject = await createProject(owner, { name: `Talk ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [session.userId], createdBy: session.userId, isPrivate: true });
        const guestProject = await createProject(owner, { name: `Guest ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [session.userId, state.users.guest.userId], createdBy: session.userId, isPrivate: true });

        const makeAgent = async (name, description, allowedActions, project, comment) => {
            const made = await owner.post('/api/v2/agents', { name, description, autonomy: 1, projectIds: [String(project._id)], skills: [], allowedActions, rateLimitPerDay: 300 });
            if (!made.body || !made.body.status) throw new Error(`creating ${name} failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
            const id = String(made.body.data._id);
            const setOn = await owner.put(`/api/v2/agents/${id}`, { runsOn: 'computer' });
            if (!setOn.body || !setOn.body.status) throw new Error(`setting runsOn for ${name} failed (${setOn.status})`);
            if (comment) {
                const chose = await owner.put(`/api/v2/agents/${id}/choices`, { choices: { comment } });
                const row = chose.body && chose.body.data && chose.body.data.kinds.find((k) => k.kind === 'comment');
                if (!row || row.choice !== comment) throw new Error(`setting comment=${comment} for ${name} failed (${chose.status})`);
            }
            return id;
        };
        const leadId = await makeAgent('Team lead', 'Leads the team and answers on the task', ['task.get', 'task.comment'], privateProject, 'self');
        const researcherId = await makeAgent('Researcher', 'Reads tasks', ['task.get'], privateProject);
        const askerId = await makeAgent('Asker', 'Answers one-line tasks', ['task.get', 'task.comment'], privateProject, 'ask');
        const guestWriterId = await makeAgent('Guest writer', 'Answers one-line tasks', ['task.get', 'task.comment'], guestProject, 'self');
        const freeId = await makeAgent('Free helper', 'Knows the tasks of the talk project and answers questions about them briefly.', ['task.get'], privateProject);
        const agentName = { [leadId]: 'Team lead', [researcherId]: 'Researcher', [askerId]: 'Asker', [guestWriterId]: 'Guest writer', [freeId]: 'Free helper' };
        const team = await owner.post('/api/v2/agents/teams', { name: 'Talk team', leadId, helperIds: [researcherId] });
        if (!team.body || !team.body.status) throw new Error(`creating the team failed (${team.status}): ${JSON.stringify(team.body).slice(0, 300)}`);
        const teamId = String(team.body.data.team._id);

        const spawn = (who) => (opts) => {
            if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
            if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
            budget.jobs += 1;
            seenSecrets.add(opts.pass);
            Object.values(opts.helperPasses || {}).forEach((p) => seenSecrets.add(p));
            const start = { who, n: budget.jobs, at: Date.now(), resume: opts.resume || null, sessionId: null, steps: [], end: null, cwd: opts.cwd };
            starts.push(start);
            say(`${who}: Claude job #${budget.jobs} starts${opts.resume ? ' with --resume' : ''}`);
            const job = startJob({
                ...opts,
                onLine: (line) => { allLines.push(line); if (opts.onLine) opts.onLine(line); },
                onEvent: (event) => {
                    if (event.type === 'session' && event.sessionId) start.sessionId = event.sessionId;
                    if (event.type === 'step') start.steps.push({ agent: event.agent, kind: event.kind, text: String(event.text || '').slice(0, 120), at: Date.now() });
                    if (event.type === 'end' && (event.outcome === OUTCOME.LIMIT || event.outcome === OUTCOME.PLAN)) budget.planOut = `${event.outcome}: ${String(event.text || '').slice(0, 200)}`;
                    opts.onEvent(event);
                },
            });
            job.done.then((end) => {
                start.end = { at: Date.now(), outcome: end.outcome, text: String(end.text || '').slice(0, 300), sessionId: end.sessionId || null };
                say(`${who}: Claude job #${start.n} ended (${end.outcome}) after ${((start.end.at - start.at) / 1000).toFixed(1)}s`);
            });
            return job;
        };

        const stepHooks = [];
        loop = createJobLoop({
            api: app, computerId: () => pcId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawn('job'),
            store: createJobStore({ file: path.join(STORES, 'jobs.json') }), rootFolder: () => CHOSEN,
            records, model: 'haiku', pollMs: POLL_MS, mcpUrlFallback,
            onStep: (step, runId) => {
                talk.step(step, runId);
                stepHooks.forEach((hook) => hook(step, runId));
            },
            log: (m) => { appLog.info(m); say(`loop: ${m}`); },
        });
        const freeTalk = createFreeTalk({
            api: app, computerId: () => pcId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawn('free talk'),
            rootFolder: () => CHOSEN, model: () => 'haiku', mcpUrlFallback, log: (m) => { appLog.info(m); say(`free talk: ${m}`); },
        });
        const talk = createTalk({ jobs: loop, api: app, computerId: () => pcId, freeTalk, log: (m) => { appLog.info(m); say(`talk: ${m}`); } });
        const questions = createQuestions({ api: app, computerId: () => pcId, relay: (ask) => talk.relay(ask), log: (m) => say(`questions: ${m}`) });
        const inboxTwin = createQuestions({ api: app, computerId: () => pcId, log: (m) => say(`second client: ${m}`) });

        const noteHooks = [];
        liveNotes = createLiveNotes({
            io, workspace: () => baseURL, identity: () => app.identity(), token: () => secrets.accessToken(), refresh: () => app.refresh(),
            log: (m) => say(`notes: ${m}`),
            onNote: (kind, payload) => {
                notes.push({ kind, at: Date.now(), proposalId: payload.proposalId ? String(payload.proposalId) : null, status: payload.status || null, runId: payload.runId ? String(payload.runId) : null });
                if (kind === 'run.waiting' || kind === 'run.stop') loop.notice(kind, payload).catch(() => null);
                if (kind === 'proposal.changed' || kind === 'proposal.change' || kind === 'connected') {
                    Promise.resolve(questions.note(kind, payload)).catch((e) => say(`question note failed: ${e.message}`));
                    Promise.resolve(inboxTwin.note(kind === 'proposal.change' ? 'proposal.changed' : kind, { ...payload, status: kind === 'proposal.change' ? 'superseded' : payload.status })).catch(() => null);
                }
                noteHooks.forEach((hook) => hook(kind, payload));
            },
        });
        liveNotes.connect();

        const runRow = (runId) => db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
        const proposal = (id) => db.collection('agent_proposals').findOne({ _id: new ObjectId(id) });
        const proposalsOfRun = async (runId) => (await db.collection('agent_proposals').find({}).sort({ _id: 1 }).toArray()).filter((p) => String(p.runId || '') === String(runId));
        const commentsOn = (taskId) => db.collection('comments').find({ taskId: { $in: [new ObjectId(taskId), String(taskId)] } }).toArray();
        const activity = async (runId) => (await db.collection('apiActivityLogs').find({ runId: String(runId) }).toArray()).filter((a) => a.tool);
        const tokenAgent = async () => {
            const rows = await db.collection('apiTokens').find({}, { projection: { agentId: 1, runId: 1 } }).toArray();
            return new Map(rows.map((t) => [String(t._id), { agentId: t.agentId ? String(t.agentId) : null, runId: t.runId ? String(t.runId) : null }]));
        };
        const inboxIds = async () => {
            const res = await owner.get('/api/v2/agents/proposals?status=pending');
            return (Array.isArray(res.body && res.body.data) ? res.body.data : []).map((p) => String(p._id || p.id || p.proposalId));
        };
        const until = async (test, ms) => {
            const deadline = Date.now() + ms;
            while (Date.now() < deadline) {
                if (await test()) return true;
                if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
                await sleep(200);
            }
            return false;
        };
        const waitEnd = async (runId) => {
            let row = null;
            await until(async () => {
                row = await runRow(runId).catch(() => null);
                return row && ['done', 'failed', 'stopped'].includes(row.status);
            }, RUN_TIMEOUT_MS);
            return row;
        };
        const newTask = (project, name) => createTask(owner, { project, name, user: state.users.owner, companyOwnerId: session.userId });
        const giveSolo = async (agentId, task) => {
            const res = await owner.post('/api/v2/agents/runs', { agentId, taskId: task._id, trigger: 'assignment' });
            if (!res.body || !res.body.status) throw new Error(`starting the run failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            return String(res.body.data._id);
        };
        const record = (n, title, pass, extra) => {
            results.scenarios[n] = { title, pass, ...extra };
            say(`scenario ${n} (${title}): ${pass === null ? 'n/a' : pass ? 'PASS' : 'FAIL'} ${JSON.stringify(extra).slice(0, 3000)}; jobs so far ${budget.jobs}`);
        };
        const talkEntries = (since) => talk.snapshot().entries.filter((e) => e.at >= since).map((e) => ({ from: e.from, key: e.key || null, to: e.to ? e.to.name : null, agentName: e.agentName || null, reply: Boolean(e.reply), text: String(e.text || '').slice(0, 300) }));

        await until(() => liveNotes.connected(), 15000);
        say(`live notes connected: ${liveNotes.connected()}`);
        loop.start();
        const talkRuns = [];

        // 1 and 2: a team job, a message to the lead and one for the busy helper while it works; the app's own answers.
        if (wanted(1)) {
            const task1 = await newTask(privateProject, 'Pick a name for a small cafe by the sea');
            const res = await owner.post(`/api/v2/agents/teams/${teamId}/jobs`, { text: 'Have "researcher" read this task with its own AlianHub task tool and tell you its name. Then answer in one line.', taskId: String(task1._id) });
            if (!res.body || !res.body.status) throw new Error(`giving the team a job failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            const run1 = String(res.body.data.run._id);
            talkRuns.push(run1);
            say(`team job ${run1} given`);
            const sent = {};
            const since = Date.now();
            stepHooks.push((step, runId) => {
                if (runId !== run1 || sent.lead) return;
                if (step.kind !== KIND.HELPER_STARTS && step.kind !== KIND.WORKING && step.kind !== KIND.SEARCHING && step.kind !== KIND.READING) return;
                sent.lead = { at: Date.now(), whileStep: step.kind, pending: talk.send({ to: 'lead', text: 'Please use the word BANANA in your final answer.' }) };
            });
            stepHooks.push((step, runId) => {
                if (runId !== run1 || sent.helper || step.kind !== KIND.HELPER_STARTS) return;
                sent.helper = { at: Date.now(), pending: talk.send({ to: researcherId, text: 'Please put the word MANGO in what you tell the lead.' }) };
            });
            await until(() => sent.lead && sent.helper, 180000);
            const lead = sent.lead ? await sent.lead.pending : null;
            const helper = sent.helper ? await sent.helper.pending : null;
            const jobsBefore = budget.jobs;
            const everyoneAt = Date.now();
            const everyone = await talk.send({ to: 'lead', text: 'What’s everyone doing?' });
            const everyoneEntry = talk.snapshot().entries.filter((e) => e.at >= everyoneAt && e.key === 'talk.app.everyone').pop();
            const everyoneNoClaude = budget.jobs === jobsBefore;
            const row1 = await waitEnd(run1);
            await sleep(1500);
            const result1 = String((row1 && row1.result) || '');
            record(1, 'a message to the lead mid-job is used (10.1/10.3)', Boolean(lead && lead.outcome === 'sent' && /banana/i.test(result1) && helper && helper.outcome === 'passOn'), {
                leadOutcome: lead && lead.outcome, sentWhile: sent.lead && sent.lead.whileStep, helperOutcome: helper && helper.outcome, helperDelivered: helper && helper.delivered,
                runStatus: row1 && row1.status, result: result1.slice(0, 300), bananaInResult: /banana/i.test(result1), mangoInResult: /mango/i.test(result1),
                commentId: row1 && row1.commentId ? String(row1.commentId) : null, panel: talkEntries(since),
                jobsOfRun: starts.filter((s) => s.who === 'job' && s.at >= since).map((s) => ({ n: s.n, resume: Boolean(s.resume), end: s.end && s.end.outcome })),
            });

            const pauseBefore = budget.jobs;
            const pauseAt = Date.now();
            const paused = await talk.send({ to: 'lead', text: 'Pause' });
            const pausedEntry = talk.snapshot().entries.filter((e) => e.at >= pauseAt && e.from === 'app').pop();
            const loopPaused = loop.paused();
            const whilePaused = await talk.quick('everyone');
            const whilePausedEntry = talk.snapshot().entries.filter((e) => e.at >= pauseAt && e.key === 'talk.app.everyone').pop();
            await sleep(POLL_MS + 1000);
            const pauseNoClaude = budget.jobs === pauseBefore;
            await loop.carryOn();
            record(2, '"What\'s everyone doing?" and "Pause" answered by the app itself (10.4)', Boolean(everyone.outcome === 'answered' && everyoneEntry && everyoneEntry.text && everyoneNoClaude
                && paused.outcome === 'answered' && pausedEntry && pausedEntry.key === 'talk.app.paused' && loopPaused && pauseNoClaude && whilePaused.outcome === 'answered' && whilePausedEntry), {
                everyone: { outcome: everyone.outcome, answer: everyoneEntry && everyoneEntry.text, newClaudeJobs: budget.jobs - jobsBefore },
                pause: { outcome: paused.outcome, answer: pausedEntry && pausedEntry.text, loopPaused, newClaudeJobs: budget.jobs - pauseBefore, everyoneWhilePaused: whilePausedEntry && whilePausedEntry.text },
            });
        }

        // 3: two questions from one "ask" job; Yes in the app, then the other answered in the Inbox.
        if (wanted(3)) {
            const marker = 'asker-note-3';
            const task3 = await newTask(privateProject, `Write one short sentence about the sea. Before you answer, also add the comment "${marker}" on this task yourself with your AlianHub tool task_comment.`);
            const run3 = await giveSolo(askerId, task3);
            say(`S3: run ${run3} given`);
            const row3 = await waitEnd(run3);
            await until(async () => (await proposalsOfRun(run3)).length >= 2 && questions.list().filter((q) => q.runId === run3).length >= 2, NOTE_WAIT_MS);
            await inboxTwin.refresh();
            const asked = questions.list().filter((q) => q.runId === run3);
            const props = await proposalsOfRun(run3);
            const viaMcp = asked.find((q) => q.text.includes(marker) && !/answer/i.test(q.title || '')) || asked[0];
            const other = asked.find((q) => q !== viaMcp);
            const out = { runStatus: row3 && row3.status, proposals: props.map((p) => ({ id: String(p._id), status: p.status, what: String(p.what || p.title || '').slice(0, 80), computerId: String(p.computerId || '') === pcId, undoable: p.undoable })), questions: asked.map((q) => ({ id: q.proposalId, agentName: q.agentName, title: q.title, text: q.text.slice(0, 300), where: q.where, undoable: q.undoable })) };
            if (!viaMcp || !other) {
                record(3, 'a question answered Yes in the app leaves the Inbox (11.2/11.3)', false, { ...out, note: 'fewer than two questions' });
            } else {
                const firstAt = Date.now();
                const yes = await questions.answer(viaMcp.proposalId, true);
                await until(async () => ['approved', 'edited'].includes((await proposal(viaMcp.proposalId)).status), NOTE_WAIT_MS);
                const approved = await proposal(viaMcp.proposalId);
                await until(() => !inboxTwin.list().some((q) => q.proposalId === viaMcp.proposalId), NOTE_WAIT_MS);
                const comments = await commentsOn(task3._id);
                const commentPosted = comments.some((c) => JSON.stringify(c).includes(marker));
                const inboxAfterYes = await inboxIds();
                const noteYes = notes.find((n) => n.at >= firstAt && n.kind === 'proposal.changed' && n.proposalId === viaMcp.proposalId && n.status !== 'pending');
                const twinDropped = !inboxTwin.list().some((q) => q.proposalId === viaMcp.proposalId);

                const secondAt = Date.now();
                const inboxYes = await owner.post(`/api/v2/agents/proposals/${other.proposalId}/approve`, {});
                const appDropped = await until(() => !questions.list().some((q) => q.proposalId === other.proposalId), NOTE_WAIT_MS);
                const noteInbox = notes.find((n) => n.at >= secondAt && n.kind === 'proposal.changed' && n.proposalId === other.proposalId && n.status !== 'pending');
                const fullText = viaMcp.text.includes(marker) && typeof viaMcp.undoable === 'boolean' && viaMcp.where && viaMcp.where.kind === 'task';
                record(3, 'a question answered Yes in the app leaves the Inbox (11.2/11.3)', Boolean(fullText && yes.outcome === 'ok' && approved && ['approved', 'edited'].includes(approved.status) && commentPosted
                    && !inboxAfterYes.includes(viaMcp.proposalId) && noteYes && twinDropped && inboxYes.status === 200 && appDropped && noteInbox), {
                    ...out, yes: yes.outcome, statusAfterYes: approved && approved.status, commentPosted, inInboxAfterYes: inboxAfterYes.includes(viaMcp.proposalId),
                    noteAfterYes: noteYes || null, secondClientDropped: twinDropped,
                    inboxApprove: inboxYes.status, appListDroppedByNote: appDropped, noteAfterInbox: noteInbox || null, appListAfter: questions.list().map((q) => q.proposalId),
                });
            }
        }

        // 4: "Change it" while the job still runs.
        if (wanted(4)) {
            const task4 = await newTask(privateProject, 'Add the comment "draft one: the sea is blue" on this task with your AlianHub tool task_comment. When it says it waits for the person, read this task three more times with your AlianHub tool task_get, one call at a time, then answer in one line.');
            const run4 = await giveSolo(askerId, task4);
            say(`S4: run ${run4} given`);
            const change = {};
            noteHooks.push((kind, payload) => {
                if (change.started || kind !== 'proposal.changed' || payload.status !== 'pending' || String(payload.runId || '') !== run4) return;
                change.started = { at: Date.now(), proposalId: String(payload.proposalId), runningThen: loop.runningId() === run4 };
                change.pending = (async () => {
                    await until(() => questions.list().some((q) => q.proposalId === change.started.proposalId), NOTE_WAIT_MS);
                    return questions.change(change.started.proposalId, 'Write it in French instead, and add the comment again.');
                })();
            });
            const since = Date.now();
            const row4 = await waitEnd(run4);
            await until(() => change.pending, 5000);
            const changed = change.pending ? await change.pending : null;
            await sleep(3000);
            const old = change.started ? await proposal(change.started.proposalId) : null;
            const approveOld = change.started ? await owner.post(`/api/v2/agents/proposals/${change.started.proposalId}/approve`, {}) : null;
            const props = await proposalsOfRun(run4);
            const newer = props.filter((p) => change.started && String(p._id) !== change.started.proposalId && p._id.getTimestamp().getTime() >= change.started.at - 1000);
            const newAsQuestion = newer.filter((p) => questions.list().some((q) => q.proposalId === String(p._id)));
            const relayed = changed && changed.relayed;
            const ok = changed && changed.outcome === 'ok' && old && old.status === 'superseded' && approveOld && approveOld.status === 409
                && (relayed === 'sent' ? newAsQuestion.length >= 1 : true);
            record(4, '"Change it" supersedes and the agent makes a new version (11.2)', Boolean(ok), {
                runStatus: row4 && row4.status, jobRunningWhenAsked: change.started && change.started.runningThen, change: changed, oldStatus: old && old.status, approveOld: approveOld && approveOld.status,
                proposals: props.map((p) => ({ id: String(p._id), status: p.status, what: String(p.what || p.title || '').slice(0, 100) })),
                newVersions: newer.map((p) => String(p._id)), newVersionsAsQuestions: newAsQuestion.map((p) => String(p._id)), result: String((row4 && row4.result) || '').slice(0, 200), panel: talkEntries(since),
            });
        }

        // 5: comments "by itself", but a guest can read the task.
        if (wanted(5)) {
            const marker = 'guest-note-5';
            const task5 = await newTask(guestProject, `Write one short sentence about the sky. Before you answer, also add the comment "${marker}" on this task yourself with your AlianHub comment tool.`);
            const run5 = await giveSolo(guestWriterId, task5);
            say(`S5: run ${run5} given`);
            const row5 = await waitEnd(run5);
            await sleep(1500);
            const props = await proposalsOfRun(run5);
            const comments = await commentsOn(task5._id);
            const byAgent = comments.filter((c) => String(c.agentId || '') === guestWriterId);
            const resultProposal = props.find((p) => /answer|result/i.test(JSON.stringify(p.what || p.title || '')) || (p.changes || []).length === 1);
            record(5, 'a guest-readable comment is always asked (11.5)', Boolean(row5 && row5.status === 'done' && !row5.commentId && byAgent.length === 0 && props.length >= 1 && props.every((p) => p.status === 'pending')), {
                runStatus: row5 && row5.status, commentId: row5 && row5.commentId ? String(row5.commentId) : null, commentsByAgent: byAgent.length,
                proposals: props.map((p) => ({ status: p.status, what: String(p.what || p.title || '').slice(0, 100), why: String(p.why || '').slice(0, 160) })), resultProposal: Boolean(resultProposal),
                mcpComment: (await activity(run5)).filter((a) => /comment/.test(a.tool)).map((a) => ({ tool: a.tool, status: a.statusCode })),
            });
        }

        // 6: a free helper talks as itself, then a follow-up resumes the same conversation.
        if (wanted(6)) {
            const task6 = await newTask(privateProject, 'Plan the spring picnic');
            const before = budget.jobs;
            const since = Date.now();
            const first = await talk.send({ to: freeId, name: 'Free helper', text: `Read the AlianHub task with id ${task6._id} with your AlianHub task tool. Tell me its name and your own name, in one line.` });
            await talk.freeSettled();
            const firstAnswer = talk.snapshot().entries.filter((e) => e.at >= since && e.free && e.from !== 'person').pop();
            const talk1 = starts.filter((s) => s.who === 'free talk' && s.at >= since)[0];
            const talkRun1 = (await db.collection('agent_runs').find({ trigger: 'talk' }).sort({ _id: -1 }).limit(1).toArray())[0];
            const followAt = Date.now();
            const second = await talk.send({ to: freeId, name: 'Free helper', text: 'What was the name of the task I just asked you about? One line.' });
            await talk.freeSettled();
            const secondAnswer = talk.snapshot().entries.filter((e) => e.at >= followAt && e.free && e.from !== 'person').pop();
            const talk2 = starts.filter((s) => s.who === 'free talk' && s.at >= followAt)[0];
            const talkRun2 = (await db.collection('agent_runs').find({ trigger: 'talk' }).sort({ _id: -1 }).limit(1).toArray())[0];
            const tokens = await tokenAgent();
            const rows = talkRun1 ? await activity(talkRun1._id) : [];
            const ownPass = rows.length > 0 && rows.every((r) => String(r.agentId) === freeId && (tokens.get(String(r.tokenId)) || {}).agentId === freeId && (tokens.get(String(r.tokenId)) || {}).runId === String(talkRun1._id));
            const comments = await db.collection('comments').find({ agentId: { $in: [freeId, new ObjectId(freeId)] } }).toArray();
            if (talkRun1) talkRuns.push(String(talkRun1._id));
            const asItself = firstAnswer && firstAnswer.from === 'agent' && firstAnswer.agentName === 'Free helper';
            const resumed = talk2 && talk1 && talk2.resume && talk2.resume === (talk1.end && talk1.end.sessionId || talk1.sessionId);
            record(6, 'a free helper talks as itself (10.2)', Boolean(first.outcome === 'asking' && asItself && ownPass && comments.length === 0 && talkRun1 && talkRun1.status === 'done' && !talkRun1.commentId
                && second.outcome === 'asking' && secondAnswer && secondAnswer.from === 'agent' && resumed && talkRun2 && String(talkRun2._id) !== String(talkRun1._id) && talkRun2.status === 'done'), {
                first: first.outcome, firstAnswer: firstAnswer && { from: firstAnswer.from, agentName: firstAnswer.agentName, text: String(firstAnswer.text || '').slice(0, 300) },
                talkRun: talkRun1 && { status: talkRun1.status, trigger: talkRun1.trigger, agent: agentName[String(talkRun1.agentId)], commentId: talkRun1.commentId || null, taskId: talkRun1.taskId || null },
                activity: rows.map((r) => ({ tool: r.tool, agent: agentName[String(r.agentId)], passOf: agentName[(tokens.get(String(r.tokenId)) || {}).agentId] || null, status: r.statusCode })), ownPass,
                commentsByHelper: comments.length,
                followUp: second.outcome, followUpAnswer: secondAnswer && { from: secondAnswer.from, agentName: secondAnswer.agentName, text: String(secondAnswer.text || '').slice(0, 300) },
                resumedSameSession: Boolean(resumed), secondTalkRun: talkRun2 && { status: talkRun2.status, newRun: String(talkRun2._id) !== String(talkRun1 && talkRun1._id) },
                newClaudeJobs: budget.jobs - before,
            });
        }

        // 7: the talk turns are kept on the run, for the owner only.
        if (talkRuns.length) {
            const member = await signIn(baseURL, state.users.member.email, state.password);
            const admin = await signIn(baseURL, state.users.admin.email, state.password);
            const memberApi = createApiClient({ baseURL, accessToken: member.accessToken, companyId });
            const adminApi = createApiClient({ baseURL, accessToken: admin.accessToken, companyId });
            const rows = [];
            for (const runId of talkRuns) {
                const mine = await owner.get(`/api/v2/agents/runs/${runId}/talk`);
                const turns = (mine.body && mine.body.data && mine.body.data.turns) || [];
                rows.push({
                    runId, owner: mine.status, turns: turns.map((t) => ({ from: t.from, agentName: t.agentName, text: String(t.text || '').slice(0, 120) })),
                    member: (await memberApi.get(`/api/v2/agents/runs/${runId}/talk`)).status, admin: (await adminApi.get(`/api/v2/agents/runs/${runId}/talk`)).status,
                });
            }
            record(7, 'the talk turns are stored on the run for the owner only (10.5)', rows.every((r) => r.owner === 200 && r.turns.length >= 2 && r.turns.some((t) => t.from === 'person') && r.turns.some((t) => t.from === 'agent') && r.member === 404 && r.admin === 404), { rows });
        }
        await loop.halt();
    } catch (e) {
        results.error = e instanceof Stop ? `stopped: ${e.message}` : e.stack;
        say(`ERROR ${results.error}`);
        process.exitCode = 1;
    } finally {
        if (loop) await loop.halt().catch(() => {});
        if (liveNotes) liveNotes.disconnect();
        results.jobs = budget.jobs;
        results.planOut = budget.planOut;
        results.starts = starts.map((s) => ({ who: s.who, n: s.n, resume: Boolean(s.resume), end: s.end && s.end.outcome, steps: s.steps }));
        results.notes = notes;

        const wantedSecrets = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
        const leaks = (text) => wantedSecrets.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
        const scan = (files) => files.filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } });
        const dirs = [CHOSEN, ...walkFiles(CHOSEN).map((f) => path.dirname(f)), ...starts.map((s) => s.cwd).filter(Boolean)]
            .filter((d) => fs.existsSync(d) && !d.includes('.alianhub')).map((d) => fs.realpathSync.native(d)).filter((d, i, all) => all.indexOf(d) === i);
        const transcriptDirs = dirs.map((d) => path.join(os.homedir(), '.claude', 'projects', d.replace(/[^A-Za-z0-9]/g, '-')));
        const runRows = await mongo.db(companyId).collection('agent_runs').find({}).toArray().catch(() => []);
        results.secretScan = {
            chosenFolder: scan(walkFiles(CHOSEN)).map((f) => path.relative(HERE, f)),
            recordsAndAppLog: scan([...walkFiles(path.join(SANDBOX, 'records')), ...walkFiles(path.join(SANDBOX, 'logs')), ...walkFiles(STORES)]).map((f) => path.relative(HERE, f)),
            runsInDb: runRows.filter((r) => leaks(JSON.stringify({ result: r.result, error: r.error, reason: r.reason, talk: r.talk, turns: r.turns }))).length,
            resultsFolder: scan(walkFiles(RESULTS)).map((f) => path.relative(HERE, f)),
            claudeTranscripts: scan(transcriptDirs.flatMap(walkFiles)),
            transcriptFilesScanned: transcriptDirs.flatMap(walkFiles).length,
            claudeStream: leaks(allLines.join('\n')),
            serverLog: scan([server.logFile]).map((f) => path.basename(f)),
            thisRunLog: leaks(logLines.join('\n')),
        };
        results.secretScan.thisReport = leaks(JSON.stringify(results));
        const s = results.secretScan;
        s.pass = !s.chosenFolder.length && !s.recordsAndAppLog.length && !s.runsInDb && !s.resultsFolder.length
            && !s.claudeTranscripts.length && !s.claudeStream && !s.serverLog.length && !s.thisRunLog && !s.thisReport;
        results.scenarios[8] = { title: 'secret scan', pass: s.pass };
        say(`scenario 8 (secret scan): ${s.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(s)}`);
        say(`${budget.jobs} real Claude jobs used (budget ${MAX_JOBS})`);

        fs.mkdirSync(RESULTS, { recursive: true });
        const stamp = results.at.replace(/[:.]/g, '-');
        const finalText = JSON.stringify(results, null, 2);
        if (!leaks(finalText)) fs.writeFileSync(path.join(RESULTS, `talk-approve-${stamp}.json`), finalText);
        const finalLog = logLines.join('\n');
        if (!leaks(finalLog)) fs.writeFileSync(path.join(RESULTS, `talk-approve-${stamp}.log`), `${finalLog}\n`);
        process.stdout.write(`Report: ${path.join(RESULTS, `talk-approve-${stamp}.json`)}\n`);

        await mongo.close().catch(() => {});
        const companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await server.stop({ companyIds });
        setTimeout(() => process.exit(), 2000).unref();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
