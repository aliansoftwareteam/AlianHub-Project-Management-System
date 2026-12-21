// Step 2 real-job check: the app's own job loop takes a run of a "Runs on my computer" agent from a throwaway
// local server, Claude Code (haiku) does the one-line task, and the result lands on the task as one comment.
// Also: a kill mid-job resumes, a server restart mid-job, and two PCs racing for one run.
// Needs E2E_MONGODB_URL on a disposable database (never 27017). Sessions and passes live only in memory.
//   node spikes/first-job/run.js [--only=1,2,3,4]
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');
const { io } = require('socket.io-client');
const { startHarness } = require('../../../e2e/support/harness');
const { startServer } = require('../../../e2e/support/server');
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
const { createLiveNotes } = require('../../main/helpers/liveNotes');

const HERE = __dirname;
const SANDBOX = path.join(HERE, '.sandbox');
const JOBS = path.join(SANDBOX, 'jobs');
const STORES = path.join(SANDBOX, 'stores');
const RESULTS = path.join(HERE, 'results');
const MAX_JOBS = 40;
const RUN_TIMEOUT_MS = 6 * 60 * 1000;
const FAST_POLL_MS = 5000;
const SLOW_POLL_MS = 10 * 60 * 1000;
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
const passes = [];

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

const mcpStatus = async (pass, mcpUrl) => {
    const res = await fetch(mcpUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${pass}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'first-job-check', version: '1' } } }),
    }).catch(() => null);
    if (res) await res.text().catch(() => '');
    return res ? res.status : 0;
};

/* Both PCs list the waiting runs, then both try to take: a real race for the conditional update. */
const makeBarrier = (size) => {
    let waiting = [];
    return () => new Promise((resolve) => {
        waiting.push(resolve);
        if (waiting.length >= size) {
            waiting.forEach((r) => r());
            waiting = [];
        }
    });
};

