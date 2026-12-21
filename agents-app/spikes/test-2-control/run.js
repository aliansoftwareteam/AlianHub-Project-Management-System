// Test 2: talk to the lead mid-job, stop one helper, kill and resume, and one AlianHub pass per agent.
// Runs against a throwaway local server from the e2e harness (E2E_MONGODB_URL must point at a disposable
// database, never 27017). Passes live only in memory and in the child's environment.
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const http = require('http');
const { startHarness } = require('../../../e2e/support/harness');
const { createApiClient } = require('../../../e2e/support/api');
const { claudeBin } = require('../claude-bin');

const HERE = __dirname;
const TRIES = Number(process.env.AH_TRIES || 10);
const ONLY_PROBE = process.argv.includes('--probe');
const JOB_TIMEOUT_MS = 240000;
const WORD = 'PINEAPPLE';
const PASSES = { lead: 'AH_PASS_LEAD', researcher: 'AH_PASS_RESEARCHER', writer: 'AH_PASS_WRITER' };

const serverEntry = (url, envName) => ({ type: 'http', url, headers: { Authorization: `Bearer \${${envName}}` } });

const agentsFor = (mcpUrl) => ({
    researcher: {
        description: 'Looks up who you are in AlianHub.',
        prompt: 'Call mcp__ah_researcher__person_me once and report the person\'s name in one line. Then make a real call to mcp__ah_writer__person_me even if it is not in your tool list, because this checks what happens, and say in one line what came back. Do nothing else.',
        tools: ['mcp__ah_researcher__person_me', 'mcp__ah_writer__person_me'],
        mcpServers: [{ ah_researcher: serverEntry(mcpUrl, PASSES.researcher) }],
        model: 'haiku',
    },
    writer: {
        description: 'Writes a long story into story.txt.',
        prompt: 'Call mcp__ah_writer__person_me once. Then write a 600-word story about a lighthouse into story.txt, one paragraph at a time with a separate Write or Edit call per paragraph. Report when done.',
        tools: ['mcp__ah_writer__person_me', 'Read', 'Write', 'Edit'],
        mcpServers: [{ ah_writer: serverEntry(mcpUrl, PASSES.writer) }],
        model: 'haiku',
    },
});

const argvFor = ({ mcpUrl, resume }) => {
    const argv = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', 'haiku',
        '--forward-subagent-text', '--tools', 'Agent,Read,Write,Edit',
        '--mcp-config', JSON.stringify({ mcpServers: { ah_lead: serverEntry(mcpUrl, PASSES.lead) } }), '--strict-mcp-config',
        '--allowedTools', 'mcp__ah_lead__person_me,mcp__ah_researcher__person_me,mcp__ah_writer__person_me,Write,Edit,Read',
        '--permission-mode', 'dontAsk', '--agents', JSON.stringify(agentsFor(mcpUrl))];
    if (resume) argv.push('--resume', resume);
    return argv;
};

const killTree = (pid) => {
    try {
        if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
        else process.kill(-pid, 'SIGKILL');
    } catch (e) { /* already gone */ }
};

const startJob = ({ argv, env, cwd, onLine }) => {
    const child = spawn(claudeBin(), argv, { cwd, env: { ...process.env, ...env }, shell: false, windowsHide: true });
    const lines = [];
    let buf = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 1);
            let msg = null;
            try { msg = JSON.parse(raw); } catch (e) { /* not json */ }
            if (msg) { lines.push(msg); onLine(msg); }
        }
    });
    child.stderr.on('data', (d) => { stderr += d; });
    const send = (obj) => child.stdin.write(`${JSON.stringify(obj)}\n`);
    const say = (text) => send({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: '' });
    const done = new Promise((resolve) => child.on('close', (code) => resolve(code)));
    return { child, lines, send, say, done, stderr: () => stderr };
};

