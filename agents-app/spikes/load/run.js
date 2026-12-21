// Step 4 load simulation, on one PC: many simulated AlianHub Agents PCs against one local server on a throwaway
// MongoDB. Each PC registers, keeps a live-notes socket like the app's, sends its sign of life (compressed from 30 s to
// 3 s) and polls its waiting jobs (compressed from 60 s to 6 s); halfway, 50 queued runs are taken at once by the
// owner's PCs. A normal web call is timed before and during the load, and the server's memory is sampled.
// Needs E2E_MONGODB_URL on a disposable database (never 27017). Nothing is written but results/.
//   node spikes/load/run.js   (AH_PCS 500, AH_PEOPLE 10, AH_LOAD_S 120, AH_ALIVE_MS 3000, AH_POLL_MS 6000; 30000/60000 is the real pace)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { io } = require('socket.io-client');
const { startHarness } = require('../../../e2e/support/harness');
const { resolveMongoUrl } = require('../../../e2e/support/env');
const { listCompanyIds } = require('../../../e2e/support/database');
const { createApiClient } = require('../../../e2e/support/api');
const { createProject, createTask, inviteMember, emailFor, PASSWORD } = require('../../../e2e/support/fixtures');
const { createApi } = require('../../main/helpers/api');
const { createLiveNotes } = require('../../main/helpers/liveNotes');

