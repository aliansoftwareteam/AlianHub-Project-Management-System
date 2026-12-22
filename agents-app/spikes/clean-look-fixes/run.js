// Real-job check of the two fixes that came with the clean look: a "Change it" job's comment is only its text, and in
// a job for one agent with no team the tray's words reach that agent. The app's own job loop, questions and talk run
// Claude Code (claude-opus-5-5) jobs from a throwaway local server; nothing secret is left on disk.
// Needs E2E_MONGODB_URL on a disposable database (never 27017/27018). Sessions and passes live only in memory.
//   node spikes/clean-look-fixes/run.js            (3 jobs)
//   CHECK=solo node spikes/clean-look-fixes/run.js (the one-agent job alone)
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
const { OUTCOME } = require('../../main/claude/parser');
const { createJobLoop } = require('../../main/jobs/jobLoop');
const { createJobStore } = require('../../main/jobs/jobStore');
const { createQuestions } = require('../../main/jobs/questions');
const { createTalk, askTeamId } = require('../../main/jobs/talk');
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
const MODEL = 'claude-opus-5-5';
const MAX_JOBS = 3;
const SOLO_ONLY = process.env.CHECK === 'solo';
const RUN_TIMEOUT_MS = 6 * 60 * 1000;
const NOTE_WAIT_MS = 20000;
const POLL_MS = 3000;
const ENDED = ['done', 'failed', 'stopped', 'skipped'];
const FILLER = /(the task|your change|here is|here's|as requested|posting|i will|i'll|voici|la tâche)/i;
const TALK_WORDS = 'Please end the sentence with the word "blue".';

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

const linesOf = (text) => String(text || '').trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const commentOnly = (text) => linesOf(text).length === 1 && !FILLER.test(text);
const messageOf = (comment) => String((comment && (comment.message || comment.comment)) || '');

