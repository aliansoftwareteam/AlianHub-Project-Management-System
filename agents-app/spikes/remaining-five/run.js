// Real-job check of the five remaining items: Yes wording per action, "Change it" after the job ended, a job's talk
// in the agent chat, the computers list, and the first-start button. The app's own job loop and questions run Claude
// Code (haiku) jobs from a throwaway local server; nothing secret is left on disk.
// Needs E2E_MONGODB_URL on a disposable database (never 27017/27018). Sessions and passes live only in memory.
//   node spikes/remaining-five/run.js
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { MongoClient, ObjectId } = require('mongodb');
const { io } = require('socket.io-client');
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
const { createQuestions } = require('../../main/jobs/questions');
const { createApi } = require('../../main/helpers/api');
const { createLiveNotes } = require('../../main/helpers/liveNotes');
const { createRecords } = require('../../main/helpers/records');
const { createLog } = require('../../main/helpers/log');

const HERE = __dirname;
const APP_ROOT = path.join(HERE, '..', '..');
const REPO = path.join(APP_ROOT, '..');
const SANDBOX = path.join(HERE, '.sandbox');
const CHOSEN = path.join(SANDBOX, 'chosen folder');
const STORES = path.join(SANDBOX, 'stores');
const RECORDS = { logsDir: path.join(SANDBOX, 'records', 'logs'), jobsDir: path.join(SANDBOX, 'records', 'jobs') };
const RESULTS = path.join(HERE, 'results');
const MAX_JOBS = 12;
const RUN_TIMEOUT_MS = 6 * 60 * 1000;
const NOTE_WAIT_MS = 20000;
const POLL_MS = 3000;
const ENDED = ['done', 'failed', 'stopped', 'skipped'];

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

const pick = (obj, key) => String(key).split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), obj);

/* The two label lookups exactly as shipped: the renderer's yesKey line and the web Inbox's yesKeyOf, read from source. */
const appYesWords = (kind) => {
    const strings = JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'locales', 'en.json'), 'utf8'));
    const source = fs.readFileSync(path.join(APP_ROOT, 'renderer', 'app.js'), 'utf8');
    const line = source.match(/const yesKey = (\(kind\) => .*);\r?\n/);
    if (!line) return { error: 'yesKey not found in renderer/app.js' };
    const lookup = (key) => pick(strings, key);
    const yesKey = vm.runInNewContext(line[1], { lookup });
    const key = yesKey(kind);
    return { key, words: lookup(key) };
};

const webYesWords = (kind) => {
    const source = fs.readFileSync(path.join(REPO, 'frontend', 'src', 'views', 'Inbox', 'approvalQueue.js'), 'utf8');
    const kinds = source.match(/const YES_KINDS = (Object\.freeze\(\[[^\]]*\]\));/);
    const fn = source.match(/export const yesKeyOf = (\(proposal\) => \{[\s\S]*?\n\});/);
    if (!kinds || !fn) return { error: 'yesKeyOf not found in approvalQueue.js' };
    const yesKeyOf = vm.runInNewContext(`const YES_KINDS = ${kinds[1]}; (${fn[1]})`, {});
    const sandbox = { module: { exports: {} } };
    vm.runInNewContext(fs.readFileSync(path.join(REPO, 'frontend', 'src', 'locales', 'en.js'), 'utf8').replace(/^export default/m, 'module.exports ='), sandbox);
    const key = yesKeyOf({ yesKind: kind });
    return { key, words: pick(sandbox.module.exports, key) };
};

