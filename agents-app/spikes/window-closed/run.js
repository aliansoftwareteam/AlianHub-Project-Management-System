// 8.5 real-job check: the real app runs in Electron on a throwaway data folder against a throwaway local server,
// its main window is closed while Claude Code (haiku) works on a job, and the result must still reach AlianHub.
// Needs E2E_MONGODB_URL on a disposable database (never 27017/27018).
//   node spikes/window-closed/run.js
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { MongoClient, ObjectId } = require('mongodb');
const { startHarness } = require('../../../e2e/support/harness');
const { resolveMongoUrl } = require('../../../e2e/support/env');
const { listCompanyIds } = require('../../../e2e/support/database');
const { createApiClient } = require('../../../e2e/support/api');
const { createProject, createTask } = require('../../../e2e/support/fixtures');

const HERE = __dirname;
const SANDBOX = path.join(HERE, '.sandbox');
const CHOSEN = path.join(SANDBOX, 'chosen folder');
const RESULTS = path.join(HERE, 'results');
const READY_TIMEOUT_MS = 90 * 1000;
const RUN_TIMEOUT_MS = 5 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const logLines = [];
const say = (line) => {
    const text = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${line}`;
    logLines.push(text);
    process.stdout.write(`${text}\n`);
};
const walkFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walkFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])) : []);

(async () => {
    const results = { at: new Date().toISOString(), checks: {}, events: [] };
    const seenSecrets = new Set();
    const mongoUrl = resolveMongoUrl();
    if (/:(27017|27018)\b/.test(mongoUrl)) throw new Error('refusing to wipe a database on 27017 or 27018');
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-agents-window-closed-'));
    let harness = null;
    let mongo = null;
    let child = null;
    const events = [];
    const waitFor = async (test, ms) => {
        const deadline = Date.now() + ms;
        while (Date.now() < deadline) {
            const hit = await test();
            if (hit) return hit;
            await sleep(300);
        }
        return null;
    };
    const event = (kind) => events.find((e) => e.kind === kind);

    try {
        harness = await startHarness({ name: 'agents-window-closed', env: { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') } });
        const { baseURL, companyId } = harness.state;
        seenSecrets.add(harness.state.password);
        mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
        await mongo.connect();
        const db = mongo.db(companyId);

        const login = await createApiClient({ baseURL }).post('/api/v2/auth/login', { email: harness.state.users.owner.email, password: harness.state.password });
        if (!login.body || !login.body.accessToken) throw new Error(`sign-in failed (${login.status})`);
        const userId = String(login.body.uid);
        seenSecrets.add(login.body.accessToken);
        seenSecrets.add(login.body.refreshToken);
        const owner = createApiClient({ baseURL, accessToken: login.body.accessToken, companyId });
        const project = await createProject(owner, { name: `Window ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [userId], createdBy: userId, isPrivate: true });
        const made = await owner.post('/api/v2/agents', { name: 'Writer', description: 'Answers one-line questions', autonomy: 1, projectIds: [String(project._id)], skills: [], allowedActions: ['task.get', 'task.comment'], rateLimitPerDay: 300 });
        if (!made.body || !made.body.status) throw new Error(`creating the agent failed (${made.status})`);
        const agentId = String(made.body.data._id);
        await owner.put(`/api/v2/agents/${agentId}`, { runsOn: 'computer' });
        await owner.put(`/api/v2/agents/${agentId}/choices`, { choices: { comment: 'self' } });

        const task = await createTask(owner, { project, name: 'Read this task with the AlianHub tools, then answer in one line: what colour is the sky?', user: harness.state.users.owner, companyOwnerId: userId });
        const appLogin = await createApiClient({ baseURL }).post('/api/v2/auth/login', { email: harness.state.users.owner.email, password: harness.state.password });
        if (!appLogin.body || !appLogin.body.refreshToken) throw new Error(`the app's sign-in failed (${appLogin.status})`);
        seenSecrets.add(appLogin.body.accessToken);
        seenSecrets.add(appLogin.body.refreshToken);

        const electron = require(path.join(HERE, '..', '..', 'node_modules', 'electron'));
        child = spawn(electron, [path.join(HERE, 'electron-main.js')], {
            stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, AH_SPIKE_USER_DATA: userData, AH_SPIKE_BASE: baseURL, AH_SPIKE_FOLDER: CHOSEN, AH_SPIKE_REFRESH: appLogin.body.refreshToken, AH_SPIKE_USER: userId },
        });
        say(`app started (pid ${child.pid})`);
        let out = '';
        child.stdout.on('data', (chunk) => {
            out += chunk;
            let at;
            while ((at = out.indexOf('\n')) >= 0) {
                const line = out.slice(0, at).trim();
                out = out.slice(at + 1);
                if (!line.startsWith('SPIKE ')) continue;
                try {
                    const e = JSON.parse(line.slice(6));
                    events.push(e);
                    say(`app: ${JSON.stringify(e)}`);
                } catch {}
            }
        });
        child.stderr.on('data', () => {});
        const exited = new Promise((resolve) => child.on('close', resolve));

        const registered = await waitFor(() => event('registered'), READY_TIMEOUT_MS);
        if (!registered) throw new Error('the app did not register this PC in time, so no job was given');
        if (process.env.AH_SPIKE_DRY === '1') {
            const shown = await waitFor(() => event('shown'), 20000);
            fs.writeFileSync(path.join(userData, 'spike-close'), '');
            const closedDry = await waitFor(() => event('windowClosed'), 10000);
            await sleep(5000);
            const aliveAfter = child.exitCode === null;
            fs.writeFileSync(path.join(userData, 'spike-quit'), '');
            const quitCode = await Promise.race([exited, sleep(20000).then(() => 'timeout')]);
            results.dry = {
                shown: Boolean(shown), closedWhileShown: Boolean(closedDry && closedDry.before.visible), hiddenNotDestroyed: Boolean(closedDry && !closedDry.destroyed && !closedDry.visibleAfter),
                appAlive5sAfterClose: aliveAfter, quitEnds: quitCode !== 'timeout',
            };
            results.pass = Object.values(results.dry).every(Boolean);
            say(`dry run, no job: ${JSON.stringify(results.dry)} ${results.pass ? 'PASS' : 'FAIL'}`);
            throw new Error('dry run: no job was given');
        }

        const given = await owner.post('/api/v2/agents/runs', { agentId, taskId: task._id, trigger: 'assignment' });
        if (!given.body || !given.body.status) throw new Error(`starting the run failed (${given.status})`);
        const runId = String(given.body.data._id);
        say(`run ${runId} given`);

        const closed = await waitFor(() => event('windowClosed') || event('noWindow'), RUN_TIMEOUT_MS);
        const row = await waitFor(async () => {
            const r = await db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
            return r && ['done', 'failed', 'stopped'].includes(r.status) ? r : null;
        }, RUN_TIMEOUT_MS);
        await sleep(1500);
        const finalRow = row ? await db.collection('agent_runs').findOne({ _id: new ObjectId(runId) }) : null;
        const comment = finalRow && finalRow.commentId ? await db.collection('comments').findOne({ _id: new ObjectId(String(finalRow.commentId)) }).catch(() => null) : null;

        fs.writeFileSync(path.join(userData, 'spike-quit'), '');
        const code = await Promise.race([exited, sleep(20000).then(() => 'timeout')]);
        if (code === 'timeout') await new Promise((resolve) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, resolve));
        say(`app ended (${code})`);

        const started = event('jobStarted');
        const ended = event('jobEnded');
        const finishedAt = finalRow && finalRow.finishedAt ? new Date(finalRow.finishedAt).getTime() : 0;
        results.checks = {
            appRegistered: Boolean(registered),
            windowShownFirst: Boolean(registered.windowVisible || (closed && closed.before && closed.before.visible)),
            jobStarted: Boolean(started),
            modelHaiku: Boolean(started && started.model === 'haiku'),
            closedMidJob: Boolean(closed && closed.kind === 'windowClosed' && closed.before.jobRunning && closed.jobRunningAfter),
            windowHiddenNotDestroyed: Boolean(closed && closed.destroyed === false && closed.visibleAfter === false),
            jobEndedAfterClose: Boolean(ended && closed && ended.at > closed.at),
            runDone: Boolean(finalRow && finalRow.status === 'done'),
            resultArrivedAfterClose: Boolean(finishedAt && closed && finishedAt > closed.at - 500),
            resultPostedAsComment: Boolean(finalRow && finalRow.commentId),
            appExited: code !== 'timeout',
        };
        results.detail = {
            result: String((finalRow && finalRow.result) || '').slice(0, 200), commentFound: Boolean(comment), closed,
            jobSeconds: started && ended ? (ended.at - started.at) / 1000 : null, closedAfterStartSeconds: started && closed ? (closed.at - started.at) / 1000 : null,
            resultAfterCloseSeconds: finishedAt && closed ? (finishedAt - closed.at) / 1000 : null, jobArgs: started && started.args,
        };
        results.pass = Object.values(results.checks).every(Boolean);
        say(`checks: ${JSON.stringify(results.checks)}`);
        say(`8.5 window closed, result still arrives: ${results.pass ? 'PASS' : 'FAIL'}`);
    } catch (e) {
        results.error = e.stack;
        say(`ERROR ${e.stack}`);
        if (!results.pass) process.exitCode = 1;
    }

    if (child && child.exitCode === null) await new Promise((resolve) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, resolve));
    results.events = events;
    const wanted = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
    const leaks = (text) => wanted.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
    results.secretScan = {
        appDataFiles: walkFiles(userData).filter((f) => !f.endsWith('session.bin')).filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } }).map((f) => path.relative(userData, f)),
        jobFolder: walkFiles(SANDBOX).filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } }).map((f) => path.relative(HERE, f)),
        report: leaks(JSON.stringify(results)),
    };
    if (results.secretScan.appDataFiles.length || results.secretScan.jobFolder.length || results.secretScan.report) { results.pass = false; process.exitCode = 1; }
    fs.rmSync(userData, { recursive: true, force: true });

    fs.mkdirSync(RESULTS, { recursive: true });
    const stamp = results.at.replace(/[:.]/g, '-');
    const text = JSON.stringify(results, null, 2);
    if (!leaks(text)) fs.writeFileSync(path.join(RESULTS, `window-closed-${stamp}.json`), text);
    const log = logLines.join('\n');
    if (!leaks(log)) fs.writeFileSync(path.join(RESULTS, `window-closed-${stamp}.log`), `${log}\n`);
    process.stdout.write(`Report: ${path.join(RESULTS, `window-closed-${stamp}.json`)}\n`);

    if (mongo) await mongo.close().catch(() => {});
    if (harness) await harness.server.stop({ companyIds: await listCompanyIds(mongoUrl).catch(() => []) }).catch(() => {});
    setTimeout(() => process.exit(), 2000).unref();
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
