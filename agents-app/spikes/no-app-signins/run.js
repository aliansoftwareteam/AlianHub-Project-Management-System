// 18.3 real-job check: an agent with Google and Slack ticked runs one Claude Code (haiku) job through the app's own
// job loop against a throwaway local server whose workspace holds Google and Slack apps and connections made of
// canary values. Afterwards the app's data, the job folder, the recordings, Claude Code's transcript of the job,
// the MCP config and settings it was given and its environment are searched for those canaries, for Google and Slack
// token shapes and for any Google or Slack server.
// Needs E2E_MONGODB_URL on a disposable database (never 27017/27018). Sessions and passes live only in memory.
//   node spikes/no-app-signins/run.js
const crypto = require('crypto');
const fs = require('fs');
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
const { createJobLoop } = require('../../main/jobs/jobLoop');
const { createJobStore } = require('../../main/jobs/jobStore');
const { createApi } = require('../../main/helpers/api');
const { createRecords } = require('../../main/helpers/records');
const { createRecordings } = require('../../main/helpers/recordings');
const { createLog } = require('../../main/helpers/log');

const HERE = __dirname;
const SANDBOX = path.join(HERE, '.sandbox');
const CHOSEN = path.join(SANDBOX, 'chosen folder');
const STORES = path.join(SANDBOX, 'stores');
const RECORDINGS = path.join(SANDBOX, 'recordings');
const RECORDS = { logsDir: path.join(SANDBOX, 'records', 'logs'), jobsDir: path.join(SANDBOX, 'records', 'jobs') };
const RESULTS = path.join(HERE, 'results');
const MAX_JOBS = 1;
const RUN_TIMEOUT_MS = 5 * 60 * 1000;
const APPS = ['google', 'slack'];
const TOKEN_SHAPES = /ya29\.[\w-]{10,}|1\/\/0[\w-]{10,}|xox[abpers]-[\w-]{10,}|GOCSPX-[\w-]{10,}/;
const APP_HOSTS = /accounts\.google\.com|oauth2\.googleapis\.com|www\.googleapis\.com\/oauth|slack\.com\/(api|oauth)/i;
const APP_SERVER = /google|gmail|slack/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const logLines = [];
const say = (line) => {
    const text = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${line}`;
    logLines.push(text);
    process.stdout.write(`${text}\n`);
};

const seenSecrets = new Set();
const canary = (label) => `canary-${label}-${crypto.randomBytes(12).toString('hex')}`;
const canaries = Object.fromEntries(APPS.flatMap((app) => ['clientId', 'clientSecret', 'accessToken', 'refreshToken'].map((kind) => [`${app}.${kind}`, canary(`${app}-${kind}`)])));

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

const walkFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walkFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])) : []);
const transcriptDirOf = (dir) => path.join(os.homedir(), '.claude', 'projects', fs.realpathSync.native(dir).replace(/[^A-Za-z0-9]/g, '-'));
const argJson = (args, flag) => { const at = args.indexOf(flag); try { return at >= 0 ? JSON.parse(args[at + 1]) : null; } catch { return null; } };

/* What a file or text gives away: a canary, a Google or Slack token shape or sign-in address. Names only, never the value. */
const findingsIn = (text) => [
    ...Object.entries(canaries).filter(([, value]) => text.includes(value)).map(([name]) => `canary ${name}`),
    ...(TOKEN_SHAPES.test(text) ? ['a Google or Slack token shape'] : []),
    ...(APP_HOSTS.test(text) ? ['a Google or Slack sign-in address'] : []),
];
const scanFiles = (files) => files.map((f) => ({ file: f, found: (() => { try { return findingsIn(fs.readFileSync(f, 'latin1')); } catch { return []; } })() })).filter((r) => r.found.length);

(async () => {
    const results = { at: new Date().toISOString(), claudeVersion: null, checks: {}, jobs: 0 };
    const serverEnv = {
        JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex'),
        CONNECTORS: APPS.join(','), SECRETS_STORE: 'true', SECRETS_KEY: crypto.randomBytes(32).toString('hex'), AGENT_TAINT_ROUTING: 'on',
    };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const mongoUrl = resolveMongoUrl();
    if (/:(27017|27018)\b/.test(mongoUrl)) throw new Error('refusing to wipe a database on 27017 or 27018');
    const appLog = createLog({ dir: path.join(SANDBOX, 'logs') });
    const recordings = createRecordings({ dir: RECORDINGS });
    const allLines = [];
    const starts = [];
    let harness = null;
    let mongo = null;
    let loop = null;

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version}`);

        harness = await startHarness({ name: 'agents-no-app-signins', env: serverEnv });
        const { baseURL, companyId } = harness.state;
        seenSecrets.add(harness.state.password);
        mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
        await mongo.connect();
        const db = mongo.db(companyId);

        const login = await createApiClient({ baseURL }).post('/api/v2/auth/login', { email: harness.state.users.owner.email, password: harness.state.password });
        if (!login.body || !login.body.accessToken) throw new Error(`sign-in failed (${login.status})`);
        const session = { accessToken: login.body.accessToken, refreshToken: login.body.refreshToken, userId: String(login.body.uid) };
        [session.accessToken, session.refreshToken].forEach((s) => seenSecrets.add(s));
        const owner = createApiClient({ baseURL, accessToken: session.accessToken, companyId });
        const app = createApi({ secrets: memorySecrets(session), workspace: () => baseURL });

        const appsSet = {};
        for (const provider of APPS) {
            const res = await owner.put(`/api/v2/connectors/apps/${provider}`, { clientId: canaries[`${provider}.clientId`], clientSecret: canaries[`${provider}.clientSecret`] });
            appsSet[provider] = res.status;
            await db.collection('connector_connections').insertOne({
                companyId, userId: session.userId, provider, status: 'connected', connectedAt: new Date(), account: { email: `${provider}@example.test` },
                accessToken: canaries[`${provider}.accessToken`], refreshToken: canaries[`${provider}.refreshToken`],
            });
        }
        const listedApps = await owner.get('/api/v2/connectors/apps');
        const appsOnServer = ((listedApps.body && listedApps.body.data && listedApps.body.data.apps) || []).map((a) => a.provider).sort();
        say(`workspace apps set: ${JSON.stringify(appsSet)}; listed: ${appsOnServer.join(', ')}`);

        const pc = await app.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Apps PC', appVersion: '0.1.0' });
        if (pc.outcome !== 'ok') throw new Error(`registering the PC failed (${pc.outcome})`);
        const pcId = String(pc.computer._id);
        const project = await createProject(owner, { name: `Apps ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [session.userId], createdBy: session.userId, isPrivate: true });
        const projectId = String(project._id);
        const made = await owner.post('/api/v2/agents', { name: 'Mailer', description: 'Answers on the task', autonomy: 1, projectIds: [projectId], skills: [], allowedActions: ['task.get', 'task.comment'], rateLimitPerDay: 300 });
        if (!made.body || !made.body.status) throw new Error(`creating the agent failed (${made.status})`);
        const agentId = String(made.body.data._id);
        await owner.put(`/api/v2/agents/${agentId}`, { runsOn: 'computer' });
        await owner.put(`/api/v2/agents/${agentId}/choices`, { choices: { comment: 'self' } });
        const offered = await owner.get('/api/v2/agents/connectors');
        const offeredApps = ((offered.body && offered.body.data && offered.body.data.providers) || []).filter((p) => APPS.includes(p.provider));
        const ticked = await owner.put(`/api/v2/agents/${agentId}`, { connectors: offeredApps.map((p) => ({ provider: p.provider, tools: (p.tools || []).map((t) => t.key) })) });
        const agentRow = await db.collection('agents').findOne({ _id: new ObjectId(agentId) });
        const appsTicked = ((agentRow && agentRow.connectors) || []).filter((c) => (c.tools || []).length).map((c) => c.provider).sort();
        say(`apps ticked for the agent: ${appsTicked.join(', ') || 'none'} (${ticked.status}), ${offeredApps.map((p) => `${p.provider} ${(p.tools || []).length} tools`).join(', ')}`);
        if (!APPS.every((p) => appsTicked.includes(p))) throw new Error('the agent could not get Google and Slack ticked, so no job was started');

        const spawned = (opts) => {
            if (results.jobs >= MAX_JOBS) throw new Error('job budget used up');
            results.jobs += 1;
            seenSecrets.add(opts.pass);
            const start = { at: Date.now(), args: null, envNames: [], envFindings: [], addedEnv: [], cwd: opts.cwd, end: null };
            starts.push(start);
            say(`job: Claude job #${results.jobs} starts`);
            const job = startJob({
                ...opts,
                spawnImpl: (bin, args, options) => {
                    start.args = args.slice();
                    start.envNames = Object.keys(options.env).sort();
                    start.addedEnv = start.envNames.filter((name) => !(name in process.env));
                    start.envFindings = Object.entries(options.env).flatMap(([name, value]) => findingsIn(`${name}=${value}`).map((f) => `${name}: ${f}`));
                    return spawn(bin, args, options);
                },
                onLine: (line) => { allLines.push(line); if (opts.onLine) opts.onLine(line); },
            });
            job.done.then((end) => { start.end = { outcome: end.outcome }; say(`job: ended (${end.outcome}) after ${((Date.now() - start.at) / 1000).toFixed(1)}s`); });
            return job;
        };

        loop = createJobLoop({
            api: app, computerId: () => pcId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawned,
            store: createJobStore({ file: path.join(STORES, 'jobs.json') }), rootFolder: () => CHOSEN,
            records: createRecords(RECORDS), recordings, model: 'haiku', pollMs: 3000, mcpUrlFallback: () => `${baseURL}/mcp?companyId=${companyId}`,
            log: (m) => { appLog.info(m); say(`loop: ${m}`); },
        });
        loop.start();

        const task = await createTask(owner, { project, name: 'Answer in one line: what is 2 plus 2?', user: harness.state.users.owner, companyOwnerId: session.userId });
        const given = await owner.post('/api/v2/agents/runs', { agentId, taskId: task._id, trigger: 'assignment' });
        if (!given.body || !given.body.status) throw new Error(`starting the run failed (${given.status})`);
        const runId = String(given.body.data._id);
        let row = null;
        const deadline = Date.now() + RUN_TIMEOUT_MS;
        while (Date.now() < deadline) {
            row = await db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
            if (row && ['done', 'failed', 'stopped'].includes(row.status) && !loop.busy()) break;
            await sleep(500);
        }
        await loop.halt();

        const job = starts[0] || { args: [] };
        const args = job.args || [];
        const mcpConfig = argJson(args, '--mcp-config') || {};
        const settingsArg = argJson(args, '--settings') || {};
        const init = allLines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((e) => e && e.type === 'system' && e.subtype === 'init') || {};
        const initServers = (init.mcp_servers || []).map((s) => s.name);
        const appTools = (init.tools || []).filter((name) => name.startsWith('mcp__') && !name.startsWith('mcp__alianhub__'));
        const dirs = [CHOSEN, ...walkFiles(CHOSEN).map((f) => path.dirname(f)), job.cwd].filter((d) => d && fs.existsSync(d)).map((d) => fs.realpathSync.native(d)).filter((d, i, all) => all.indexOf(d) === i);
        const transcripts = dirs.map(transcriptDirOf).flatMap(walkFiles);
        const scans = {
            appData: scanFiles([...walkFiles(STORES), ...walkFiles(path.join(SANDBOX, 'records')), ...walkFiles(path.join(SANDBOX, 'logs'))]),
            jobFolder: scanFiles(walkFiles(CHOSEN)),
            recordings: scanFiles(walkFiles(RECORDINGS)),
            claudeTranscripts: scanFiles(transcripts),
            claudeStream: findingsIn(allLines.join('\n')),
            jobArgs: findingsIn(JSON.stringify(args)),
            jobEnv: job.envFindings,
        };
        results.checks = {
            serverHoldsTheApps: APPS.every((p) => appsOnServer.includes(p)),
            agentHasAppsTicked: APPS.every((p) => appsTicked.includes(p)),
            runDone: Boolean(row && row.status === 'done'),
            resultPosted: Boolean(row && row.commentId),
            strictMcp: args.includes('--strict-mcp-config'),
            mcpConfigOnlyAlianHub: JSON.stringify(Object.keys(mcpConfig.mcpServers || {})) === '["alianhub"]'
                && Object.values(mcpConfig.mcpServers || {}).every((s) => String(s.url).startsWith(`${baseURL}/mcp`)),
            noHelperServers: !args.includes('--agents'),
            settingsNameNoApp: !APP_SERVER.test(JSON.stringify(settingsArg)),
            claudeSawOnlyAlianHub: JSON.stringify(initServers) === '["alianhub"]' && appTools.length === 0,
            envAddsOnlyAppNames: job.addedEnv.every((name) => ['AH_FENCE_ROOT', 'AH_COPIES_ROOT', 'AH_PASS_LEAD', 'ELECTRON_RUN_AS_NODE'].includes(name)),
            nothingFound: Object.values(scans).every((found) => !found.length),
            filesScanned: walkFiles(RECORDINGS).length > 0 && transcripts.length > 0,
        };
        results.pass = Object.values(results.checks).every(Boolean);
        results.detail = {
            appsSet, appsOnServer, appsTicked, runStatus: row && row.status, result: String((row && row.result) || '').slice(0, 200),
            mcpServers: Object.keys(mcpConfig.mcpServers || {}), initServers, otherMcpTools: appTools, addedEnv: job.addedEnv,
            appEnvNamesInParent: job.envNames.filter((name) => APP_SERVER.test(name)),
            scans, scanned: { transcripts: transcripts.length, recordings: walkFiles(RECORDINGS).length, jobFolder: walkFiles(CHOSEN).length },
            args: args.filter((a) => a.startsWith('--')),
        };
        say(`checks: ${JSON.stringify(results.checks)}`);
        say(`18.3 no Google or Slack sign-in on the PC: ${results.pass ? 'PASS' : 'FAIL'}`);
    } catch (e) {
        results.error = e.stack;
        say(`ERROR ${e.stack}`);
        process.exitCode = 1;
    }

    if (loop) await loop.halt().catch(() => {});
    const wanted = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
    const leaks = (text) => wanted.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
    results.passScan = {
        files: [...walkFiles(SANDBOX)].filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } }).map((f) => path.relative(HERE, f)),
        stream: leaks(allLines.join('\n')),
        report: leaks(JSON.stringify(results)),
    };
    if (results.passScan.files.length || results.passScan.stream || results.passScan.report) { results.pass = false; process.exitCode = 1; }

    fs.mkdirSync(RESULTS, { recursive: true });
    const stamp = results.at.replace(/[:.]/g, '-');
    const text = JSON.stringify(results, null, 2);
    if (!leaks(text) && !findingsIn(text).length) fs.writeFileSync(path.join(RESULTS, `no-app-signins-${stamp}.json`), text);
    const log = logLines.join('\n');
    if (!leaks(log) && !findingsIn(log).length) fs.writeFileSync(path.join(RESULTS, `no-app-signins-${stamp}.log`), `${log}\n`);
    process.stdout.write(`Report: ${path.join(RESULTS, `no-app-signins-${stamp}.json`)}\n`);

    if (mongo) await mongo.close().catch(() => {});
    if (harness) await harness.server.stop({ companyIds: await listCompanyIds(mongoUrl).catch(() => []) }).catch(() => {});
    setTimeout(() => process.exit(), 2000).unref();
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