(async () => {
    const results = { at: new Date().toISOString(), claudeVersion: null, scenarios: {}, jobs: 0 };
    const serverEnv = { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const mongoUrl = resolveMongoUrl();
    if (/:(27017|27018)\b/.test(mongoUrl)) throw new Error('refusing to wipe a database on 27017 or 27018');
    const harness = await startHarness({ name: 'agents-remaining-five', env: serverEnv });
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
    let liveNotes = null;
    let loop = null;

    const record = (n, title, pass, extra) => {
        results.scenarios[n] = { title, pass, ...extra };
        say(`scenario ${n} (${title}): ${pass === null ? 'n/a' : pass ? 'PASS' : 'FAIL'} ${JSON.stringify(extra).slice(0, 3000)}; jobs so far ${budget.jobs}`);
    };

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version}`);

        // Three sign-ins of the owner: the PC's app, a second PC, and the web app (a session no PC registered with).
        const pcSession = await signIn(baseURL, state.users.owner.email, state.password);
        const pc2Session = await signIn(baseURL, state.users.owner.email, state.password);
        const webSession = await signIn(baseURL, state.users.owner.email, state.password);
        const secrets = memorySecrets(pcSession);
        const app = createApi({ secrets, workspace: () => baseURL });
        const app2 = createApi({ secrets: memorySecrets(pc2Session), workspace: () => baseURL });
        const owner = createApiClient({ baseURL, accessToken: webSession.accessToken, companyId });
        const pc = await app.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Check PC', appVersion: '0.1.7' });
        if (pc.outcome !== 'ok') throw new Error(`registering the PC failed (${pc.outcome})`);
        const pcId = String(pc.computer._id);
        const pc2 = await app2.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Second PC', appVersion: '0.1.6' });
        if (pc2.outcome !== 'ok') throw new Error(`registering the second PC failed (${pc2.outcome})`);
        const pc2Id = String(pc2.computer._id);
        const mcpUrlFallback = () => `${baseURL}/mcp?companyId=${companyId}`;

        const project = await createProject(owner, { name: `Five ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [pcSession.userId], createdBy: pcSession.userId, isPrivate: true });
        const made = await owner.post('/api/v2/agents', { name: 'Asker', description: 'Answers one-line tasks', autonomy: 1, projectIds: [String(project._id)], skills: [], allowedActions: ['task.get', 'task.comment'], rateLimitPerDay: 300 });
        if (!made.body || !made.body.status) throw new Error(`creating the agent failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
        const askerId = String(made.body.data._id);
        if (!(await owner.put(`/api/v2/agents/${askerId}`, { runsOn: 'computer' })).body.status) throw new Error('setting runsOn failed');
        const chose = await owner.put(`/api/v2/agents/${askerId}/choices`, { choices: { comment: 'ask' } });
        const row = chose.body && chose.body.data && chose.body.data.kinds.find((k) => k.kind === 'comment');
        if (!row || row.choice !== 'ask') throw new Error(`setting comment=ask failed (${chose.status})`);

        const spawn = (opts) => {
            if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
            if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
            budget.jobs += 1;
            seenSecrets.add(opts.pass);
            Object.values(opts.helperPasses || {}).forEach((p) => seenSecrets.add(p));
            const start = { n: budget.jobs, at: Date.now(), prompt: String(opts.prompt || ''), end: null, cwd: opts.cwd };
            starts.push(start);
            say(`Claude job #${budget.jobs} starts`);
            const job = startJob({
                ...opts,
                onLine: (line) => { allLines.push(line); if (opts.onLine) opts.onLine(line); },
                onEvent: (event) => {
                    if (event.type === 'end' && (event.outcome === OUTCOME.LIMIT || event.outcome === OUTCOME.PLAN)) budget.planOut = `${event.outcome}: ${String(event.text || '').slice(0, 200)}`;
                    opts.onEvent(event);
                },
            });
            job.done.then((end) => {
                start.end = { at: Date.now(), outcome: end.outcome };
                say(`Claude job #${start.n} ended (${end.outcome}) after ${((start.end.at - start.at) / 1000).toFixed(1)}s`);
            });
            return job;
        };

        const stepHooks = [];
        loop = createJobLoop({
            api: app, computerId: () => pcId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawn,
            store: createJobStore({ file: path.join(STORES, 'jobs.json') }), rootFolder: () => CHOSEN,
            records, model: 'haiku', pollMs: POLL_MS, mcpUrlFallback,
            onStep: (step, runId) => stepHooks.forEach((hook) => hook(step, runId)),
            log: (m) => { appLog.info(m); say(`loop: ${m}`); },
        });
        const questions = createQuestions({ api: app, computerId: () => pcId, log: (m) => say(`questions: ${m}`) });
        liveNotes = createLiveNotes({
            io, workspace: () => baseURL, identity: () => app.identity(), token: () => secrets.accessToken(), refresh: () => app.refresh(),
            log: (m) => say(`notes: ${m}`),
            onNote: (kind, payload) => {
                if (kind === 'run.waiting' || kind === 'run.stop') loop.notice(kind, payload).catch(() => null);
                if (kind === 'proposal.changed' || kind === 'connected') Promise.resolve(questions.note(kind, payload)).catch(() => null);
            },
        });
        liveNotes.connect();

        const runRow = (runId) => db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
        const proposal = (id) => db.collection('agent_proposals').findOne({ _id: new ObjectId(id) });
        const proposalsOfRun = async (runId) => (await db.collection('agent_proposals').find({}).sort({ _id: 1 }).toArray()).filter((p) => String(p.runId || '') === String(runId));
        const commentsOn = (taskId) => db.collection('comments').find({ taskId: { $in: [new ObjectId(taskId), String(taskId)] } }).toArray();
        const until = async (test, ms) => {
            const deadline = Date.now() + ms;
            while (Date.now() < deadline) {
                if (await test()) return true;
                if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
                await sleep(250);
            }
            return false;
        };
        const waitEnd = async (runId) => {
            let r = null;
            await until(async () => {
                r = await runRow(runId).catch(() => null);
                return r && ENDED.includes(r.status);
            }, RUN_TIMEOUT_MS);
            return r;
        };
        const pendingQuestionsOf = async (runId) => {
            await until(async () => (await proposalsOfRun(runId)).some((p) => p.status === 'pending'), NOTE_WAIT_MS);
            await questions.refresh();
            return questions.list().filter((q) => q.runId === runId);
        };
        const newTask = (name) => createTask(owner, { project, name, user: state.users.owner, companyOwnerId: pcSession.userId });
        const giveSolo = async (task) => {
            const res = await owner.post('/api/v2/agents/runs', { agentId: askerId, taskId: task._id, trigger: 'assignment' });
            if (!res.body || !res.body.status) throw new Error(`starting the run failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            return String(res.body.data._id);
        };

        await until(() => liveNotes.connected(), 15000);
        say(`live notes connected: ${liveNotes.connected()}`);
        loop.start();

        // Item 2 (with item 1's turns posted while the job runs): an "ask" job's held comment is a question that says
        // "Yes, post the comment" in the app and in the web Inbox.
        const taskA = await newTask('Write one short sentence about the sea.');
        const run1 = await giveSolo(taskA);
        say(`job 1: run ${run1}`);
        const talkPosts = {};
        stepHooks.push((step, runId) => {
            if (runId !== run1 || talkPosts.person) return;
            talkPosts.person = app.postTalk(run1, { from: 'person', agentId: askerId, text: 'Keep it to one line, please.', computerId: pcId });
            talkPosts.agent = talkPosts.person.then(() => app.postTalk(run1, { from: 'agent', agentId: askerId, text: 'Will do: one line.', computerId: pcId }));
        });
        const row1 = await waitEnd(run1);
        const asked1 = await pendingQuestionsOf(run1);
        const q1 = asked1[0];
        const person = talkPosts.person ? await talkPosts.person : null;
        const agentTurn = talkPosts.agent ? await talkPosts.agent : null;
        const inboxRes = await owner.get('/api/v1/inbox', { query: { tab: 'approval', limit: 50 } });
        const inboxRows = (inboxRes.body && inboxRes.body.data && inboxRes.body.data.proposals) || [];
        const inboxRow = Array.isArray(inboxRows) ? inboxRows.find((r) => q1 && String(r.proposalId || r.sourceId) === q1.proposalId) : null;
        const aiInbox = await owner.get('/api/v2/agents/proposals?status=pending');
        const aiRow = (Array.isArray(aiInbox.body && aiInbox.body.data) ? aiInbox.body.data : []).find((p) => q1 && String(p._id || p.id) === q1.proposalId);
        const appWords = appYesWords(q1 && q1.yesKind);
        const webWords = webYesWords(inboxRow && inboxRow.yesKind);
        const yesText = 'Yes, post the comment';
        record(2, 'a real question says "Yes, post the comment" in the app and the Inbox', Boolean(row1 && row1.status === 'done' && q1 && q1.yesKind === 'comment'
            && inboxRow && inboxRow.yesKind === 'comment' && aiRow && aiRow.yesKind === 'comment' && appWords.words === yesText && webWords.words === yesText), {
            runStatus: row1 && row1.status, questions: asked1.map((q) => ({ id: q.proposalId, yesKind: q.yesKind, title: String(q.title || '').slice(0, 100) })),
            inboxStatus: inboxRes.status, inboxRowYesKind: inboxRow ? inboxRow.yesKind : null, aiInboxYesKind: aiRow ? aiRow.yesKind : null, app: appWords, web: webWords,
        });
        if (!q1) throw new Error('job 1 asked nothing, so Change it cannot be checked');

        // Item 3: Change it after the job ended queues a change job pinned to this PC.
        await loop.halt();
        const commentsBefore = (await commentsOn(taskA._id)).length;
        const words = 'Make it one line in French.';
        const changed = await questions.change(q1.proposalId, words);
        const run2 = changed.runId;
        const row2Queued = run2 ? await runRow(run2) : null;
        const oldAfter = await proposal(q1.proposalId);
        const approveOld = await owner.post(`/api/v2/agents/proposals/${q1.proposalId}/approve`, {});
        const pc2Waiting = await app2.waitingRuns(pc2Id);
        const pc2Take = run2 ? await app2.takeRun(run2, pc2Id) : null;
        const jobsBefore2 = budget.jobs;
        loop.start();
        const row2 = run2 ? await waitEnd(run2) : null;
        const job2 = starts.find((s) => s.n === jobsBefore2 + 1);
        const prompt2 = (job2 && job2.prompt) || '';
        const asked2 = run2 ? await pendingQuestionsOf(run2) : [];
        const commentsBeforeYes = (await commentsOn(taskA._id)).length;
        const q2 = asked2[0];
        const yes2 = q2 ? await questions.answer(q2.proposalId, true) : null;
        await until(async () => q2 && ['approved', 'edited'].includes((await proposal(q2.proposalId)).status), NOTE_WAIT_MS);
        await until(async () => (await commentsOn(taskA._id)).length > commentsBeforeYes, NOTE_WAIT_MS);
        const q2After = q2 ? await proposal(q2.proposalId) : null;
        const commentsAfterYes = await commentsOn(taskA._id);
        record('3a', '"Change it" after the job ended runs a change job on this PC', Boolean(changed.outcome === 'ok' && changed.queued === true && run2
            && row2Queued && row2Queued.trigger === 'change' && String(row2Queued.forComputerId) === pcId && row2Queued.status === 'queued'
            && oldAfter.status === 'superseded' && approveOld.status === 409
            && !pc2Waiting.runs.some((r) => String(r._id || r.id) === run2) && pc2Take && pc2Take.outcome === 'taken' && pc2Take.code === 'other_computer'
            && row2 && row2.status === 'done' && String(row2.computerId) === pcId
            && prompt2.includes('Write one short sentence about the sea.') && prompt2.includes(words) && /What you asked:/.test(prompt2)
            && q2 && commentsBeforeYes === commentsBefore && yes2 && yes2.outcome === 'ok' && q2After && ['approved', 'edited'].includes(q2After.status) && commentsAfterYes.length > commentsBeforeYes), {
            change: changed, queuedRow: row2Queued && { trigger: row2Queued.trigger, status: row2Queued.status, forThisPc: String(row2Queued.forComputerId) === pcId, changeWords: row2Queued.changeWords },
            oldStatus: oldAfter.status, approveOld: approveOld.status, listedForSecondPc: pc2Waiting.runs.some((r) => String(r._id || r.id) === run2),
            secondPcTake: pc2Take && { outcome: pc2Take.outcome, code: pc2Take.code },
            changeRun: row2 && { status: row2.status, byThisPc: String(row2.computerId) === pcId, result: String(row2.result || '').slice(0, 200) },
            promptHasFirstRequest: prompt2.includes('Write one short sentence about the sea.'), promptHasWords: prompt2.includes(words), promptHasWhatAsked: /What you asked:/.test(prompt2),
            newQuestions: asked2.map((q) => ({ id: q.proposalId, yesKind: q.yesKind, title: String(q.title || '').slice(0, 120) })),
            commentsBefore, commentsBeforeYes, yes: yes2 && yes2.outcome, newVersionStatus: q2After && q2After.status, commentsAfterYes: commentsAfterYes.length,
            newComment: String((commentsAfterYes[commentsAfterYes.length - 1] || {}).message || (commentsAfterYes[commentsAfterYes.length - 1] || {}).comment || '').slice(0, 200),
        });

        // Item 1: the job's talk in the agent chat, owner only; the web cannot post; runs carry no talk.
        const member = await signIn(baseURL, state.users.member.email, state.password);
        const admin = await signIn(baseURL, state.users.admin.email, state.password);
        const memberApi = createApiClient({ baseURL, accessToken: member.accessToken, companyId });
        const adminApi = createApiClient({ baseURL, accessToken: admin.accessToken, companyId });
        const chatPath = `/api/v2/agents/chat/jobs?agentId=${askerId}`;
        const mine = await owner.get(chatPath);
        const jobs = (mine.body && mine.body.data && mine.body.data.jobs) || [];
        const job1Row = jobs.find((j) => j.runId === run1);
        const turns = await owner.get(`/api/v2/agents/runs/${run1}/talk`);
        const memberList = await memberApi.get(chatPath);
        const adminList = await adminApi.get(chatPath);
        const webPost = await owner.post(`/api/v2/agents/runs/${run1}/talk`, { from: 'person', text: 'From the web' });
        const runsList = await owner.get('/api/v2/agents/runs');
        const runOne = await owner.get(`/api/v2/agents/runs/${run1}`);
        const talkKey = (body) => /"talk"\s*:/.test(JSON.stringify(body || {}));
        const turnList = (turns.body && turns.body.data && turns.body.data.turns) || [];
        const emptyFor = (res) => res.status === 200 && Array.isArray(res.body && res.body.data && res.body.data.jobs) && res.body.data.jobs.length === 0;
        record(1, 'the job\'s talk shows in the agent chat for its owner only, read only', Boolean(person && person.outcome === 'ok' && agentTurn && agentTurn.outcome === 'ok'
            && mine.status === 200 && job1Row && job1Row.turns >= 2 && turnList.some((t) => t.from === 'person') && turnList.some((t) => t.from === 'agent')
            && emptyFor(memberList) && emptyFor(adminList) && webPost.status === 403 && webPost.body && webPost.body.code === 'read_only'
            && runsList.status === 200 && !talkKey(runsList.body) && runOne.status === 200 && !talkKey(runOne.body)), {
            postedDuringJob: { person: person && person.outcome, agent: agentTurn && agentTurn.outcome },
            ownerList: { status: mine.status, jobs: jobs.map((j) => ({ runId: j.runId, turns: j.turns, status: j.status })) },
            turns: turnList.map((t) => ({ from: t.from, agentName: t.agentName, text: String(t.text).slice(0, 60) })),
            member: { status: memberList.status, jobs: memberList.body && memberList.body.data && memberList.body.data.jobs },
            admin: { status: adminList.status, jobs: adminList.body && adminList.body.data && adminList.body.data.jobs },
            webPost: { status: webPost.status, code: webPost.body && webPost.body.code }, runsListHasTalk: talkKey(runsList.body), runHasTalk: talkKey(runOne.body),
        });

        // Item 3, second half: a change while the PC's loop is stopped waits for this PC; removing the PC ends it.
        const taskB = await newTask('Write one short sentence about the sky.');
        const run3 = await giveSolo(taskB);
        say(`job 3: run ${run3}`);
        const row3 = await waitEnd(run3);
        const asked3 = await pendingQuestionsOf(run3);
        await loop.halt();
        const changed3 = asked3[0] ? await questions.change(asked3[0].proposalId, 'Make it two words.') : null;
        const run4 = changed3 && changed3.runId;
        await sleep(POLL_MS + 500);
        const waitingHere = await app.waitingRuns(pcId);
        const waitingThere = await app2.waitingRuns(pc2Id);
        const row4Waiting = run4 ? await runRow(run4) : null;

        // Item 4: the web list carries what AgentComputers.vue shows; DELETE removes the PC.
        const listed = await owner.get('/api/v2/agents/computers');
        const computers = (listed.body && listed.body.data && listed.body.data.computers) || [];
        const shown = computers.map((c) => ({ _id: String(c._id), name: c.name, lastSeenAt: c.lastSeenAt || null, appVersion: c.appVersion || null, online: c.online }));
        const pcShown = shown.find((c) => c._id === pcId);
        const removed = await owner.delete(`/api/v2/agents/computers/${pcId}`);
        const row4After = run4 ? await runRow(run4) : null;
        const listedAfter = await owner.get('/api/v2/agents/computers');
        const afterIds = ((listedAfter.body && listedAfter.body.data && listedAfter.body.data.computers) || []).map((c) => String(c._id));
        const skippedIds = (removed.body && removed.body.data && removed.body.data.skippedRunIds) || [];
        record('3b', 'a change waits for this PC while it is off, and ends when the PC is removed', Boolean(row3 && row3.status === 'done' && changed3 && changed3.outcome === 'ok' && changed3.queued === true
            && row4Waiting && row4Waiting.status === 'queued' && waitingHere.runs.some((r) => String(r._id || r.id) === run4) && !waitingThere.runs.some((r) => String(r._id || r.id) === run4)
            && removed.status === 200 && row4After && row4After.status === 'skipped' && row4After.outcome === 'computer_removed' && skippedIds.includes(run4)), {
            change: changed3, waitingForThisPc: waitingHere.runs.some((r) => String(r._id || r.id) === run4), listedForSecondPc: waitingThere.runs.some((r) => String(r._id || r.id) === run4),
            statusWhileOff: row4Waiting && row4Waiting.status, removeStatus: removed.status, skippedRunIds: skippedIds, afterRemove: row4After && { status: row4After.status, outcome: row4After.outcome },
        });
        record(4, 'the computers list carries name, last seen and app version; DELETE removes', Boolean(listed.status === 200 && pcShown && pcShown.name === 'Check PC' && pcShown.lastSeenAt && pcShown.appVersion === '0.1.7'
            && typeof pcShown.online === 'boolean' && shown.some((c) => c._id === pc2Id && c.appVersion === '0.1.6') && removed.status === 200 && !afterIds.includes(pcId) && afterIds.includes(pc2Id)), {
            listStatus: listed.status, computers: shown.map((c) => ({ ...c, _id: c._id === pcId ? 'pc1' : c._id === pc2Id ? 'pc2' : 'other' })), removeStatus: removed.status,
            listedAfter: afterIds.map((id) => (id === pcId ? 'pc1' : id === pc2Id ? 'pc2' : 'other')),
        });
    } catch (e) {
        results.error = e instanceof Stop ? `stopped: ${e.message}` : e.stack;
        say(`ERROR ${results.error}`);
        process.exitCode = 1;
    } finally {
        if (loop) await loop.halt().catch(() => {});
        if (liveNotes) liveNotes.disconnect();
        results.jobs = budget.jobs;
        results.planOut = budget.planOut;
        results.starts = starts.map((s) => ({ n: s.n, end: s.end && s.end.outcome }));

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
            runsInDb: runRows.filter((r) => leaks(JSON.stringify({ result: r.result, error: r.error, reason: r.reason, talk: r.talk, changeWords: r.changeWords }))).length,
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
        results.scenarios[6] = { title: 'secret scan', pass: s.pass };
        say(`scenario 6 (secret scan): ${s.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(s)}`);
        say(`${budget.jobs} real Claude jobs used (budget ${MAX_JOBS})`);

        fs.mkdirSync(RESULTS, { recursive: true });
        const stamp = results.at.replace(/[:.]/g, '-');
        const finalText = JSON.stringify(results, null, 2);
        if (!leaks(finalText)) fs.writeFileSync(path.join(RESULTS, `remaining-five-${stamp}.json`), finalText);
        const finalLog = logLines.join('\n');
        if (!leaks(finalLog)) fs.writeFileSync(path.join(RESULTS, `remaining-five-${stamp}.log`), `${finalLog}\n`);
        process.stdout.write(`Report: ${path.join(RESULTS, `remaining-five-${stamp}.json`)}\n`);

        await mongo.close().catch(() => {});
        const companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await server.stop({ companyIds });
        setTimeout(() => process.exit(), 2000).unref();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