(async () => {
    const results = { at: new Date().toISOString(), model: MODEL, claudeVersion: null, scenarios: {}, jobs: 0 };
    const serverEnv = { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const mongoUrl = resolveMongoUrl();
    if (/:(27017|27018)\b/.test(mongoUrl)) throw new Error('refusing to wipe a database on 27017 or 27018');
    const harness = await startHarness({ name: 'agents-clean-look-fixes', env: serverEnv });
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
        say(`scenario ${n} (${title}): ${pass ? 'PASS' : 'FAIL'} ${JSON.stringify(extra).slice(0, 3000)}; jobs so far ${budget.jobs}`);
    };

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version}, model ${MODEL}`);

        const pcSession = await signIn(baseURL, state.users.owner.email, state.password);
        const webSession = await signIn(baseURL, state.users.owner.email, state.password);
        const secrets = memorySecrets(pcSession);
        const app = createApi({ secrets, workspace: () => baseURL });
        const owner = createApiClient({ baseURL, accessToken: webSession.accessToken, companyId });
        const pc = await app.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Check PC', appVersion: '0.1.8' });
        if (pc.outcome !== 'ok') throw new Error(`registering the PC failed (${pc.outcome})`);
        const pcId = String(pc.computer._id);
        const mcpUrlFallback = () => `${baseURL}/mcp?companyId=${companyId}`;

        const project = await createProject(owner, { name: `Fixes ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [pcSession.userId], createdBy: pcSession.userId, isPrivate: true });
        const made = await owner.post('/api/v2/agents', { name: 'Writer', description: 'Answers one-line tasks', autonomy: 1, projectIds: [String(project._id)], skills: [], allowedActions: ['task.get', 'task.comment'], rateLimitPerDay: 300 });
        if (!made.body || !made.body.status) throw new Error(`creating the agent failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
        const writerId = String(made.body.data._id);
        if (!(await owner.put(`/api/v2/agents/${writerId}`, { runsOn: 'computer' })).body.status) throw new Error('setting runsOn failed');
        const chose = await owner.put(`/api/v2/agents/${writerId}/choices`, { choices: { comment: 'ask' } });
        const row = chose.body && chose.body.data && chose.body.data.kinds.find((k) => k.kind === 'comment');
        if (!row || row.choice !== 'ask') throw new Error(`setting comment=ask failed (${chose.status})`);

        const spawn = (opts) => {
            if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
            if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
            budget.jobs += 1;
            seenSecrets.add(opts.pass);
            Object.values(opts.helperPasses || {}).forEach((p) => seenSecrets.add(p));
            const start = { n: budget.jobs, at: Date.now(), prompt: String(opts.prompt || ''), model: opts.model, end: null, cwd: opts.cwd };
            starts.push(start);
            say(`Claude job #${budget.jobs} starts on ${opts.model}`);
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
            records, model: MODEL, pollMs: POLL_MS, mcpUrlFallback,
            onStep: (step, runId) => stepHooks.forEach((hook) => hook(step, runId)),
            log: (m) => { appLog.info(m); say(`loop: ${m}`); },
        });
        const questions = createQuestions({ api: app, computerId: () => pcId, log: (m) => say(`questions: ${m}`) });
        const giveTeamJob = async (teamId, text) => {
            results.givenToTeam = (results.givenToTeam || []).concat([{ teamId, text }]);
            return { outcome: 'ok' };
        };
        const talk = createTalk({ jobs: loop, api: app, computerId: () => pcId, giveTeamJob, log: (m) => say(`talk: ${m}`) });
        stepHooks.push((step, runId) => talk.step(step, runId));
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
        const yesAndComment = async (q, taskId) => {
            const before = (await commentsOn(taskId)).length;
            const yes = await questions.answer(q.proposalId, true);
            await until(async () => ['approved', 'edited'].includes((await proposal(q.proposalId)).status), NOTE_WAIT_MS);
            await until(async () => (await commentsOn(taskId)).length > before, NOTE_WAIT_MS);
            const after = await commentsOn(taskId);
            return { yes: yes && yes.outcome, comment: after.length > before ? messageOf(after[after.length - 1]) : null };
        };
        const newTask = (name) => createTask(owner, { project, name, user: state.users.owner, companyOwnerId: pcSession.userId });
        const giveSolo = async (task) => {
            const res = await owner.post('/api/v2/agents/runs', { agentId: writerId, taskId: task._id, trigger: 'assignment' });
            if (!res.body || !res.body.status) throw new Error(`starting the run failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            return String(res.body.data._id);
        };

        await until(() => liveNotes.connected(), 15000);
        say(`live notes connected: ${liveNotes.connected()}`);
        loop.start();

        // Fix 1: the comment a "Change it" job posts is the text alone.
        if (!SOLO_ONLY) {
            const taskA = await newTask('Write one short sentence about the sea.');
            const run1 = await giveSolo(taskA);
            say(`job 1: run ${run1}`);
            const row1 = await waitEnd(run1);
            const q1 = (await pendingQuestionsOf(run1))[0];
            if (!q1) throw new Error(`job 1 (${row1 && row1.status}) asked nothing, so Change it cannot be checked`);
            const words = 'Make it one line in French.';
            const changed = await questions.change(q1.proposalId, words);
            const run2 = changed.runId;
            say(`job 2 (change): run ${run2}`);
            const row2 = run2 ? await waitEnd(run2) : null;
            const prompt2 = (starts[1] && starts[1].prompt) || '';
            const q2 = run2 ? (await pendingQuestionsOf(run2))[0] : null;
            const posted2 = q2 ? await yesAndComment(q2, taskA._id) : null;
            record(1, 'a "Change it" job posts only the comment\'s text', Boolean(changed.outcome === 'ok' && row2 && row2.status === 'done'
                && /posted on the task for you, word for word/.test(prompt2) && q2 && posted2 && posted2.yes === 'ok' && commentOnly(posted2.comment)), {
                firstAnswer: String((row1 && row1.result) || ''), change: { outcome: changed.outcome, queued: changed.queued },
                changeRunStatus: row2 && row2.status, promptHasRule: /posted on the task for you, word for word/.test(prompt2),
                heldText: q2 ? String(q2.text || '') : null, yes: posted2 && posted2.yes, postedComment: posted2 && posted2.comment,
                lines: posted2 ? linesOf(posted2.comment).length : null, filler: posted2 ? (String(posted2.comment).match(FILLER) || [null])[0] : null,
            });
        }

        // Fix 2: a job for one agent; words typed in the tray with a team picked go to that agent, not to the team.
        const taskB = await newTask('Write one short sentence about the sky.');
        const run3 = await giveSolo(taskB);
        say(`job 3 (one agent, no team): run ${run3}`);
        const pickedTeam = crypto.randomBytes(12).toString('hex');
        let sent = null;
        stepHooks.push((step, runId) => {
            if (runId !== run3 || sent) return;
            const status = loop.status();
            sent = { teamId: askTeamId(pickedTeam, status), soloTeam: status.team && status.team.teamId, promise: talk.send({ to: 'lead', text: TALK_WORDS, teamId: askTeamId(pickedTeam, status), name: '' }) };
            say(`talk: sent at step ${step.kind}`);
        });
        const row3 = await waitEnd(run3);
        const outcome = sent ? await sent.promise : null;
        const q3 = (await pendingQuestionsOf(run3))[0];
        const posted3 = q3 ? await yesAndComment(q3, taskB._id) : null;
        const turnsRes = await owner.get(`/api/v2/agents/runs/${run3}/talk`);
        const turns = (turnsRes.body && turnsRes.body.data && turnsRes.body.data.turns) || [];
        const fromPerson = turns.find((turn) => turn.from === 'person' && turn.text === TALK_WORDS);
        const endsBlue = Boolean(posted3 && /blue[\s.!"'”*_]*$/i.test(String(posted3.comment || '').trim()));
        record(2, 'in a one-agent job the tray\'s words reach the agent, and its comment is the text alone', Boolean(sent && sent.teamId === null && sent.soloTeam === null && outcome && outcome.outcome === 'sent'
            && !results.givenToTeam && row3 && row3.status === 'done' && fromPerson && String(fromPerson.agentId || '') === writerId && endsBlue && commentOnly(posted3.comment)), {
            routedTeamId: sent && sent.teamId, outcome: outcome && outcome.outcome, givenToTeam: results.givenToTeam || [],
            runStatus: row3 && row3.status, answer: String((row3 && row3.result) || ''), postedComment: posted3 && posted3.comment,
            lines: posted3 ? linesOf(posted3.comment).length : null, filler: posted3 ? (String(posted3.comment).match(FILLER) || [null])[0] : null,
            talkTurns: turns.map((turn) => ({ from: turn.from, toWriter: String(turn.agentId || '') === writerId, text: String(turn.text).slice(0, 120) })),
            panel: talk.snapshot().entries.map((entry) => ({ from: entry.from, to: entry.to && entry.to.name, text: String(entry.text || entry.key || '').slice(0, 120) })),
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
        results.starts = starts.map((s) => ({ n: s.n, model: s.model, end: s.end && s.end.outcome, seconds: s.end ? Math.round((s.end.at - s.at) / 1000) : null }));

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
        results.scenarios[3] = { title: 'secret scan', pass: s.pass };
        say(`scenario 3 (secret scan): ${s.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(s)}`);
        say(`${budget.jobs} real Claude jobs used (budget ${MAX_JOBS})`);

        fs.mkdirSync(RESULTS, { recursive: true });
        const stamp = results.at.replace(/[:.]/g, '-');
        const finalText = JSON.stringify(results, null, 2);
        if (!leaks(finalText)) fs.writeFileSync(path.join(RESULTS, `clean-look-fixes-${stamp}.json`), finalText);
        const finalLog = logLines.join('\n');
        if (!leaks(finalLog)) fs.writeFileSync(path.join(RESULTS, `clean-look-fixes-${stamp}.log`), `${finalLog}\n`);
        process.stdout.write(`Report: ${path.join(RESULTS, `clean-look-fixes-${stamp}.json`)}\n`);

        await mongo.close().catch(() => {});
        const companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await server.stop({ companyIds });
        setTimeout(() => process.exit(), 2000).unref();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
