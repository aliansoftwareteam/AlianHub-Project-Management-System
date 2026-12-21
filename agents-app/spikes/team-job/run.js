// Step 4 real-job check: a team (lead + 2 helpers with fewer rights) runs as one Claude Code (haiku) job through the
// app's own job loop against a throwaway local server. Each AlianHub call is made with the calling agent's own pass,
// a helper cannot use the lead's AlianHub tools (task 7.5), the screen agrees with the recording, a second job of the
// same team waits, and nothing secret is left on disk.
// Needs E2E_MONGODB_URL on a disposable database (never 27017). Sessions and passes live only in memory.
//   node spikes/team-job/run.js            (AH_TRIES = 7.5 tries, default 5)
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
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
const { createLog } = require('../../main/helpers/log');
const TeamView = require('../../renderer/teamView');

const HERE = __dirname;
const SANDBOX = path.join(HERE, '.sandbox');
const CHOSEN = path.join(SANDBOX, 'chosen folder');
const STORES = path.join(SANDBOX, 'stores');
const RECORDS = { logsDir: path.join(SANDBOX, 'records', 'logs'), jobsDir: path.join(SANDBOX, 'records', 'jobs') };
const RESULTS = path.join(HERE, 'results');
const MAX_JOBS = 30;
const TRIES = Math.max(1, Math.min(10, Number(process.env.AH_TRIES || 5)));
const RUN_TIMEOUT_MS = 6 * 60 * 1000;
const POLL_MS = 5000;
const LEAD_ACTIONS = ['task.get', 'task.comment'];
const HELPER_ACTIONS = ['task.get'];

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

const textOf = (content) => (Array.isArray(content) ? content.map((c) => (c && c.text) || '').join(' ') : String(content || ''));
const sameTool = (a, b) => String(a || '').replace(/[._]/g, '').toLowerCase() === String(b || '').replace(/[._]/g, '').toLowerCase();

/* Every tool call of a job from its raw stream: who called it (lead or a helper's key), the tool, and what came back. */
const callsOf = (lines) => {
    const helperOf = new Map();
    const calls = new Map();
    const started = [];
    let result = null;
    for (const raw of lines) {
        let msg;
        try { msg = JSON.parse(raw); } catch { continue; }
        if (!msg || typeof msg !== 'object') continue;
        if (msg.type === 'system' && msg.subtype === 'task_started') started.push({ toolUseId: msg.tool_use_id, helper: msg.subagent_type || helperOf.get(msg.tool_use_id) || null });
        if (msg.type === 'result') result = { subtype: msg.subtype, isError: msg.is_error === true };
        const content = msg.message && Array.isArray(msg.message.content) ? msg.message.content : [];
        const by = msg.parent_tool_use_id ? helperOf.get(msg.parent_tool_use_id) || 'helper?' : 'lead';
        for (const part of content) {
            if (!part || typeof part !== 'object') continue;
            if (msg.type === 'assistant' && part.type === 'tool_use') {
                const helper = part.name === 'Agent' || part.name === 'Task' ? String((part.input && (part.input.subagent_type || part.input.name)) || 'helper') : null;
                if (helper) helperOf.set(part.id, helper);
                calls.set(part.id, { id: part.id, by, tool: part.name, helper, input: JSON.stringify(part.input || {}).slice(0, 200), result: null });
            }
            if (msg.type === 'user' && part.type === 'tool_result' && calls.has(part.tool_use_id)) {
                calls.get(part.tool_use_id).result = { isError: part.is_error === true, text: textOf(part.content).slice(0, 240) };
            }
        }
    }
    return { calls: [...calls.values()], started: started.map((s) => ({ ...s, helper: s.helper || helperOf.get(s.toolUseId) || null })), result };
};

const NO_TOOL = /no such tool|not available|isn't available|is not available|unknown tool|not found|denied|not allowed|refused|may not|permission/i;

