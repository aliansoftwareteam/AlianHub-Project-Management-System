/* AlianHub Agents task 139: each agent's description, role and skills reach its own instructions, and helpers get the lessons too. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { aboutLines, lessonLines, leadInstructions } = require('../agents-app/main/claude/instructions');
const team = require('../agents-app/main/claude/team');
const { startJob, jobFiles } = require('../agents-app/main/claude/runner');
const { createJobLoop } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { OUTCOME } = require('../agents-app/main/claude/parser');

const MCP = 'http://localhost:4000/mcp?companyId=c1';
const LEAD = 'ahp_lead_pass_for_the_test_00001';
const WRITER = 'ahp_writer_pass_for_the_test_00001';

const plannerAbout = {
    description: 'Splits each job into parts.',
    role: { name: 'Project Planner', playbook: 'Plan in small steps, each with one owner.' },
    skills: [{ name: 'Job plan', description: 'Splits a job into steps.', instructions: 'List the steps first.' }],
    cut: false,
};
const writerAbout = { description: 'Writes replies in our voice.', role: null, skills: [{ name: 'Brand voice', description: '', instructions: 'Short sentences.' }], cut: true };
const passes = [
    { agentId: 'a-lead', name: 'Planner', role: 'lead', token: LEAD, about: plannerAbout },
    { agentId: 'a-wri', name: 'Writer', role: 'helper', token: WRITER, about: writerAbout },
];

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-instructions-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('an agent\'s own instructions', () => {
    it('say what it is for, how its role works and each skill, in that order', () => {
        expect(aboutLines(plannerAbout).join('\n')).toBe([
            'What you are for, as your owner wrote it in AlianHub:',
            'Splits each job into parts.',
            '',
            'Your role: Project Planner. Work the way its playbook says:',
            'Plan in small steps, each with one owner.',
            '',
            'Your skills. Use the one that fits the work in front of you.',
            '',
            'Skill "Job plan": Splits a job into steps.',
            'List the steps first.',
        ].join('\n'));
    });

    it('say when AlianHub cut them short, and are empty for an agent with nothing to say', () => {
        expect(aboutLines(writerAbout).slice(-1)[0]).toMatch(/cut short to fit/);
        expect(aboutLines(writerAbout)).toContain('Skill "Brand voice"');
        [null, undefined, 'x', {}, { description: '  ', role: { name: 'R', playbook: '' }, skills: [{ name: '' }], cut: true }].forEach((about) => expect(aboutLines(about)).toEqual([]));
        expect(leadInstructions(null)).toBe('');
    });

    it('list the project\'s lessons as rules', () => {
        expect(lessonLines([{ text: ' Sign as the team. ' }, 'Use British spelling.', { text: '' }, null])).toEqual([
            'The person taught these rules for this project. Follow every one of them:', '- Sign as the team.', '- Use British spelling.',
        ]);
        expect(lessonLines([])).toEqual([]);
    });
});

describe('the lead and each helper get their own', () => {
    it('puts the lead\'s in the job\'s system instructions and each helper\'s in its own prompt, with the lessons', () => {
        const planned = team.planTeam({ passes });
        const options = team.teamJobOptions({ team: planned, mcpUrl: MCP, lessons: [{ text: 'Sign as the team.' }] });
        expect(options.instructions).toBe(leadInstructions(plannerAbout));
        const { prompt } = options.agents.writer;
        expect(prompt).toMatch(/^You are "Writer", a helper in an AlianHub team/);
        expect(prompt).toContain('Writes replies in our voice.');
        expect(prompt).toContain('Short sentences.');
        expect(prompt).toContain('- Sign as the team.');
        expect(prompt).not.toContain('Splits each job into parts.');
        expect(prompt.indexOf('Writes replies')).toBeLessThan(prompt.indexOf('Sign as the team'));
        expect(JSON.stringify(options.agents)).not.toContain(WRITER);
    });

    it('gives a helper without a brief or lessons only its helper rules', () => {
        const planned = team.planTeam({ passes: [passes[0], { ...passes[1], about: null }] });
        expect(team.helperPrompt(planned.helpers[0]).split('\n')).toHaveLength(3);
    });
});

describe('the files Claude Code reads its instructions from', () => {
    it('writes the helpers and the lead\'s instructions into a folder of their own, and removes it', () => {
        const files = jobFiles({ tmpDir: dir, agents: { writer: { prompt: 'p' } }, instructions: 'Be brief.' });
        expect(path.dirname(path.dirname(files.agentsFile))).toBe(dir);
        expect(JSON.parse(fs.readFileSync(files.agentsFile, 'utf8'))).toEqual({ writer: { prompt: 'p' } });
        expect(fs.readFileSync(files.instructionsFile, 'utf8')).toBe('Be brief.');
        files.remove();
        expect(fs.existsSync(path.dirname(files.agentsFile))).toBe(false);
    });

    it('writes nothing when there is nothing to say', () => {
        expect(jobFiles({ tmpDir: dir, agents: {}, instructions: '  ' })).toEqual(expect.objectContaining({ agentsFile: null, instructionsFile: null }));
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    const fakeChild = () => {
        const child = new EventEmitter();
        child.stdout = new PassThrough();
        child.stderr = new PassThrough();
        child.stdin = new PassThrough();
        return child;
    };

    it('hands Claude Code the lead\'s instructions as a file, and takes it away when the job ends', async () => {
        const child = fakeChild();
        const spawnImpl = jest.fn(() => child);
        const job = startJob({ bin: 'C:\\claude.exe', cwd: 'D:\\Agents\\job', mcpUrl: MCP, pass: LEAD, prompt: 'Do it.', instructions: 'You plan.', spawnImpl, tmpDir: dir });
        const [, args] = spawnImpl.mock.calls[0];
        const file = args[args.indexOf('--append-system-prompt-file') + 1];
        expect(fs.readFileSync(file, 'utf8')).toBe('You plan.');
        expect(args).not.toContain('You plan.');
        expect(args).not.toContain('--agents');
        child.emit('close', 0, null);
        await job.done;
        expect(fs.existsSync(file)).toBe(false);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('adds no file and no flag for an agent with no instructions, and cleans up when Claude can\'t start', () => {
        const spawnImpl = jest.fn(() => fakeChild());
        startJob({ bin: 'C:\\claude.exe', cwd: 'D:\\Agents\\job', prompt: 'Do it.', spawnImpl, tmpDir: dir });
        expect(spawnImpl.mock.calls[0][1]).not.toContain('--append-system-prompt-file');
        expect(fs.readdirSync(dir)).toEqual([]);
        const broken = () => { throw new Error('no such program'); };
        expect(() => startJob({ bin: 'C:\\claude.exe', cwd: 'D:\\Agents\\job', prompt: 'Do it.', instructions: 'You plan.', spawnImpl: broken, tmpDir: dir })).toThrow('no such program');
        expect(fs.readdirSync(dir)).toEqual([]);
    });
});

describe('a job from AlianHub on this PC', () => {
    const tick = () => new Promise((resolve) => setImmediate(resolve));

    it('starts the lead with its own instructions, again when the job carries on, and each helper with its own and the lessons', async () => {
        const run = { _id: 'r1', status: 'queued', computerId: null, agentName: 'Planner', teamId: 't1', team: { _id: 't1', name: 'Mail' }, note: 'Answer Sam', lessons: [{ text: 'Sign as the team.' }] };
        const api = {
            waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: run.status === 'queued' || (run.status === 'running' && run.computerId === 'pc1') ? [{ ...run }] : [] })),
            takeRun: jest.fn(async () => { run.status = 'running'; run.computerId = 'pc1'; return { outcome: 'ok', code: null, run: { ...run } }; }),
            getPasses: jest.fn(async () => ({ outcome: 'ok', lead: passes[0], passes, left: [], mcpUrl: MCP })),
            reportState: jest.fn(async (id, cid, body) => { if (['done', 'failed'].includes(body.state)) run.status = body.state; return { outcome: 'ok' }; }),
        };
        const started = [];
        const later = [];
        const loop = createJobLoop({
            api, computerId: () => 'pc1', ready: async () => ({ ok: true, bin: 'C:\\claude.exe' }),
            startJob: (options) => {
                let finish;
                const done = new Promise((resolve) => { finish = resolve; });
                started.push({ options, finish });
                options.onEvent({ type: 'session', sessionId: 'sess-1' });
                return { done, stop: async () => { finish({ outcome: OUTCOME.FAILED, sessionId: 'sess-1', stopped: true }); return done; } };
            },
            store: createJobStore({ file: path.join(dir, 'job.json') }), rootFolder: () => path.join(dir, 'Agents'),
            timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: (fn) => { later.push(fn); return later.length; }, clearTimeout: () => {} }, now: () => 1800000000000,
        });
        loop.start();
        await tick();
        await tick();
        const { options } = started[0];
        expect(options.instructions).toContain('Splits each job into parts.');
        expect(options.instructions).toContain('Plan in small steps, each with one owner.');
        expect(options.instructions).toContain('List the steps first.');
        expect(options.prompt).not.toContain('Plan in small steps');
        expect(options.prompt).toContain('- Sign as the team.');
        expect(options.agents.writer.prompt).toContain('Short sentences.');
        expect(options.agents.writer.prompt).toContain('- Sign as the team.');

        await loop.suspend();
        loop.resumed();
        later.splice(0).forEach((fn) => fn());
        await tick();
        await tick();
        expect(started).toHaveLength(2);
        expect(started[1].options).toEqual(expect.objectContaining({ resume: 'sess-1', instructions: options.instructions }));
        expect(started[1].options.agents.writer.prompt).toBe(options.agents.writer.prompt);
        started[1].finish({ outcome: OUTCOME.DONE, sessionId: 'sess-1', text: 'Done.' });
        await tick();
        await tick();
    });
});
