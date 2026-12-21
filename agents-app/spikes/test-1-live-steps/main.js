// Test 1: every step Claude Code writes must be on screen within 500 ms. Run from agents-app/:
//   npx electron spikes/test-1-live-steps
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { app, BrowserWindow, ipcMain } = require('electron');
const { claudeBin } = require('../claude-bin');

const JOBS = Number(process.env.AH_JOBS || 3);
const JOB_TIMEOUT_MS = 240000;
const now = () => performance.timeOrigin + performance.now();

const AGENTS = {
    scout: { description: 'Reads files and reports what is in them.', prompt: 'Read every .txt file in the folder and report one line per file.', tools: ['Read', 'Glob', 'Grep'], model: 'haiku' },
    scribe: { description: 'Writes a short summary file.', prompt: 'Write summary.txt with three short lines about the notes you are given.', tools: ['Write', 'Edit', 'Read'], model: 'haiku' },
};
const PROMPT = 'Ask the scout helper to read the notes in this folder, then ask the scribe helper to write summary.txt from what the scout found. Answer in one line.';

const sampleFolder = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-test1-'));
    ['apples', 'boats', 'clocks'].forEach((name, i) => fs.writeFileSync(path.join(dir, `${name}.txt`), `Note ${i + 1} about ${name}.\n`));
    return dir;
};

const kindOf = (msg) => {
    if (msg.type === 'assistant') {
        const parts = msg.message.content || [];
        const tool = parts.find((c) => c.type === 'tool_use');
        if (tool) {
            if (tool.name === 'Agent' || tool.name === 'Task') return 'helper starts';
            if (tool.name === 'Read') return 'read';
            if (tool.name === 'Glob' || tool.name === 'Grep') return 'search';
            if (tool.name === 'Write' || tool.name === 'Edit') return 'write';
            return `tool ${tool.name}`;
        }
        if (parts.some((c) => c.type === 'text')) return 'text';
    }
    if (msg.type === 'user' && (msg.message.content || []).some((c) => c.type === 'tool_result')) return msg.parent_tool_use_id ? 'tool result' : 'helper ends or tool result';
    if (msg.type === 'system') return `system ${msg.subtype || ''}`.trim();
    if (msg.type === 'result') return 'job ends';
    return `other ${msg.type}`;
};

const runJob = (win, n) => new Promise((resolve) => {
    const cwd = sampleFolder();
    const helperOf = {};
    const argv = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', 'haiku',
        '--forward-subagent-text', '--agents', JSON.stringify(AGENTS), '--tools', 'Read,Glob,Grep,Edit,Write,Agent',
        '--allowedTools', 'Read,Glob,Grep,Edit,Write,Agent', '--strict-mcp-config', '--permission-mode', 'dontAsk', '--no-session-persistence'];
    const child = spawn(claudeBin(), argv, { cwd, shell: false, windowsHide: true });
    const job = { n, steps: 0, reachedModel: false, result: null };
    let buf = '';
    child.stdout.on('data', (d) => {
        const receivedAt = now();
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 1);
            let msg;
            try { msg = JSON.parse(raw); } catch (e) { continue; }
            if (msg.type === 'assistant') {
                if (msg.message.model !== '<synthetic>') job.reachedModel = true;
                (msg.message.content || []).filter((c) => c.type === 'tool_use' && (c.name === 'Agent' || c.name === 'Task'))
                    .forEach((c) => { helperOf[c.id] = (c.input && c.input.subagent_type) || 'helper'; });
            }
            const agent = msg.parent_tool_use_id ? (helperOf[msg.parent_tool_use_id] || 'helper') : 'lead';
            job.steps += 1;
            win.webContents.send('step', { job: n, id: `${n}-${job.steps}`, agent, kind: kindOf(msg), receivedAt });
            if (msg.type === 'result') { job.result = String(msg.result || '').slice(0, 200); child.stdin.end(); }
        }
    });
    child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: PROMPT }] }, parent_tool_use_id: null, session_id: '' })}\n`);
    const timer = setTimeout(() => { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F']); } catch (e) { /* gone */ } }, JOB_TIMEOUT_MS);
    child.on('close', () => { clearTimeout(timer); fs.rmSync(cwd, { recursive: true, force: true }); resolve(job); });
});

// Windows reports a covered or unfocused window as hidden and Chromium then stops frame callbacks, which would
// leave steps unmeasured; the real app keeps painting, so this window must too.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];

app.whenReady().then(async () => {
    const delays = [];
    ipcMain.on('painted', (e, { id, kind, agent, receivedAt, paintedAt }) => delays.push({ id, kind, agent, ms: paintedAt - receivedAt }));
    const win = new BrowserWindow({ width: 900, height: 700, show: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    await win.loadFile(path.join(__dirname, 'index.html'));
    const jobs = [];
    for (let n = 1; n <= JOBS; n += 1) {
        // eslint-disable-next-line no-await-in-loop
        const job = await runJob(win, n);
        jobs.push(job);
        if (!job.reachedModel) break;
    }
    await new Promise((r) => setTimeout(r, 1000));
    const ms = delays.map((d) => d.ms).sort((a, b) => a - b);
    const report = {
        at: new Date().toISOString(), electron: process.versions.electron, realJobs: jobs.filter((j) => j.reachedModel).length, jobs,
        steps: ms.length, medianMs: ms.length ? quantile(ms, 0.5) : null, p95Ms: ms.length ? quantile(ms, 0.95) : null, maxMs: ms.length ? ms[ms.length - 1] : null,
        sent: jobs.reduce((sum, j) => sum + j.steps, 0), unpainted: jobs.reduce((sum, j) => sum + j.steps, 0) - ms.length,
        over500: delays.filter((d) => d.ms >= 500), byKind: [...new Set(delays.map((d) => d.kind))], byAgent: [...new Set(delays.map((d) => d.agent))],
    };
    report.pass = report.realJobs === JOBS && ms.length > 0 && report.unpainted === 0 && report.over500.length === 0;
    const dir = path.join(__dirname, 'results');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `test-1-${report.at.replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ ...report, delays }, null, 2));
    process.stdout.write(`${report.pass ? 'PASS' : 'FAIL'}: ${report.steps} of ${report.sent} steps painted over ${report.realJobs} jobs, median ${report.medianMs?.toFixed(1)} ms, p95 ${report.p95Ms?.toFixed(1)} ms, max ${report.maxMs?.toFixed(1)} ms\nReport: ${file}\n`);
    app.quit();
});