(async () => {
    const results = { at: new Date().toISOString(), claudeVersion: null, scenarios: {}, jobs: 0 };
    const serverEnv = { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(JOBS, { recursive: true });
    const harness = await startHarness({ name: 'agents-first-job', env: serverEnv });
    const mongoUrl = resolveMongoUrl();
    let server = harness.server;
    const serverLogs = [server.logFile];
    const { state } = harness;
    const { baseURL, companyId } = state;
    const workspace = () => baseURL;
    const mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
    await mongo.connect();
    const db = mongo.db(companyId);
    let notes = null;
    const activeLoops = new Set();
    const noteConnects = [];
    const notesSeen = [];
    seenSecrets.add(state.password);

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version} at ${claude.path}`);

        const ownerEmail = state.users.owner.email;
        const sessionA = await signIn(baseURL, ownerEmail, state.password);
        const sessionB = await signIn(baseURL, ownerEmail, state.password);
        const owner = createApiClient({ baseURL, accessToken: sessionA.accessToken, companyId });
        const appA = createApi({ secrets: memorySecrets(sessionA), workspace });
        const appB = createApi({ secrets: memorySecrets(sessionB), workspace });
        const secretsA = memorySecrets(sessionA);

        const pcA = await appA.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Spike PC A', appVersion: '0.1.0' });
        const pcB = await appB.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Spike PC B', appVersion: '0.1.0' });
        if (pcA.outcome !== 'ok' || pcB.outcome !== 'ok') throw new Error(`registering the PCs failed (${pcA.outcome}, ${pcB.outcome})`);
        const pcAId = String(pcA.computer._id);
        const pcBId = String(pcB.computer._id);

        const project = await createProject(owner, { name: `First job ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [sessionA.userId], createdBy: sessionA.userId });
        const made = await owner.post('/api/v2/agents', {
            name: 'Spike writer', description: 'Answers one-line tasks', autonomy: 1, projectIds: [String(project._id)],
            skills: [], allowedActions: ['task.get', 'task.comment'], rateLimitPerDay: 200,
        });
        if (!made.body || !made.body.status) throw new Error(`creating the agent failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
        const agent = made.body.data;
        const agentId = String(agent._id);
        const setOn = await owner.put(`/api/v2/agents/${agentId}`, { runsOn: 'computer' });
        if (!setOn.body || !setOn.body.status) throw new Error(`setting runsOn failed (${setOn.status}): ${JSON.stringify(setOn.body).slice(0, 300)}`);
        // Newer servers start an agent's comments at "ask"; this check is about the comment itself landing once.
        const choices = await owner.put(`/api/v2/agents/${agentId}/choices`, { choices: { comment: 'self' } });
        if (choices.status !== 404 && !(choices.body && choices.body.status)) throw new Error(`letting the agent comment failed (${choices.status})`);
        say(`agent ${agentId} runs on its owner's computer${choices.status === 404 ? '' : ' and comments by itself'}; PCs ${pcAId}, ${pcBId}`);

        notes = createLiveNotes({
            io, workspace, identity: () => appA.identity(), token: () => secretsA.accessToken(), refresh: () => appA.refresh(),
            log: (m) => say(`notes: ${m}`),
            onNote: (kind, payload) => {
                if (kind === 'run.waiting' || kind === 'run.stop') say(`note ${kind} ${payload.runId || ''}`);
                if (kind === 'connected') noteConnects.push(Date.now());
                if (kind === 'run.waiting') notesSeen.push({ at: Date.now(), runId: String(payload.runId || '') });
                activeLoops.forEach((l) => l.loop.notice(kind, payload).catch((e) => say(`${l.name}: notice failed: ${e.message}`)));
            },
        });
        notes.connect();
        for (let i = 0; i < 50 && !notes.connected(); i += 1) await sleep(200);
        say(`live notes connected: ${notes.connected()}`);

        const makeLoop = ({ name, api, computerId, store, pollMs, onEvent = () => {}, barrier = null }) => {
            const rec = { name, takes: [], starts: [], current: null };
            const wrapped = {
                ...api,
                waitingRuns: async (cid) => {
                    const r = await api.waitingRuns(cid);
                    say(`${name}: waiting runs -> ${r.outcome}, ${r.runs.map((run) => `${run._id} ${run.status}`).join('; ') || 'none'}`);
                    if (barrier && r.runs.some((run) => run.status === 'queued')) await barrier();
                    return r;
                },
                takeRun: async (runId, cid) => {
                    const r = await api.takeRun(runId, cid);
                    rec.takes.push({ at: Date.now(), runId, outcome: r.outcome, takenBy: r.takenBy });
                    say(`${name}: take ${runId} -> ${r.outcome}${r.takenBy ? ` (taken by ${r.takenBy})` : ''}`);
                    return r;
                },
            };
            const spawnJob = (opts) => {
                if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
                if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
                budget.jobs += 1;
                seenSecrets.add(opts.pass);
                const issued = { pass: opts.pass, mcpUrl: opts.mcpUrl, whileRunning: null };
                passes.push(issued);
                mcpStatus(opts.pass, opts.mcpUrl).then((status) => { issued.whileRunning = status; });
                const start = { at: Date.now(), resume: opts.resume || null, folder: opts.cwd, sessionId: null, steps: 0, end: null };
                rec.starts.push(start);
                say(`${name}: Claude job #${budget.jobs} starts${opts.resume ? ' with --resume' : ''}`);
                const job = startJob({
                    ...opts,
                    onEvent: (event) => {
                        if (event.type === 'session' && event.sessionId) start.sessionId = event.sessionId;
                        if (event.type === 'step') start.steps += 1;
                        if (event.type === 'end' && (event.outcome === OUTCOME.LIMIT || event.outcome === OUTCOME.PLAN)) {
                            budget.planOut = `${event.outcome}: ${String(event.text || '').slice(0, 200)}`;
                        }
                        opts.onEvent(event);
                        onEvent(event, start, rec);
                    },
                });
                rec.current = job;
                job.done.then((end) => {
                    start.end = { at: Date.now(), outcome: end.outcome, stopped: end.stopped, text: String(end.text || '').slice(0, 300) };
                    say(`${name}: Claude job ended (${end.outcome}${end.stopped ? ', stopped' : ''}) after ${((start.end.at - start.at) / 1000).toFixed(1)}s`);
                });
                return job;
            };
            const loop = createJobLoop({
                api: wrapped, computerId: () => computerId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawnJob,
                store, rootFolder: () => JOBS, model: 'haiku', pollMs, log: (m) => say(`${name}: ${m}`),
            });
            const entry = { name, loop, rec };
            return entry;
        };

        const runRow = (runId) => db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
        const commentsOn = async (taskId) => {
            const rows = await db.collection('comments').find({ taskId: { $in: [new ObjectId(taskId), taskId] } }).toArray();
            return { all: rows.length, byAgent: rows.filter((c) => String(c.agentId || '') === agentId).length, texts: rows.map((c) => String(c.message || '').slice(0, 120)) };
        };
        const newTask = (name) => createTask(owner, { project, name, user: state.users.owner, companyOwnerId: sessionA.userId });
        const give = async (task) => {
            const res = await owner.post('/api/v2/agents/runs', { agentId, taskId: task._id, trigger: 'assignment' });
            if (!res.body || !res.body.status) throw new Error(`starting the run failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            return { runId: String(res.body.data._id), givenAt: Date.now() };
        };
        const waitEnd = async (runId, { until = RUN_TIMEOUT_MS } = {}) => {
            const deadline = Date.now() + until;
            while (Date.now() < deadline) {
                if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
                const row = await runRow(runId).catch(() => null);
                if (row && ['done', 'failed', 'stopped'].includes(row.status)) return row;
                await sleep(1000);
            }
            return runRow(runId);
        };
        const until = async (test, ms) => {
            const deadline = Date.now() + ms;
            while (Date.now() < deadline) {
                if (test()) return true;
                if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
                await sleep(100);
            }
            return false;
        };
        const verdict = async (n, title, task, runId, extra) => {
            const row = await runRow(runId);
            const comments = await commentsOn(task._id);
            const ok = Boolean(row && row.status === 'done' && comments.byAgent === 1 && row.commentId) && extra.ok !== false;
            const out = { title, pass: ok, runStatus: row && row.status, result: row && String(row.result || '').slice(0, 200), comments, ...extra };
            results.scenarios[n] = out;
            say(`scenario ${n} (${title}): ${ok ? 'PASS' : 'FAIL'}; run ${out.runStatus}, agent comments ${comments.byAgent}, jobs so far ${budget.jobs}`);
            return out;
        };
        const timing = (given, rec) => {
            const take = rec.takes.find((t) => t.outcome === 'ok');
            const first = rec.starts[0];
            const last = rec.starts[rec.starts.length - 1];
            return {
                givenToTakenMs: take ? take.at - given.givenAt : null,
                givenToJobStartMs: first ? first.at - given.givenAt : null,
                jobMs: rec.starts.map((s) => (s.end ? s.end.at - s.at : null)),
                lastJobEnd: last && last.end,
            };
        };

        if (wanted(1)) {
            const task = await newTask('Write one short sentence about the sea.');
            const a = makeLoop({ name: 'S1 PC A', api: appA, computerId: pcAId, store: createJobStore({ file: path.join(STORES, 's1.json') }), pollMs: SLOW_POLL_MS });
            await a.loop.start();
            activeLoops.add(a);
            const given = await give(task);
            say(`S1: run ${given.runId} given`);
            const picked = await until(() => a.rec.takes.length > 0, 20000);
            if (!picked) {
                say('S1: no live note within 20s; checking by hand');
                await a.loop.check();
            }
            await waitEnd(given.runId);
            await sleep(1500);
            activeLoops.delete(a);
            await a.loop.halt();
            const passed = passes[passes.length - 1];
            await verdict(1, 'a computer agent\'s task done once', task, given.runId, { pickedByLiveNote: picked, jobs: a.rec.starts.length, ...timing(given, a.rec), passIndex: passed ? passes.length - 1 : null });
        }

        if (wanted(2)) {
            const task = await newTask('List three colours of the rainbow, one per line.');
            const storeFile = path.join(STORES, 's2.json');
            let killAt = null;
            const first = makeLoop({
                name: 'S2 PC A (first)', api: appA, computerId: pcAId, store: createJobStore({ file: storeFile }), pollMs: FAST_POLL_MS,
                onEvent: (event, start) => { if (!killAt && event.type === 'step' && start.sessionId) killAt = Date.now(); },
            });
            await first.loop.start();
            activeLoops.add(first);
            const given = await give(task);
            say(`S2: run ${given.runId} given`);
            const reached = await until(() => killAt || (first.rec.starts[0] && first.rec.starts[0].end), RUN_TIMEOUT_MS);
            const finishedFirst = Boolean(first.rec.starts[0] && first.rec.starts[0].end && !killAt);
            activeLoops.delete(first);
            await first.loop.halt();
            const kept = createJobStore({ file: storeFile }).get();
            const midRow = await runRow(given.runId);
            say(`S2: killed mid-job=${Boolean(killAt) && !finishedFirst}; store ${kept ? `runId ${kept.runId}, session ${kept.sessionId ? 'kept' : 'missing'}` : 'empty'}; run ${midRow.status}`);
            const second = makeLoop({ name: 'S2 PC A (after restart)', api: appA, computerId: pcAId, store: createJobStore({ file: storeFile }), pollMs: FAST_POLL_MS });
            activeLoops.add(second);
            await second.loop.start();
            await waitEnd(given.runId);
            await sleep(1500);
            activeLoops.delete(second);
            await second.loop.halt();
            const resumed = second.rec.starts[0] && second.rec.starts[0].resume;
            await verdict(2, 'killed mid-job, resumed', task, given.runId, {
                ok: Boolean(reached && killAt && resumed && kept && kept.sessionId === resumed),
                killedMidJob: Boolean(killAt), sessionKept: Boolean(kept && kept.sessionId), resumedWith: resumed ? 'same session' : null,
                jobs: first.rec.starts.length + second.rec.starts.length,
                firstJob: timing(given, first.rec), secondJobMs: second.rec.starts.map((s) => (s.end ? s.end.at - s.at : null)),
            });
        }

        if (wanted(3)) {
            const task = await newTask('Name two planets of the solar system in one line.');
            let downAt = null;
            const a = makeLoop({
                name: 'S3 PC A', api: appA, computerId: pcAId, store: createJobStore({ file: path.join(STORES, 's3.json') }), pollMs: FAST_POLL_MS,
                onEvent: (event, start) => { if (!downAt && event.type === 'step' && start.sessionId) downAt = Date.now(); },
            });
            await a.loop.start();
            activeLoops.add(a);
            const given = await give(task);
            say(`S3: run ${given.runId} given`);
            await until(() => downAt || (a.rec.starts[0] && a.rec.starts[0].end), RUN_TIMEOUT_MS);
            const stoppedMidJob = Boolean(downAt) && !(a.rec.starts[0] && a.rec.starts[0].end);
            const { port } = server;
            say(`S3: stopping the server (job still running: ${stoppedMidJob})`);
            await server.stop();
            const stoppedAt = Date.now();
            await sleep(3000);
            const endedWhileDown = Boolean(a.rec.starts[0] && a.rec.starts[0].end);
            server = await startServer({ mongoUrl, logFile: path.join(path.dirname(serverLogs[0]), 'agents-first-job-restarted-server.log'), env: serverEnv, port });
            serverLogs.push(server.logFile);
            const downMs = Date.now() - stoppedAt;
            say(`S3: server back on ${server.baseURL} after ${(downMs / 1000).toFixed(1)}s`);
            await waitEnd(given.runId);
            await sleep(1500);
            activeLoops.delete(a);
            await a.loop.halt();
            const backAt = stoppedAt + downMs;
            await until(() => noteConnects.some((at) => at > stoppedAt), 90000);
            const reconnect = noteConnects.find((at) => at > stoppedAt);
            say(`S3: live notes ${reconnect ? `back ${((reconnect - backAt) / 1000).toFixed(1)}s after the server` : 'did not come back'}`);
            await verdict(3, 'server restarted mid-job', task, given.runId, {
                liveNotesBackMsAfterServer: reconnect ? reconnect - backAt : null,
                ok: stoppedMidJob && server.port === port, stoppedMidJob, serverDownMs: downMs, jobEndedWhileServerDown: endedWhileDown || Boolean(a.rec.starts[0] && a.rec.starts[0].end && a.rec.starts[0].end.at < stoppedAt + downMs),
                jobs: a.rec.starts.length, ...timing(given, a.rec),
            });
        }

        if (wanted(4)) {
            const task = await newTask('Write the word hello in French.');
            const barrier = makeBarrier(2);
            const b1 = makeLoop({ name: 'S4 PC A', api: appA, computerId: pcAId, store: createJobStore({ file: path.join(STORES, 's4a.json') }), pollMs: SLOW_POLL_MS, barrier });
            const b2 = makeLoop({ name: 'S4 PC B', api: appB, computerId: pcBId, store: createJobStore({ file: path.join(STORES, 's4b.json') }), pollMs: SLOW_POLL_MS, barrier });
            await Promise.all([b1.loop.start(), b2.loop.start()]);
            activeLoops.add(b1);
            activeLoops.add(b2);
            const given = await give(task);
            say(`S4: run ${given.runId} given`);
            await sleep(300);
            await Promise.race([Promise.all([b1.loop.check(), b2.loop.check()]), sleep(1000)]);
            await until(() => b1.rec.takes.length && b2.rec.takes.length, 30000);
            await waitEnd(given.runId);
            await sleep(1500);
            activeLoops.delete(b1);
            activeLoops.delete(b2);
            await Promise.all([b1.loop.halt(), b2.loop.halt()]);
            const outcomes = [...b1.rec.takes, ...b2.rec.takes].filter((t) => t.runId === given.runId).map((t) => t.outcome);
            const winners = outcomes.filter((o) => o === 'ok').length;
            const losers409 = outcomes.filter((o) => o === 'taken').length;
            const winner = b1.rec.starts.length ? b1 : b2;
            await verdict(4, 'two PCs race for one run', task, given.runId, {
                ok: winners === 1 && losers409 >= 1 && b1.rec.starts.length + b2.rec.starts.length === 1,
                takes: { [b1.name]: b1.rec.takes.map((t) => t.outcome), [b2.name]: b2.rec.takes.map((t) => t.outcome) },
                runWaitingNoteArrived: notesSeen.some((n) => n.runId === given.runId),
                winner: winner.name, jobs: b1.rec.starts.length + b2.rec.starts.length, ...timing(given, winner.rec),
            });
        }

        say('checking that every pass is refused by /mcp now its run has ended');
        results.passesRefused = [];
        for (const { pass, mcpUrl, whileRunning } of passes) {
            const status = await mcpStatus(pass, mcpUrl);
            results.passesRefused.push({ whileRunning, afterEnd: status, refused: status === 401 || status === 403 });
        }
        results.passCheckPass = results.passesRefused.length > 0 && results.passesRefused.every((p) => p.refused && p.whileRunning === 200);
        say(`passes refused after their runs: ${results.passesRefused.filter((p) => p.refused).length}/${results.passesRefused.length} ${results.passCheckPass ? 'PASS' : 'FAIL'}`);
    } catch (e) {
        results.error = e instanceof Stop ? `stopped: ${e.message}` : e.stack;
        say(`ERROR ${results.error}`);
        process.exitCode = 1;
    } finally {
        if (notes) notes.disconnect();
        results.jobs = budget.jobs;
        results.planOut = budget.planOut;

        const wantedSecrets = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
        const leaks = (text) => wantedSecrets.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
        const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)])) : []);
        const scan = (files) => files.filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } });
        const transcriptDirs = fs.existsSync(JOBS) ? fs.readdirSync(JOBS).map((d) => path.join(os.homedir(), '.claude', 'projects', fs.realpathSync.native(path.join(JOBS, d)).replace(/[^A-Za-z0-9]/g, '-'))) : [];
        const runLog = logLines.join('\n');
        results.secretScan = {
            jobFoldersAndStores: scan(walk(SANDBOX)).map((f) => path.relative(HERE, f)),
            resultsFolder: scan(walk(RESULTS)).map((f) => path.relative(HERE, f)),
            claudeTranscripts: scan(transcriptDirs.flatMap(walk)),
            transcriptFilesScanned: transcriptDirs.flatMap(walk).length,
            serverLogs: scan(serverLogs).map((f) => path.basename(f)),
            thisRunLog: leaks(runLog),
        };
        const resultText = JSON.stringify(results, null, 2);
        results.secretScan.thisReport = leaks(resultText);
        const clean = !results.secretScan.jobFoldersAndStores.length && !results.secretScan.resultsFolder.length && !results.secretScan.claudeTranscripts.length && !results.secretScan.thisRunLog && !results.secretScan.thisReport;
        results.secretScan.pass = clean;
        say(`secret scan: ${clean ? 'PASS' : 'FAIL'} ${JSON.stringify(results.secretScan)}`);
        say(`${budget.jobs} real Claude jobs used (budget ${MAX_JOBS})`);

        fs.mkdirSync(RESULTS, { recursive: true });
        const stamp = results.at.replace(/[:.]/g, '-');
        const finalText = JSON.stringify(results, null, 2);
        if (!leaks(finalText)) fs.writeFileSync(path.join(RESULTS, `first-job-${stamp}.json`), finalText);
        const finalLog = logLines.join('\n');
        if (!leaks(finalLog)) fs.writeFileSync(path.join(RESULTS, `first-job-${stamp}.log`), `${finalLog}\n`);
        process.stdout.write(`Report: ${path.join(RESULTS, `first-job-${stamp}.json`)}\n`);

        await mongo.close().catch(() => {});
        const companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await server.stop({ companyIds });
        setTimeout(() => process.exit(), 2000).unref();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
