/* AlianHub Agents: how the app starts Claude Code for a job, with the pass only in the child's environment. */
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { startJob, buildArgs, jobEnv, killTree, LEAD_PASS_ENV } = require('../agents-app/main/claude/runner');
const { fenceSettings, toRule, unpacked } = require('../agents-app/main/claude/fence/settings');
const { OUTCOME } = require('../agents-app/main/claude/parser');

const PASS = 'ahp_test_pass_value_1234567890';
const ROOT = 'D:\\Agents\\job-1';

const fakeChild = () => {
    const child = new EventEmitter();
    child.pid = 4242;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    child.written = [];
    child.stdin.on('data', (d) => child.written.push(String(d)));
    child.inputEnded = false;
    child.stdin.on('finish', () => { child.inputEnded = true; });
    child.say = (obj) => child.stdout.write(`${JSON.stringify(obj)}\n`);
    child.exit = (code = 0) => setImmediate(() => child.emit('close', code, null));
    return child;
};

const start = (overrides = {}) => {
    const child = fakeChild();
    const spawnImpl = jest.fn(() => child);
    const kill = jest.fn(async () => child.exit(1));
    const events = [];
    const job = startJob({
        bin: 'C:\\claude.exe', cwd: ROOT, mcpUrl: 'http://localhost:4000/mcp?companyId=c1', pass: PASS, prompt: 'Do the task.',
        baseEnv: { PATH: 'x', AH_PASS_LEAD: 'stale' }, runtime: 'C:\\app\\electron.exe', hookFile: 'C:\\app\\hook.js',
        spawnImpl, kill, onEvent: (e) => events.push(e), ...overrides,
    });
    return { child, spawnImpl, kill, events, job };
};