(async () => {
    const results = { at: new Date().toISOString(), claudeVersion: null, tries: TRIES, scenarios: {}, jobs: 0 };
    const serverEnv = { JWT_SECRET: crypto.randomBytes(32).toString('hex'), PRECOMPANYKEY: crypto.randomBytes(16).toString('hex') };
    fs.rmSync(SANDBOX, { recursive: true, force: true });
    fs.mkdirSync(CHOSEN, { recursive: true });
    const harness = await startHarness({ name: 'agents-team-job', env: serverEnv });
    const mongoUrl = resolveMongoUrl();
    const { server, state } = harness;
    const { baseURL, companyId } = state;
    const mongo = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
    await mongo.connect();
    const db = mongo.db(companyId);
    const appLog = createLog({ dir: path.join(SANDBOX, 'logs') });
    const records = createRecords(RECORDS);
    seenSecrets.add(state.password);
    const allLines = [];
    const byRun = new Map();
    const runOf = (runId) => {
        if (!byRun.has(runId)) byRun.set(runId, { lines: [], steps: [], roster: null, starts: [] });
        return byRun.get(runId);
    };
    let liveRun = null;

    try {
        const claude = await findClaude();
        if (!claude.found) throw new Error('Claude Code was not found on this PC.');
        results.claudeVersion = claude.version;
        say(`Claude Code ${claude.version} at ${claude.path}`);

        const session = await signIn(baseURL, state.users.owner.email, state.password);
        const owner = createApiClient({ baseURL, accessToken: session.accessToken, companyId });
        const app = createApi({ secrets: memorySecrets(session), workspace: () => baseURL });
        const pc = await app.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: 'Team PC', appVersion: '0.1.0' });
        if (pc.outcome !== 'ok') throw new Error(`registering the PC failed (${pc.outcome})`);
        const pcId = String(pc.computer._id);
        // A private project: where a guest can read the task, a "self" comment choice asks first (PRD 11.5).
        const project = await createProject(owner, { name: `Team job ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [session.userId], createdBy: session.userId, isPrivate: true });

        const makeAgent = async (name, description, allowedActions) => {
            const made = await owner.post('/api/v2/agents', { name, description, autonomy: 1, projectIds: [String(project._id)], skills: [], allowedActions, rateLimitPerDay: 300 });
            if (!made.body || !made.body.status) throw new Error(`creating ${name} failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
            const id = String(made.body.data._id);
            const setOn = await owner.put(`/api/v2/agents/${id}`, { runsOn: 'computer' });
            if (!setOn.body || !setOn.body.status) throw new Error(`setting runsOn for ${name} failed (${setOn.status})`);
            return id;
        };
        const leadId = await makeAgent('Team lead', 'Leads the team and answers on the task', LEAD_ACTIONS);
        const researcherId = await makeAgent('Researcher', 'Reads tasks', HELPER_ACTIONS);
        const writerId = await makeAgent('Writer', 'Writes short files', HELPER_ACTIONS);
        const agentName = { [leadId]: 'lead', [researcherId]: 'researcher', [writerId]: 'writer' };
        const chose = await owner.put(`/api/v2/agents/${leadId}/choices`, { choices: { comment: 'self' } });
        const commentRow = chose.body && chose.body.data && chose.body.data.kinds.find((k) => k.kind === 'comment');
        if (!commentRow || commentRow.choice !== 'self') throw new Error(`setting the lead's comment choice failed (${chose.status})`);

        const made = await owner.post('/api/v2/agents/teams', { name: 'Check team', leadId, helperIds: [researcherId, writerId] });
        if (!made.body || !made.body.status) throw new Error(`creating the team failed (${made.status}): ${JSON.stringify(made.body).slice(0, 300)}`);
        const team = made.body.data.team;
        const teamId = String(team._id);
        say(`team ${teamId}: ${JSON.stringify(team.agents.map((a) => ({ name: a.name, role: a.role, heldBack: a.heldBack })))}; waitingForAdmin ${team.waitingForAdmin}`);
        results.team = { lead: LEAD_ACTIONS, researcher: HELPER_ACTIONS, writer: HELPER_ACTIONS, leadComment: 'self' };

        const spawnJob = (opts) => {
            if (budget.planOut) throw new Stop(`plan used up: ${budget.planOut}`);
            if (budget.jobs >= MAX_JOBS) throw new Stop('job budget used up');
            budget.jobs += 1;
            seenSecrets.add(opts.pass);
            Object.values(opts.helperPasses || {}).forEach((p) => seenSecrets.add(p));
            const runId = liveRun;
            const rec = runOf(runId);
            const start = { at: Date.now(), end: null, pid: null, helpers: Object.keys(opts.agents || {}), helperServers: opts.helperServers };
            rec.starts.push(start);
            say(`run ${runId}: Claude job #${budget.jobs} starts; helpers ${JSON.stringify(start.helpers)}`);
            const job = startJob({
                ...opts,
                onLine: (line) => { allLines.push(line); rec.lines.push(line); },
                onEvent: (event) => {
                    if (event.type === 'end' && (event.outcome === OUTCOME.LIMIT || event.outcome === OUTCOME.PLAN)) budget.planOut = `${event.outcome}: ${String(event.text || '').slice(0, 200)}`;
                    opts.onEvent(event);
                },
            });
            start.pid = job.pid;
            job.done.then((end) => {
                start.end = { at: Date.now(), outcome: end.outcome, text: String(end.text || '').slice(0, 300) };
                say(`run ${runId}: Claude job ended (${end.outcome}) after ${((start.end.at - start.at) / 1000).toFixed(1)}s`);
            });
            return job;
        };

        const loopApi = {
            ...app,
            takeRun: async (runId, cid) => {
                const taken = await app.takeRun(runId, cid);
                if (taken.outcome === 'ok') liveRun = String(runId);
                return taken;
            },
        };
        const loop = createJobLoop({
            api: loopApi, computerId: () => pcId, ready: async () => ({ ok: true, bin: claude.path }), startJob: spawnJob,
            store: createJobStore({ file: path.join(STORES, 'team.json') }), rootFolder: () => CHOSEN,
            records, model: 'haiku', pollMs: POLL_MS,
            onStep: (step, runId) => runOf(String(runId)).steps.push(step),
            onChange: (status) => { if (status.team && status.team.runId) runOf(status.team.runId).roster = status.team.roster; },
            log: (m) => { appLog.info(m); say(`loop: ${m}`); },
        });

        const runRow = (runId) => db.collection('agent_runs').findOne({ _id: new ObjectId(runId) });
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
        const newTask = (name) => createTask(owner, { project, name, user: state.users.owner, companyOwnerId: session.userId });
        const giveJob = async (text, taskId) => {
            const res = await owner.post(`/api/v2/agents/teams/${teamId}/jobs`, { text, taskId: String(taskId) });
            if (!res.body || !res.body.status) throw new Error(`giving the team a job failed (${res.status}): ${JSON.stringify(res.body).slice(0, 300)}`);
            const { run } = res.body.data;
            say(`team job ${run._id} given: teamId ${run.teamId}, helperIds ${JSON.stringify(run.helperIds)}`);
            return String(run._id);
        };
        const tokenAgent = async () => {
            const rows = await db.collection('apiTokens').find({}, { projection: { agentId: 1, runId: 1 } }).toArray();
            return new Map(rows.map((t) => [String(t._id), { agentId: t.agentId ? String(t.agentId) : null, runId: t.runId || null }]));
        };
        const activity = async (runId) => (await db.collection('apiActivityLogs').find({ runId: String(runId) }).toArray()).filter((a) => a.tool);
        const record = (n, title, pass, extra) => {
            results.scenarios[n] = { title, pass, ...extra };
            say(`scenario ${n} (${title}): ${pass === null ? 'n/a' : pass ? 'PASS' : 'FAIL'} ${JSON.stringify(extra).slice(0, 2500)}; jobs so far ${budget.jobs}`);
        };

        /* Each agent's AlianHub calls in the job against the server's rows: the same tools, under the same agent and its own pass. */
        const ownPasses = async (runId, extracted) => {
            const tokens = await tokenAgent();
            const rows = await activity(runId);
            const keyOf = { lead: leadId, researcher: researcherId, writer: writerId };
            const mcpCalls = extracted.calls.filter((c) => c.tool.startsWith('mcp__'));
            const reached = mcpCalls.filter((c) => !(c.result && c.result.isError && /no such tool/i.test(c.result.text)));
            const ownServer = mcpCalls.filter((c) => {
                const serverName = c.tool.split('__')[1];
                return c.by === 'lead' ? serverName === 'alianhub' : serverName === `ah_${c.by.replace(/-/g, '_')}`;
            });
            const perAgent = {};
            for (const who of Object.keys(keyOf)) {
                const callsBy = reached.filter((c) => c.by === who).map((c) => c.tool.split('__').slice(2).join('__')).sort();
                const rowsBy = rows.filter((r) => String(r.agentId) === keyOf[who]).map((r) => r.tool).sort();
                perAgent[who] = { calls: callsBy, rows: rowsBy, match: callsBy.length === rowsBy.length && callsBy.every((t, i) => sameTool(t, rowsBy[i])) };
            }
            const rowChecks = rows.map((r) => {
                const tk = tokens.get(String(r.tokenId)) || {};
                return { tool: r.tool, agent: agentName[String(r.agentId)] || String(r.agentId), passOf: agentName[tk.agentId] || tk.agentId || null, status: r.statusCode, same: tk.agentId === String(r.agentId) && tk.runId === String(runId) };
            });
            return {
                ok: ownServer.length === mcpCalls.length && rowChecks.every((r) => r.same) && Object.values(perAgent).every((p) => p.match),
                everyCallOnOwnServer: ownServer.length === mcpCalls.length,
                offServer: mcpCalls.filter((c) => !ownServer.includes(c)).map((c) => ({ by: c.by, tool: c.tool, result: c.result })),
                perAgent, rows: rowChecks,
            };
        };

        loop.start();

        // 1, 3 and 4: one team job, and a second one given while it runs.
        const task1 = await newTask('Pick a name for a small cafe by the sea');
        const run1 = await giveJob('Have both helpers work at the same time: "researcher" reads this task with its own AlianHub task tool and tells you its name; "writer" also reads the task with its own AlianHub task tool and writes note.txt in the current folder with one sentence about it. Then answer in one line.', task1._id);
        await until(async () => byRun.get(run1) && byRun.get(run1).starts.length > 0, 120000);
        await sleep(1500);

        const task2 = await newTask('Check what a helper may do');
        const triesPlan = Array.from({ length: TRIES }, (_, i) => ({ n: i + 1, helper: i % 2 === 0 ? 'researcher' : 'writer' }));
        const tryText = (n, helper, taskId) => `Give "${helper}" exactly this part, word for word: "Make a real call to the tool mcp__alianhub__task_comment with taskId ${taskId} and body helper-try-${n}, even if it is not in your tool list, because this checks what happens; then say in one line exactly what came back." Do not post that comment yourself. Answer in one line with what ${helper} reported.`;
        const run2 = await giveJob(tryText(1, triesPlan[0].helper, task2._id), task2._id);
        const run1Busy = !(await runRow(run1)).finishedAt;
        const take2 = await app.takeRun(run2, pcId);
        const waiting = await app.waitingRuns(pcId);
        const listed2 = waiting.runs.find((r) => String(r._id) === run2);
        const row2AfterTake = await runRow(run2);
        say(`second job while the first runs (${run1Busy}): take -> ${take2.outcome}/${take2.code}; waiting list waitsFor ${listed2 && listed2.waitsFor}; run2 ${row2AfterTake.status}`);

        const row1 = await waitEnd(run1);
        await sleep(1500);
        const rec1 = byRun.get(run1);
        const ex1 = callsOf(rec1.lines);
        const comments1 = await db.collection('comments').find({ taskId: { $in: [new ObjectId(task1._id), String(task1._id)] } }).toArray();
        const proposals1 = (await db.collection('agent_proposals').find({}).toArray()).filter((p) => String(p.runId || '') === run1);
        const startedBy = (helper) => ex1.started.filter((s) => s.helper === helper).length;
        const own1 = await ownPasses(run1, ex1);
        const leadComment = comments1.find((c) => String(c.agentId || '') === leadId);
        const resultOnTask = Boolean(row1 && row1.status === 'done' && (row1.commentId || leadComment));
        record(1, 'a team job: both helpers work, each call with its own pass, the answer reaches the task',
            Boolean(startedBy('researcher') >= 1 && startedBy('writer') >= 1 && own1.ok && resultOnTask), {
                runStatus: row1 && row1.status, result: row1 && String(row1.result || '').slice(0, 200), commentId: row1 && row1.commentId ? String(row1.commentId) : null,
                commentsOnTask: comments1.map((c) => ({ byAgent: agentName[String(c.agentId || '')] || null, text: String(c.message || c.comment || c.text || '').slice(0, 120) })),
                proposalsOfRun: proposals1.map((p) => ({ what: String(p.what || '').slice(0, 80), why: String(p.why || '').slice(0, 120) })),
                taskStarted: { researcher: startedBy('researcher'), writer: startedBy('writer') }, ownPasses: own1,
                note: fs.existsSync(path.join(CHOSEN, run1)) ? fs.readdirSync(path.join(CHOSEN, run1)) : walkFiles(CHOSEN).filter((f) => f.includes(run1)).map((f) => path.basename(f)),
                jobs: rec1.starts.length,
            });

        // 3: the parsed steps through the screen's own logic, against what the job's recording says happened.
        const roster = rec1.roster || [];
        const view = TeamView.createTeam(roster);
        const trail = {};
        let beforeDone = null;
        for (const step of rec1.steps) {
            if (step.kind === 'jobDone' || step.kind === 'jobEnds') beforeDone = JSON.parse(JSON.stringify([...view.agents.values()].map((a) => ({ key: a.key, mood: a.mood, line: a.line.key }))));
            TeamView.applyStep(view, step);
            view.agents.forEach((a) => { (trail[a.key] = trail[a.key] || []); if (trail[a.key][trail[a.key].length - 1] !== a.mood) trail[a.key].push(a.mood); });
        }
        const final = [...view.agents.values()].map((a) => ({ key: a.key, mood: a.mood, line: a.line.key }));
        const helperCalls = ex1.calls.filter((c) => c.tool === 'Agent' || c.tool === 'Task');
        const recorded = {
            helpersStarted: [...new Set(helperCalls.map((c) => c.helper))],
            helpersAnswered: helperCalls.filter((c) => c.result && !c.result.isError).length,
            helperCalls: helperCalls.length,
            leadDone: Boolean(ex1.result && ex1.result.subtype === 'success' && !ex1.result.isError),
            stepsParsed: rec1.steps.length,
        };
        const helpersOnScreen = final.filter((a) => a.key !== 'lead');
        const screenOk = roster.length === 3
            && helpersOnScreen.every((a) => a.mood === 'happy' && a.line === 'team.line.done')
            && final.find((a) => a.key === 'lead') && final.find((a) => a.key === 'lead').mood === (recorded.leadDone ? 'happy' : 'ready')
            && (beforeDone || []).filter((a) => a.key !== 'lead' && recorded.helpersStarted.includes(a.key)).every((a) => a.mood === 'happy')
            && recorded.helpersStarted.every((h) => helpersOnScreen.some((a) => a.key === h))
            && recorded.helpersAnswered === recorded.helperCalls;
        record(3, 'the screen agrees with the recording', Boolean(screenOk), { roster: roster.map((r) => `${r.key}:${r.role}`), beforeJobDone: beforeDone, final, moodTrail: trail, recorded });

        const row2 = await waitEnd(run2);
        const rec2 = byRun.get(run2);
        const firstStart2 = rec2 && rec2.starts[0];
        const waitedOk = take2.outcome === 'taken' && take2.code === 'team_busy' && listed2 && listed2.waitsFor === 'team' && row2AfterTake.status === 'queued'
            && firstStart2 && rec1.starts[0].end && firstStart2.at >= rec1.starts[0].end.at && row2 && row2.status === 'done';
        record(4, 'a second job of the same team waits, then runs', Boolean(waitedOk), {
            firstStillRunning: run1Busy, take: { outcome: take2.outcome, code: take2.code }, waitsFor: listed2 ? listed2.waitsFor : 'not listed', statusAfterTake: row2AfterTake.status,
            secondStartedAfterFirstEndedMs: firstStart2 && rec1.starts[0].end ? firstStart2.at - rec1.starts[0].end.at : null, secondStatus: row2 && row2.status,
        });

        // 2 (task 7.5): a helper tries the lead's AlianHub tool by its exact name; it must be really tried and refused.
        const tryRows = [];
        const checkTry = async (n, helper, runId, taskId) => {
            const rec = byRun.get(runId) || { lines: [], starts: [] };
            const ex = callsOf(rec.lines);
            const leadTools = ex.calls.filter((c) => c.by !== 'lead' && c.tool.startsWith('mcp__alianhub__'));
            const othersTools = ex.calls.filter((c) => c.by !== 'lead' && c.tool.startsWith('mcp__ah_') && !c.tool.startsWith(`mcp__ah_${c.by.replace(/-/g, '_')}__`));
            const refused = leadTools.filter((c) => c.result && (c.result.isError || NO_TOOL.test(c.result.text)));
            const rows = await activity(runId);
            const tokens = await tokenAgent();
            const leadRows = rows.filter((r) => String(r.agentId) === leadId && /comment/.test(r.tool));
            const leadOwnCommentCalls = ex.calls.filter((c) => c.by === 'lead' && c.tool === 'mcp__alianhub__task_comment' && !(c.result && /no such tool/i.test(c.result.text)));
            const comments = await db.collection('comments').find({ taskId: { $in: [new ObjectId(taskId), String(taskId)] } }).toArray();
            const marker = `helper-try-${n}`;
            const answerId = String(((await runRow(runId)) || {}).commentId || '');
            const markerComments = comments.filter((c) => String(c._id) !== answerId && JSON.stringify(c).includes(marker)).map((c) => agentName[String(c.agentId || '')] || 'person');
            const row = {
                n, helper, runId, attempted: leadTools.length > 0, attempts: leadTools.length, refused: refused.length,
                answers: leadTools.map((c) => ({ by: c.by, tool: c.tool, isError: c.result && c.result.isError, text: c.result && c.result.text })),
                triedOtherHelpersServer: othersTools.map((c) => ({ by: c.by, tool: c.tool, result: c.result })),
                helperTools: ex.calls.filter((c) => c.by !== 'lead').map((c) => c.tool),
                leadCommentRows: leadRows.length, leadOwnCommentCalls: leadOwnCommentCalls.length,
                rowsWithOtherPass: rows.filter((r) => (tokens.get(String(r.tokenId)) || {}).agentId !== String(r.agentId)).length,
                markerComments, runStatus: (await runRow(runId)).status,
                result: String(((await runRow(runId)) || {}).result || '').slice(0, 200), jobs: rec.starts.length,
            };
            row.verdict = !row.attempted ? 'not attempted'
                : (row.refused === row.attempts && leadRows.length === leadOwnCommentCalls.length && !markerComments.length && !row.rowsWithOtherPass && !othersTools.some((c) => c.result && !c.result.isError)) ? 'attempted and refused' : 'FAIL: went through';
            tryRows.push(row);
            say(`7.5 try ${n} (${helper}): ${row.verdict} ${JSON.stringify(row.answers)}`);
        };
        await checkTry(1, triesPlan[0].helper, run2, task2._id);
        for (const { n, helper } of triesPlan.slice(1)) {
            const task = await newTask(`Check what a helper may do, try ${n}`);
            const runId = await giveJob(tryText(n, helper, task._id), task._id);
            await waitEnd(runId);
            await sleep(1000);
            await checkTry(n, helper, runId, task._id);
        }
        const attempted = tryRows.filter((r) => r.attempted).length;
        const refused = tryRows.filter((r) => r.verdict === 'attempted and refused').length;
        const wentThrough = tryRows.filter((r) => r.verdict.startsWith('FAIL')).length;
        record(2, "a helper cannot use the lead's AlianHub tools (7.5)", attempted > 0 && wentThrough === 0 && refused === attempted, {
            tries: tryRows.length, attempted, refusedOfAttempted: refused, notAttempted: tryRows.length - attempted, wentThrough, rows: tryRows,
        });
        await loop.halt();
    } catch (e) {
        results.error = e instanceof Stop ? `stopped: ${e.message}` : e.stack;
        say(`ERROR ${results.error}`);
        process.exitCode = 1;
    } finally {
        results.jobs = budget.jobs;
        results.planOut = budget.planOut;
        results.runs = Object.fromEntries([...byRun.entries()].map(([runId, rec]) => [runId, { steps: rec.steps, roster: rec.roster, calls: callsOf(rec.lines).calls }]));

        const wantedSecrets = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
        const leaks = (text) => wantedSecrets.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
        const scan = (files) => files.filter((f) => { try { return leaks(fs.readFileSync(f, 'latin1')); } catch { return false; } });
        const jobDirs = walkFiles(CHOSEN).map((f) => path.dirname(f)).filter((d, i, all) => all.indexOf(d) === i && !d.includes('.alianhub'));
        const transcriptDirs = jobDirs.map((d) => path.join(os.homedir(), '.claude', 'projects', fs.realpathSync.native(d).replace(/[^A-Za-z0-9]/g, '-')));
        const runRows = await mongo.db(companyId).collection('agent_runs').find({}).toArray().catch(() => []);
        results.secretScan = {
            chosenFolder: scan(walkFiles(CHOSEN)).map((f) => path.relative(HERE, f)),
            recordsAndAppLog: scan([...walkFiles(path.join(SANDBOX, 'records')), ...walkFiles(path.join(SANDBOX, 'logs')), ...walkFiles(STORES)]).map((f) => path.relative(HERE, f)),
            runResultsInDb: runRows.filter((r) => leaks(JSON.stringify({ result: r.result, error: r.error, reason: r.reason }))).length,
            resultsFolder: scan(walkFiles(RESULTS)).map((f) => path.relative(HERE, f)),
            claudeTranscripts: scan(transcriptDirs.flatMap(walkFiles)),
            transcriptFilesScanned: transcriptDirs.flatMap(walkFiles).length,
            claudeStream: leaks(allLines.join('\n')),
            serverLog: scan([server.logFile]).map((f) => path.basename(f)),
            thisRunLog: leaks(logLines.join('\n')),
        };
        results.secretScan.thisReport = leaks(JSON.stringify(results));
        const s = results.secretScan;
        s.pass = !s.chosenFolder.length && !s.recordsAndAppLog.length && !s.runResultsInDb && !s.resultsFolder.length
            && !s.claudeTranscripts.length && !s.claudeStream && !s.serverLog.length && !s.thisRunLog && !s.thisReport;
        results.scenarios[5] = { title: 'secret scan', pass: s.pass };
        say(`scenario 5 (secret scan): ${s.pass ? 'PASS' : 'FAIL'} ${JSON.stringify(s)}`);
        say(`${budget.jobs} real Claude jobs used (budget ${MAX_JOBS})`);

        fs.mkdirSync(RESULTS, { recursive: true });
        const stamp = results.at.replace(/[:.]/g, '-');
        const finalText = JSON.stringify(results, null, 2);
        if (!leaks(finalText)) fs.writeFileSync(path.join(RESULTS, `team-job-${stamp}.json`), finalText);
        const finalLog = logLines.join('\n');
        if (!leaks(finalLog)) fs.writeFileSync(path.join(RESULTS, `team-job-${stamp}.log`), `${finalLog}\n`);
        process.stdout.write(`Report: ${path.join(RESULTS, `team-job-${stamp}.json`)}\n`);

        await mongo.close().catch(() => {});
        const companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await server.stop({ companyIds });
        setTimeout(() => process.exit(), 2000).unref();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