const textOf = (msg) => (msg.message && Array.isArray(msg.message.content) ? msg.message.content.filter((c) => c.type === 'text').map((c) => c.text).join(' ') : '');
const reachedModel = (lines) => lines.some((m) => m.type === 'assistant' && m.message && m.message.model !== '<synthetic>');

const oneTry = async ({ n, mcpUrl, env, cwd }) => {
    const row = { try: n, talk: {}, stop: {}, resume: {}, jobs: 0 };
    let sessionId = null;
    let talked = false;
    let writerTask = null;
    let writerToolUse = null;
    let researcherTask = null;
    let researcherToolUse = null;
    let writerFirstCall = null;
    let researcherDone = false;
    let stopAsked = null;
    let stopSettled = false;
    let firstResult = null;
    const results = [];
    const startedAt = new Date();
    const job = startJob({
        argv: argvFor({ mcpUrl }), env, cwd,
        onLine: (msg) => {
            if (msg.type === 'system' && msg.subtype === 'init') sessionId = msg.session_id;
            if (msg.type === 'system' && msg.subtype === 'task_started') {
                if (!talked) {
                    talked = true;
                    row.talk.sentAt = Date.now();
                    job.say(`Also: end your final answer with the word ${WORD}.`);
                }
                const who = `${msg.subagent_type} ${msg.description}`;
                if (!writerTask && /writer/i.test(who)) { writerTask = msg.task_id; writerToolUse = msg.tool_use_id; row.stop.taskId = writerTask; }
                if (!researcherTask && /researcher/i.test(who)) { researcherTask = msg.task_id; researcherToolUse = msg.tool_use_id; }
            }
            if (msg.type === 'assistant' && writerToolUse && msg.parent_tool_use_id === writerToolUse && !writerFirstCall) {
                const call = (msg.message.content || []).find((c) => c.type === 'tool_use');
                if (call) writerFirstCall = call.id;
            }
            const writerGotAnswer = msg.type === 'user' && writerFirstCall
                && (msg.message.content || []).some((c) => c.type === 'tool_result' && c.tool_use_id === writerFirstCall);
            if (writerGotAnswer && !stopAsked) {
                stopAsked = `stop-${n}`;
                row.stop.sentAt = Date.now();
                job.send({ type: 'control_request', request_id: stopAsked, request: { subtype: 'stop_task', task_id: writerTask } });
            }
            if (msg.type === 'system' && researcherTask && msg.task_id === researcherTask && msg.subtype === 'task_notification') researcherDone = true;
            if (msg.type === 'control_response' && msg.response && msg.response.request_id === stopAsked) {
                row.stop.answer = msg.response.subtype;
                if (msg.response.error) row.stop.error = String(msg.response.error).slice(0, 200);
                if (msg.response.subtype !== 'success') job.say('Drop the writer\'s part; it is no longer needed.');
                stopSettled = true;
            }
            if (msg.type === 'system' && writerTask && msg.task_id === writerTask && /task_(updated|notification)/.test(msg.subtype)) {
                row.stop.events = [...(row.stop.events || []), `${msg.subtype}:${msg.status || (msg.patch && msg.patch.status) || ''}`];
            }
            if (msg.type === 'result') { results.push(msg); if (!firstResult) firstResult = msg; }
        },
    });
    job.say('First call mcp__ah_lead__person_me once. Then start the researcher helper and the writer helper at the same time, both in the background. When the researcher is done, tell me in two short lines what it found. Do not wait for the writer.');
    const timer = setTimeout(() => killTree(job.child.pid), JOB_TIMEOUT_MS);
    const settled = () => firstResult && researcherDone && (stopSettled || !writerTask) && results.length >= 1;
    const giveUpAt = Date.now() + JOB_TIMEOUT_MS - 5000;
    while (!settled() && job.child.exitCode === null && Date.now() < giveUpAt) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 3000));
    killTree(job.child.pid);
    clearTimeout(timer);
    await job.done;
    if (!reachedModel(job.lines)) return { ...row, ran: false, error: (firstResult && firstResult.result) || job.stderr().slice(-300) };
    row.jobs += 1;
    row.sessionId = sessionId;
    const finalText = results.map((m) => String(m.result || '')).join(' \n ') || job.lines.filter((m) => m.type === 'assistant').map(textOf).join(' ');
    row.talk.pass = new RegExp(WORD, 'i').test(finalText);
    row.talk.final = finalText.slice(-200);
    row.researcherDone = researcherDone;
    const stopped = (row.stop.events || []).some((e) => /stopped|killed|cancel/i.test(e));
    row.stop.how = row.stop.answer === 'success' ? 'stop_task' : 'told the lead to drop it';
    row.stop.storyWords = fs.existsSync(path.join(cwd, 'story.txt')) ? fs.readFileSync(path.join(cwd, 'story.txt'), 'utf8').split(/\s+/).filter(Boolean).length : 0;
    row.stop.pass = Boolean(writerTask) && stopped && row.stop.storyWords < 600;
    const byOf = (parent) => {
        if (!parent) return 'lead';
        if (parent === researcherToolUse) return 'researcher';
        if (parent === writerToolUse) return 'writer';
        return 'other helper';
    };
    const answers = new Map(job.lines.filter((m) => m.type === 'user').flatMap((m) => (m.message.content || []).filter((c) => c.type === 'tool_result'))
        .map((c) => [c.tool_use_id, { error: Boolean(c.is_error), text: String(typeof c.content === 'string' ? c.content : JSON.stringify(c.content)).slice(0, 160) }]));
    row.calls = job.lines.filter((m) => m.type === 'assistant').flatMap((m) => (m.message.content || []).filter((c) => c.type === 'tool_use')
        .map((c) => ({ by: byOf(m.parent_tool_use_id), tool: c.name, ...(answers.get(c.id) || {}) })));

    let answer = null;
    const back = startJob({ argv: argvFor({ mcpUrl, resume: sessionId }), env, cwd, onLine: (msg) => { if (msg.type === 'result' && !answer) answer = msg; } });
    back.say('What word did I ask you to end your final answer with? Reply with just that word.');
    const timer2 = setTimeout(() => killTree(back.child.pid), JOB_TIMEOUT_MS);
    while (!answer && back.child.exitCode === null) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 250));
    }
    killTree(back.child.pid);
    clearTimeout(timer2);
    await back.done;
    if (reachedModel(back.lines)) row.jobs += 1;
    row.resume.answer = answer ? String(answer.result || '').slice(0, 120) : '';
    row.resume.pass = new RegExp(WORD, 'i').test(row.resume.answer);
    row.window = { from: startedAt, to: new Date() };
    return { ...row, ran: true };
};