describe('the command line', () => {
    it('starts Claude Code with these arguments alone, with the pass named but never written', () => {
        const args = buildArgs({ root: ROOT, mcpUrl: 'http://h/mcp', runtime: 'node', hookFile: 'hook.js' });
        expect(args.slice(0, 7)).toEqual(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--forward-subagent-text']);
        expect(args[args.indexOf('--tools') + 1]).toBe('Read,Glob,Grep,Edit,Write,Agent');
        expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk');
        expect(args).toContain('--strict-mcp-config');
        const mcp = JSON.parse(args[args.indexOf('--mcp-config') + 1]);
        expect(mcp.mcpServers.alianhub).toEqual({ type: 'http', url: 'http://h/mcp', headers: { Authorization: `Bearer \${${LEAD_PASS_ENV}}` } });
        expect(args).not.toContain('--resume');
        expect(buildArgs({ root: ROOT, mcpUrl: 'u', resume: 'sess-1', model: 'haiku' }).join(' ')).toMatch(/--model haiku --resume sess-1$/);
    });

    it('carries the folder fence: rules for the folder and the hook', () => {
        const settings = JSON.parse((() => { const a = buildArgs({ root: ROOT, mcpUrl: 'u', runtime: 'C:\\e.exe', hookFile: 'C:\\h.js' }); return a[a.indexOf('--settings') + 1]; })());
        expect(settings.permissions.allow).toEqual(expect.arrayContaining(['Read(//d/Agents/job-1/**)', 'Write(//d/Agents/job-1/**)', 'Agent', 'mcp__alianhub']));
        expect(settings.permissions.deny).toEqual(expect.arrayContaining(['Read(//**/.env)', 'Edit(//**/*.pem)']));
        expect(settings.permissions.defaultMode).toBe('dontAsk');
        expect(fenceSettings({ root: ROOT }).permissions.allow).not.toContain('mcp__alianhub');
    });

    it('starts the hook without a shell, and a hook that fails stops the call', () => {
        const { PreToolUse } = fenceSettings({ root: ROOT, runtime: 'C:\\Program Files\\e.exe', hookFile: 'C:\\App data\\h.js' }).hooks;
        expect(PreToolUse).toEqual([{ matcher: '.*', hooks: [{ type: 'command', command: 'C:\\Program Files\\e.exe', args: ['C:\\App data\\h.js'], timeout: 10, onFailure: 'block' }] }]);
    });

    it('keeps Claude Code itself inside the folder too, without the notes it took about this folder before', () => {
        const settings = fenceSettings({ root: ROOT });
        expect(settings.permissions).toEqual(expect.objectContaining({ additionalDirectories: [ROOT], blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true }));
        expect(settings.autoMemoryEnabled).toBe(false);
    });

    it('finds the hook outside the app archive', () => {
        expect(toRule('/home/x')).toBe('//home/x');
        expect(toRule('D:\\')).toBe('//d');
        expect(unpacked('C:\\App\\resources\\app.asar\\main\\claude\\fence\\hook.js')).toBe('C:\\App\\resources\\app.asar.unpacked\\main\\claude\\fence\\hook.js');
    });

    it('puts the pass only in the environment, and drops stale ones', () => {
        const env = jobEnv({ baseEnv: { AH_PASS_LEAD: 'old', KEEP: '1' }, pass: PASS, root: ROOT });
        expect(env).toEqual(expect.objectContaining({ AH_PASS_LEAD: PASS, AH_FENCE_ROOT: ROOT, ELECTRON_RUN_AS_NODE: '1', KEEP: '1' }));
        expect(jobEnv({ baseEnv: { AH_PASS_LEAD: 'old' }, root: ROOT }).AH_PASS_LEAD).toBeUndefined();
    });
});

describe('a job', () => {
    it('starts claude.exe without a shell, the pass only in its environment, and sends the task on stdin', () => {
        const { spawnImpl, child } = start();
        const [file, args, options] = spawnImpl.mock.calls[0];
        expect(file).toBe('C:\\claude.exe');
        expect(options).toEqual(expect.objectContaining({ cwd: ROOT, shell: false, windowsHide: true, detached: process.platform !== 'win32' }));
        expect(JSON.stringify(args)).not.toContain(PASS);
        expect(options.env.AH_PASS_LEAD).toBe(PASS);
        const first = JSON.parse(child.written.join('').split('\n')[0]);
        expect(first).toEqual(expect.objectContaining({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Do the task.' }] } }));
        expect(child.inputEnded).toBe(false);
    });

    it('sends every message as plain words, so a path or a command in a task or a talk is never opened or run', () => {
        const { child, job } = start({ prompt: 'Sum up @C:/Users/sam/notes.txt' });
        job.say('/help me');
        const sent = child.written.join('').trim().split('\n').map((line) => JSON.parse(line));
        expect(sent.map((m) => [m.message.content[0].text, m.client_composed])).toEqual([['Sum up @C:/Users/sam/notes.txt', true], ['/help me', true]]);
    });

    it('away from Windows, stopping a job also ends the programs it started', async () => {
        const kill = jest.spyOn(process, 'kill').mockImplementation(() => true);
        await killTree(4321, { platform: 'linux' });
        expect(kill.mock.calls).toContainEqual([-4321, 'SIGKILL']);
        kill.mockRestore();
    });

    it('streams events, keeps input open, then closes it at the end and settles once the program exits', async () => {
        const { child, events, job } = start();
        child.say({ type: 'system', subtype: 'init', session_id: 'sess-9', claude_code_version: '2.1.353' });
        child.stdout.write('{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Read","input":{"file_path":"a.txt"}}]},"parent_tool_use_id":null}\n{"type":"res');
        await new Promise((r) => setImmediate(r));
        expect(job.say('Also this.')).toBe(true);
        child.stdout.write('ult","subtype":"success","is_error":false,"result":"All done.","session_id":"sess-9"}\n');
        await new Promise((r) => setImmediate(r));
        expect(child.inputEnded).toBe(true);
        expect(job.sessionId()).toBe('sess-9');
        child.exit(0);
        const end = await job.done;
        expect(end).toEqual(expect.objectContaining({ outcome: OUTCOME.DONE, text: 'All done.', sessionId: 'sess-9', stopped: false }));
        expect(events.map((e) => e.type)).toEqual(['session', 'step', 'end']);
        expect(child.written.join('')).toContain('Also this.');
    });

    it('fails a job whose program exits without an answer', async () => {
        const { child, events, job } = start();
        child.stderr.write('boom');
        child.exit(3);
        const end = await job.done;
        expect(end).toEqual(expect.objectContaining({ outcome: OUTCOME.FAILED, exitCode: 3, noResult: true }));
        expect(events.filter((e) => e.type === 'end')).toHaveLength(1);
    });

    it('stops the whole process tree when asked', async () => {
        const { kill, job } = start();
        const end = await job.stop();
        expect(kill).toHaveBeenCalledWith(4242);
        expect(end.stopped).toBe(true);
    });

    it('sends the stop request for one helper', () => {
        const { child, job } = start();
        job.stopTask('task-7');
        const sent = child.written.join('').trim().split('\n').map((l) => JSON.parse(l));
        expect(sent[1]).toEqual(expect.objectContaining({ type: 'control_request', request: { subtype: 'stop_task', task_id: 'task-7' } }));
    });

    it('refuses to start without what it needs', () => {
        expect(() => startJob({ bin: 'c', cwd: ROOT })).toThrow();
        expect(() => startJob({ bin: 'c', cwd: ROOT, prompt: 'p', mcpUrl: 'u' })).toThrow(/both/);
    });
});