const HERE = __dirname;
const RESULTS = path.join(HERE, 'results');
const WANTED_PCS = Number(process.env.AH_PCS || 500);
const PEOPLE = Math.max(1, Number(process.env.AH_PEOPLE || 10));
const LOAD_MS = Number(process.env.AH_LOAD_S || 120) * 1000;
const ALIVE_MS = Number(process.env.AH_ALIVE_MS || 3000);
const POLL_MS = Number(process.env.AH_POLL_MS || 6000);
const BURST_RUNS = 50;
const PROBE_GAP_MS = 250;
const MIN_FREE_GB = 1.5;
const CONCURRENCY = 25;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const logLines = [];
const say = (line) => {
    const text = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${line}`;
    logLines.push(text);
    process.stdout.write(`${text}\n`);
};
const seenSecrets = new Set([PASSWORD]);

const run = (file, args) => new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, (error, stdout) => resolve(error ? '' : String(stdout)));
});

const machine = async (pid) => {
    const out = await run('powershell', ['-NoProfile', '-Command',
        `$os = Get-CimInstance Win32_OperatingSystem; $p = Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue; "{0} {1}" -f $os.FreePhysicalMemory, $(if ($p) { $p.WorkingSet64 } else { 0 })`]);
    const [freeKb, serverBytes] = out.trim().split(/\s+/).map(Number);
    return { freeGb: Number.isFinite(freeKb) ? +(freeKb / 1048576).toFixed(2) : null, serverMb: Number.isFinite(serverBytes) ? Math.round(serverBytes / 1048576) : null };
};

const stats = (list) => {
    const ms = list.filter((x) => x.ok).map((x) => x.ms).sort((a, b) => a - b);
    const at = (q) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(q * ms.length))] : null);
    return { calls: list.length, failed: list.filter((x) => !x.ok).length, median: at(0.5), p95: at(0.95), max: ms.length ? ms[ms.length - 1] : null };
};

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

const signIn = async (baseURL, email) => {
    const res = await createApiClient({ baseURL }).post('/api/v2/auth/login', { email, password: PASSWORD });
    if (!res.body || !res.body.accessToken) throw new Error(`sign-in failed (${res.status})`);
    seenSecrets.add(res.body.accessToken);
    seenSecrets.add(res.body.refreshToken);
    return { accessToken: res.body.accessToken, refreshToken: res.body.refreshToken, userId: String(res.body.uid) };
};

const inBatches = async (items, fn) => {
    const out = [];
    for (let i = 0; i < items.length; i += CONCURRENCY) out.push(...await Promise.all(items.slice(i, i + CONCURRENCY).map(fn)));
    return out;
};

(async () => {
    const results = { at: new Date().toISOString(), simulation: 'one PC: server, MongoDB and every simulated PC run on this machine', wantedPcs: WANTED_PCS, aliveMs: ALIVE_MS, pollMs: POLL_MS };
    const harness = await startHarness({ name: 'agents-load', env: {} });
    const mongoUrl = resolveMongoUrl();
    const { server, state } = harness;
    const { baseURL, companyId } = state;
    const pcs = [];
    const samples = [];
    let sampling = true;
    let phase = 'setup';
    let scaledDownTo = null;
    let timer = null;

    try {
        const start = await machine(server.pid);
        results.atStart = start;
        say(`server pid ${server.pid}: ${start.serverMb} MB; free ${start.freeGb} GB`);
        let pcCount = WANTED_PCS;
        if (start.freeGb !== null && start.freeGb < MIN_FREE_GB + 1) {
            pcCount = Math.min(pcCount, 250);
            say(`free memory ${start.freeGb} GB is low: running ${pcCount} PCs`);
        }

        const ownerSession = await signIn(baseURL, state.users.owner.email);
        const ownerApi = createApiClient({ baseURL, accessToken: ownerSession.accessToken, companyId });
        const people = [{ email: state.users.owner.email, role: 'owner' }, { email: state.users.admin.email, role: 'admin' }, { email: state.users.member.email, role: 'member' }];
        for (let i = people.length; i < PEOPLE; i += 1) {
            const suffix = `load${i}`;
            await inviteMember({ baseURL, ownerApi, companyId, role: 'member', email: emailFor('member', suffix), firstName: 'Load', lastName: `Person${i}` });
            people.push({ email: emailFor('member', suffix), role: 'member' });
        }
        const sessions = [];
        for (const p of people.slice(0, PEOPLE)) sessions.push({ ...p, session: await signIn(baseURL, p.email) });
        say(`${sessions.length} people signed in`);

        timer = setInterval(async () => {
            if (!sampling) return;
            const m = await machine(server.pid);
            samples.push({ at: Date.now() - t0, phase, ...m, connected: pcs.filter((pc) => pc.notes && pc.notes.connected()).length });
            if (m.freeGb !== null && m.freeGb < MIN_FREE_GB && phase === 'load' && !scaledDownTo) {
                scaledDownTo = Math.floor(pcs.length / 2);
                say(`free memory ${m.freeGb} GB under ${MIN_FREE_GB} GB: half of the PCs go away (${scaledDownTo} stay)`);
                pcs.splice(scaledDownTo).forEach((pc) => { pc.gone = true; if (pc.notes) pc.notes.disconnect(); });
            }
        }, 5000);

        const probe = async (label, ms) => {
            const list = [];
            const until = Date.now() + ms;
            while (Date.now() < until) {
                const at = Date.now();
                const res = await ownerApi.get('/api/v2/agents').catch(() => ({ status: 0 }));
                list.push({ ok: res.status === 200, ms: Date.now() - at, status: res.status, label });
                await sleep(PROBE_GAP_MS);
            }
            return list;
        };

        phase = 'before';
        const before = await probe('before', 20000);
        results.before = stats(before);
        say(`before: GET /api/v2/agents ${JSON.stringify(results.before)}`);

        phase = 'register';
        const registered = await inBatches(Array.from({ length: pcCount }, (_, i) => i), async (i) => {
            const person = sessions[i % sessions.length];
            const api = createApi({ secrets: memorySecrets(person.session), workspace: () => baseURL });
            const at = Date.now();
            const pc = await api.registerComputer({ installId: crypto.randomBytes(16).toString('hex'), name: `Sim PC ${i}`, appVersion: '0.4.0' });
            return { i, person: person.role === 'owner' ? 'owner' : person.email, userId: person.session.userId, token: person.session.accessToken, api, ok: pc.outcome === 'ok', id: pc.computer ? String(pc.computer._id) : null, ms: Date.now() - at };
        });
        registered.filter((r) => r.ok).forEach((r) => pcs.push({ ...r, notesSeen: 0, alive: [], polls: [] }));
        results.registered = { ok: pcs.length, failed: registered.length - pcs.length, ...stats(registered.map((r) => ({ ok: r.ok, ms: r.ms }))) };
        say(`registered ${JSON.stringify(results.registered)}`);

        const connectAt = Date.now();
        pcs.forEach((pc) => {
            pc.notes = createLiveNotes({
                io, workspace: () => baseURL, identity: () => ({ companyId, userId: pc.userId }), token: () => pc.token,
                onNote: (kind) => { if (kind === 'run.waiting') { pc.notesSeen += 1; pc.lastNoteAt = Date.now(); } },
            });
            pc.notes.connect();
        });
        await (async () => { const until = Date.now() + 60000; while (Date.now() < until && pcs.filter((pc) => pc.notes.connected()).length < pcs.length) await sleep(250); })();
        results.sockets = { connected: pcs.filter((pc) => pc.notes.connected()).length, of: pcs.length, ms: Date.now() - connectAt };
        say(`sockets ${JSON.stringify(results.sockets)}`);

        const project = await createProject(ownerApi, { name: `Load ${crypto.randomBytes(2).toString('hex')}`, assigneeIds: [ownerSession.userId], createdBy: ownerSession.userId });
        const agentIds = [];
        for (let i = 0; i < BURST_RUNS; i += 1) {
            const made = await ownerApi.post('/api/v2/agents', { name: `Load agent ${i}`, description: 'load', autonomy: 1, projectIds: [String(project._id)], skills: [], allowedActions: ['task.get'], rateLimitPerDay: 50 });
            if (!made.body || !made.body.status) throw new Error(`creating an agent failed (${made.status})`);
            const id = String(made.body.data._id);
            await ownerApi.put(`/api/v2/agents/${id}`, { runsOn: 'computer' });
            agentIds.push(id);
        }
        const tasks = [];
        for (let i = 0; i < BURST_RUNS; i += 1) tasks.push(await createTask(ownerApi, { project, name: `Load task ${i}`, user: state.users.owner, companyOwnerId: ownerSession.userId }));

        phase = 'load';
        const loadEnd = Date.now() + LOAD_MS;
        const loops = pcs.map((pc, n) => (async () => {
            await sleep((n * ALIVE_MS) / pcs.length);
            let nextPoll = Date.now() + ((n * POLL_MS) / pcs.length);
            while (Date.now() < loadEnd && !pc.gone) {
                const at = Date.now();
                const sent = await pc.api.sendAlive(pc.id, '0.4.0');
                pc.alive.push({ ok: sent.outcome === 'ok', ms: Date.now() - at });
                if (Date.now() >= nextPoll) {
                    const pollAt = Date.now();
                    const listed = await pc.api.waitingRuns(pc.id);
                    pc.polls.push({ ok: listed.outcome === 'ok', ms: Date.now() - pollAt });
                    nextPoll += POLL_MS;
                }
                await sleep(Math.max(0, ALIVE_MS - (Date.now() - at)));
            }
        })());

        const duringProbe = probe('during', LOAD_MS - 5000);

        await sleep(LOAD_MS / 2);
        const burstAt = Date.now();
        const given = await Promise.all(agentIds.map((agentId, i) => ownerApi.post('/api/v2/agents/runs', { agentId, taskId: tasks[i]._id, trigger: 'assignment' }).then((res) => ({ ok: Boolean(res.body && res.body.status), id: res.body && res.body.data ? String(res.body.data._id) : null, status: res.status, code: res.body && res.body.code }))));
        const runIds = given.filter((g) => g.ok && g.id).map((g) => g.id);
        const givenMs = Date.now() - burstAt;
        await sleep(1000);
        const ownerPcs = pcs.filter((pc) => pc.person === 'owner' && !pc.gone);
        const takeAt = Date.now();
        const takes = await Promise.all(ownerPcs.flatMap((pc, k) => [runIds[k % runIds.length], runIds[(k + 7) % runIds.length]].filter(Boolean).map(async (runId) => {
            const at = Date.now();
            const taken = await pc.api.takeRun(runId, pc.id);
            return { runId, pc: pc.id, outcome: taken.outcome, code: taken.code, ms: Date.now() - at };
        })));
        const takesMs = Date.now() - takeAt;
        const wonBy = new Map();
        takes.filter((t) => t.outcome === 'ok').forEach((t) => wonBy.set(t.runId, [...(wonBy.get(t.runId) || []), t.pc]));
        const ends = await Promise.all([...wonBy.entries()].map(async ([runId, [pcId]]) => {
            const pc = pcs.find((p) => p.id === pcId);
            const sent = await pc.api.reportState(runId, pcId, { state: 'done', result: 'load test' });
            return sent.outcome === 'ok';
        }));
        const noted = ownerPcs.filter((pc) => pc.notesSeen > 0);
        results.burst = {
            runsGiven: runIds.length, refusedGives: given.filter((g) => !g.ok).map((g) => `${g.status}/${g.code || ''}`).slice(0, 10), givenMs,
            ownerPcs: ownerPcs.length, takeCalls: takes.length, takesMs,
            takeOutcomes: takes.reduce((acc, t) => ({ ...acc, [`${t.outcome}${t.code ? `/${t.code}` : ''}`]: (acc[`${t.outcome}${t.code ? `/${t.code}` : ''}`] || 0) + 1 }), {}),
            take: stats(takes.map((t) => ({ ok: true, ms: t.ms }))),
            runsTaken: wonBy.size, takenTwice: [...wonBy.values()].filter((list) => list.length > 1).length, reportedDone: ends.filter(Boolean).length,
            ownerPcsThatGotRunWaitingNote: noted.length,
            noteDelayMs: stats(noted.map((pc) => ({ ok: true, ms: pc.lastNoteAt - burstAt }))),
        };
        say(`burst ${JSON.stringify(results.burst)}`);

        const during = await duringProbe;
        await Promise.all(loops);
        phase = 'after';
        const alive = pcs.flatMap((pc) => pc.alive);
        const polls = pcs.flatMap((pc) => pc.polls);
        results.during = stats(during);
        results.signsOfLife = { ...stats(alive), perSecond: +(alive.length / (LOAD_MS / 1000)).toFixed(1) };
        results.waitingPolls = { ...stats(polls), perSecond: +(polls.length / (LOAD_MS / 1000)).toFixed(1) };
        results.pcsAtEnd = pcs.length;
        results.scaledDownTo = scaledDownTo;
        results.socketsAtEnd = pcs.filter((pc) => pc.notes.connected()).length;
        say(`during: GET /api/v2/agents ${JSON.stringify(results.during)}`);
        say(`signs of life ${JSON.stringify(results.signsOfLife)}; waiting polls ${JSON.stringify(results.waitingPolls)}`);
        pcs.forEach((pc) => pc.notes.disconnect());
        await sleep(3000);
        phase = 'afterLoad';
        const after = await probe('after', 15000);
        results.after = stats(after);
        say(`after: GET /api/v2/agents ${JSON.stringify(results.after)}`);
    } catch (e) {
        results.error = e.stack;
        say(`ERROR ${e.stack}`);
        process.exitCode = 1;
    } finally {
        sampling = false;
        clearInterval(timer);
        pcs.forEach((pc) => pc.notes && pc.notes.disconnect());
        const byPhase = (p) => samples.filter((s) => s.phase === p);
        const peak = (list, key) => (list.length ? Math.max(...list.map((s) => s[key] || 0)) : null);
        const least = (list, key) => (list.length ? Math.min(...list.map((s) => (s[key] == null ? Infinity : s[key]))) : null);
        results.memory = {
            serverMbBefore: peak(byPhase('before'), 'serverMb'), serverMbPeakDuringLoad: peak(byPhase('load'), 'serverMb'), serverMbAfter: peak(byPhase('afterLoad'), 'serverMb'),
            leastFreeGbDuringLoad: least(byPhase('load'), 'freeGb'), loadScriptRssMb: Math.round(process.memoryUsage().rss / 1048576),
        };
        results.samples = samples;
        say(`memory ${JSON.stringify(results.memory)}`);
        const wanted = [...seenSecrets].filter((s) => typeof s === 'string' && s.length >= 8);
        const leaks = (text) => wanted.some((s) => text.includes(s)) || /eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
        fs.mkdirSync(RESULTS, { recursive: true });
        const stamp = results.at.replace(/[:.]/g, '-');
        const text = JSON.stringify(results, null, 2);
        if (!leaks(text)) fs.writeFileSync(path.join(RESULTS, `load-${stamp}.json`), text);
        if (!leaks(logLines.join('\n'))) fs.writeFileSync(path.join(RESULTS, `load-${stamp}.log`), `${logLines.join('\n')}\n`);
        process.stdout.write(`Report: ${path.join(RESULTS, `load-${stamp}.json`)}\n`);
        const companyIds = await listCompanyIds(mongoUrl).catch(() => []);
        await server.stop({ companyIds });
        setTimeout(() => process.exit(), 2000).unref();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