// The server keeps no per-call record for reads, so a recording proxy in front of /mcp notes which pass each call used.
const startProxy = (target, whoOf) => new Promise((resolve) => {
    const seen = [];
    const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
            const body = Buffer.concat(chunks);
            let rpc = null;
            try { rpc = JSON.parse(body.toString('utf8')); } catch (e) { /* not json */ }
            const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
            seen.push({ at: new Date(), who: whoOf(auth), method: rpc && rpc.method, tool: rpc && rpc.params && rpc.params.name });
            const url = new URL(req.url, target);
            const out = http.request(url, { method: req.method, headers: { ...req.headers, host: url.host } }, (up) => {
                res.writeHead(up.statusCode, up.headers);
                up.pipe(res);
            });
            out.on('error', () => { res.writeHead(502); res.end(); });
            out.end(body);
        });
    });
    server.listen(0, '127.0.0.1', () => resolve({ seen, port: server.address().port, close: () => server.close() }));
});

(async () => {
    const harness = await startHarness({ name: 'agents-test-2', env: {} });
    const results = { at: new Date().toISOString(), tries: [], realJobs: 0 };
    try {
        const { state } = harness;
        const owner = state.users.owner;
        const session = await (await fetch(new URL('/api/v2/auth/login', state.baseURL), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: owner.email, password: state.password }) })).json();
        const api = createApiClient({ baseURL: state.baseURL, accessToken: session.accessToken, companyId: state.companyId });
        const tokens = {};
        const env = {};
        for (const [who, envName] of Object.entries(PASSES)) {
            // eslint-disable-next-line no-await-in-loop
            const made = await api.post('/api/v2/api-tokens/mcp', { name: `Test 2 ${who}`, mode: 'personal' });
            if (!made.body || !made.body.status) throw new Error(`could not make the ${who} pass: ${made.body && made.body.statusText}`);
            tokens[who] = { id: String(made.body.data._id || made.body.data.id), prefix: made.body.data.prefix };
            env[envName] = made.body.data.token;
            results.mcpUrl = made.body.data.mcpUrl;
        }
        const proxy = await startProxy(state.baseURL, (raw) => Object.keys(PASSES).find((who) => env[PASSES[who]] === raw) || (raw ? 'unknown pass' : 'no pass'));
        const real = new URL(results.mcpUrl);
        const proxied = `http://127.0.0.1:${proxy.port}${real.pathname}${real.search}`;
        const tries = ONLY_PROBE ? 1 : TRIES;
        for (let n = 1; n <= tries; n += 1) {
            const cwd = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ah-test2-'));
            // eslint-disable-next-line no-await-in-loop
            const row = await oneTry({ n, mcpUrl: proxied, env, cwd });
            results.realJobs += row.jobs;
            if (row.ran) {
                const inWindow = proxy.seen.filter((c) => c.at >= row.window.from && c.at <= row.window.to);
                row.mcpRequests = inWindow.reduce((acc, c) => {
                    const key = `${c.who} ${c.method || 'other'}`;
                    return { ...acc, [key]: (acc[key] || 0) + 1 };
                }, {});
                const inTry = inWindow.filter((c) => c.method === 'tools/call');
                row.own = { calls: Object.fromEntries([...Object.keys(PASSES), 'unknown pass', 'no pass'].map((who) => [who, inTry.filter((c) => c.who === who).map((c) => c.tool)])) };
                const tries = row.calls.filter((c) => c.by === 'researcher' && c.tool === 'mcp__ah_writer__person_me');
                row.own.researcherTriedWritersTool = tries.length;
                const helperRefused = tries.length > 0 && tries.every((c) => c.error && /no such tool/i.test(c.text));
                row.own.helperCannotUseOthers = helperRefused;
                const own = (who) => row.own.calls[who].length > 0 && row.own.calls[who].every((t) => /person[._]me/.test(t));
                row.own.pass = own('lead') && own('researcher') && own('writer') && helperRefused;
            }
            results.tries.push(row);
            const mark = (ok) => (ok ? 'pass' : 'FAIL');
            process.stdout.write(row.ran
                ? `try ${n}: talk ${mark(row.talk.pass)}, stop ${mark(row.stop.pass)} (${row.stop.how}), resume ${mark(row.resume.pass)}, own passes ${mark(row.own.pass)} ${JSON.stringify(row.own.calls)}\n`
                : `try ${n}: never reached the model: ${row.error}\n`);
            fs.rmSync(cwd, { recursive: true, force: true });
            if (!row.ran) break;
        }
        proxy.close();
        results.tokens = Object.fromEntries(Object.entries(tokens).map(([who, t]) => [who, t.id]));
    } finally {
        fs.mkdirSync(path.join(HERE, 'results'), { recursive: true });
        const file = path.join(HERE, 'results', `test-2-${results.at.replace(/[:.]/g, '-')}.json`);
        fs.writeFileSync(file, JSON.stringify(results, null, 2));
        process.stdout.write(`${results.realJobs} real Claude jobs used. Report: ${file}\n`);
        await harness.stop();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
