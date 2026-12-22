/* AlianHub Agents: screens 05 and 18 move only from reported steps, and every word shown comes from locales/en.json. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const TeamView = require('../agents-app/renderer/teamView');
const WaitView = require('../agents-app/renderer/waitView');
const { createParser, KIND } = require('../agents-app/main/claude/parser');
const { createJobLoop } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { probeSteps, probeTeam } = require('../agents-app/main/jobs/fpsProbe');

const FIXTURES = path.join(__dirname, '..', 'agents-app', 'test-fixtures');
const PC = 'pc1';

const lookup = (key) => String(key).split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);
const words = ({ key, params = {} }) => {
    const text = lookup(key);
    if (typeof text !== 'string') throw new Error(`no words for ${key}`);
    return text.replace(/\{(\w+)\}/g, (m, name) => (params[name] === undefined ? m : String(params[name])));
};

const allStrings = (node = strings) => (typeof node === 'string' ? [node] : Object.values(node).flatMap(allStrings));
const fromLocale = (text) => allStrings().some((s) => s === text);

const roster = [{ key: 'lead', name: 'Lead', role: 'lead' }, { key: 'researcher', name: 'Researcher', role: 'helper' }, { key: 'writer', name: 'Writer', role: 'helper' }];
const step = (agent, kind, extra = {}) => ({ type: 'step', agent, kind, ...extra });

describe('screen 05: agents, lines and the step bar', () => {
    it('starts with the lead reading the job and the helpers asleep', () => {
        const team = TeamView.createTeam(roster);
        expect([...team.agents.values()].map((a) => [a.key, a.colour, a.mood, words(a.line)])).toEqual([
            ['lead', 'lead', 'ready', 'Reading the job'], ['researcher', 'researcher', 'asleep', 'Asleep'], ['writer', 'writer', 'asleep', 'Asleep'],
        ]);
    });

    it('turns each kind of step into the mood and line of the PRD table', () => {
        const team = TeamView.createTeam(roster);
        const out = TeamView.applyStep(team, step('lead', KIND.HELPER_STARTS, { helper: 'researcher', text: 'Find what the client means. Then more.' }));
        expect(out.flow).toEqual({ helper: 'researcher', way: 'out' });
        expect(team.agents.get('lead').mood).toBe('talking');
        expect(words(team.agents.get('lead').line)).toBe('Giving Researcher a part');
        expect(words(team.agents.get('researcher').line)).toBe('Find what the client means.');
        const cases = [
            [step('researcher', KIND.READING, { file: 'C:\\Agents\\job\\notes.txt' }), 'reading', 'Reading notes.txt'],
            [step('researcher', KIND.SEARCHING, { text: 'coupon' }), 'searching', 'Looking for coupon'],
            [step('researcher', KIND.WRITING, { file: 'reply.txt' }), 'writing', 'Writing reply.txt'],
            [step('researcher', KIND.WORKING, { text: 'task_get' }), 'checking', 'Working in AlianHub'],
            [step('researcher', KIND.TALKING, { text: 'The shop can already do this.' }), 'talking', '“The shop can already do this.”'],
            [step('researcher', 'asking'), 'asking', 'Waiting for you'],
        ];
        cases.forEach(([s, mood, line]) => {
            TeamView.applyStep(team, s);
            expect([team.agents.get('researcher').mood, words(team.agents.get('researcher').line)]).toEqual([mood, line]);
        });
        expect(words(team.title)).toBe('Your team needs a yes');
        const back = TeamView.applyStep(team, step('researcher', KIND.HELPER_DONE));
        expect(back.flow).toEqual({ helper: 'researcher', way: 'back' });
        expect([team.agents.get('researcher').mood, words(team.agents.get('researcher').line)]).toEqual(['happy', 'Done']);
    });

    it('names the helper at work in the title and lets the lead wait for it', () => {
        const team = TeamView.createTeam(roster);
        TeamView.applyStep(team, step('lead', KIND.HELPER_STARTS, { helper: 'writer', text: 'Write the reply' }));
        TeamView.applyStep(team, step('writer', KIND.WRITING, { file: 'reply.txt' }));
        expect(words(team.title)).toBe('Writer is on it');
        expect(words(team.agents.get('lead').line)).toBe('Waiting for Writer');
    });

    it('changes nothing for a step it does not know', () => {
        const team = TeamView.createTeam(roster);
        const before = JSON.stringify([...team.agents.values()]);
        expect(TeamView.applyStep(team, step('lead', 'somethingNew'))).toBeNull();
        expect(TeamView.applyStep(team, { type: 'session' })).toBeNull();
        expect(JSON.stringify([...team.agents.values()])).toBe(before);
    });

    it('puts everyone to sleep at the plan limit, with the time it is back', () => {
        const team = TeamView.createTeam(roster);
        const at = new Date(2026, 11, 21, 21, 0).getTime();
        TeamView.applyStep(team, step('lead', KIND.ASLEEP, { resetsAt: at }));
        expect([...team.agents.values()].every((a) => a.mood === 'asleep')).toBe(true);
        expect(words(team.agents.get('lead').line)).toBe('Back at 21:00');
    });

    it('fills the step bar in order and ends happy', () => {
        const team = TeamView.createTeam(roster);
        const stages = [];
        [
            step('lead', KIND.HELPER_STARTS, { helper: 'researcher' }), step('researcher', KIND.READING, { file: 'a.txt' }),
            step('lead', KIND.WRITING, { file: 'b.txt' }), step('researcher', KIND.HELPER_DONE), step('lead', 'jobDone'),
        ].forEach((s) => { TeamView.applyStep(team, s); stages.push(TeamView.STAGES[team.stage]); });
        expect(stages).toEqual(['shareOut', 'look', 'write', 'check', 'done']);
        expect([...team.agents.values()].every((a) => a.mood === 'happy')).toBe(true);
        expect(words(team.title)).toBe('Your team is done');
    });

    it('has words for every mood, stage and title it can show', () => {
        TeamView.MOODS.forEach((mood) => expect(lookup(`team.moods.${mood}`)).toEqual(expect.any(String)));
        TeamView.STAGES.forEach((stage) => expect(lookup(`team.stages.${stage}`)).toEqual(expect.any(String)));
        ['onIt', 'working', 'done', 'resting', 'needsYes', 'ready', 'stopped'].forEach((title) => expect(lookup(`team.title.${title}`)).toEqual(expect.any(String)));
    });

    it('plays every recorded job onto the screen with words from the locale only', () => {
        fs.readdirSync(FIXTURES).filter((f) => f.endsWith('.jsonl')).forEach((file) => {
            const parser = createParser();
            const team = TeamView.createTeam([{ key: 'lead', name: 'Lead', role: 'lead' }]);
            fs.readFileSync(path.join(FIXTURES, file), 'utf8').split(/\r?\n/).flatMap((l) => parser.push(l)).forEach((event) => {
                const out = TeamView.applyStep(team, event);
                if (out) out.changed.forEach((key) => words(team.agents.get(key).line));
                words(team.title);
            });
        });
    });

    it('runs a helper\'s dots down the connector from the lead to that helper only', () => {
        const pieces = TeamView.flowSegments(['a', 'b', 'c'], { b: 'out' });
        expect(pieces.lead).toBe('out');
        expect(pieces.helpers).toEqual([
            { up: 'out', down: 'out', elbow: null },
            { up: 'out', down: null, elbow: 'out' },
            { up: null, down: null, elbow: null },
        ]);
        expect(TeamView.flowSegments(['a', 'b'], { a: 'back', b: 'out' }).helpers[0]).toEqual({ up: 'out', down: 'out', elbow: 'back' });
        expect(TeamView.flowSegments(['a'], {})).toEqual({ lead: null, helpers: [{ up: null, down: null, elbow: null }] });
    });

    it('shows every mood as an outline icon the app carries and a short word', () => {
        const { PATHS } = require('../agents-app/renderer/icons');
        TeamView.MOODS.forEach((mood) => {
            const look = TeamView.MOOD_LOOK[mood];
            expect(PATHS[look.icon]).toEqual(expect.any(Array));
            expect(['ready', 'work', 'ask', 'rest', 'done']).toContain(look.tone);
            expect(lookup(`team.moods.${mood}`)).toMatch(/^[A-Z]/);
        });
        expect(TeamView.initialOf('  ravi')).toBe('R');
        expect(TeamView.initialOf('')).toBe('?');
        Object.values(WaitView.KINDS).forEach((kind) => expect(PATHS[kind.icon]).toEqual(expect.any(Array)));
    });

    it('plays a recorded job for six agents in the frame-rate probe', () => {
        const steps = probeSteps();
        const keys = new Set(steps.map((s) => s.agent));
        expect(probeTeam().roster).toHaveLength(6);
        expect([...keys].sort()).toEqual(['checker', 'editor', 'lead', 'planner', 'researcher', 'writer']);
    });
});

describe('screen 18: when work has to wait', () => {
    const connected = (jobs, extra = {}) => ({ phase: 'connected', setupDone: true, folder: { ok: true }, jobs: { phase: 'idle', ...jobs }, ...extra });

    it('tells every reason apart, with its own words and one button', () => {
        const at = new Date(2026, 11, 21, 21, 0).getTime();
        const cases = [
            [connected({ phase: 'resting', restReason: 'plan_limit', restingUntil: at }), 'plan_limit', 'Claude needs a break until 21:00', 'See what’s waiting'],
            [connected({ phase: 'resting', restReason: 'plan_limit', restingUntil: null }), 'plan_limit', 'Claude needs a break', 'See what’s waiting'],
            [connected({ trouble: 'offline' }), 'offline', 'No internet', 'Try again'],
            [connected({ trouble: 'server_down' }), 'server_down', 'AlianHub can’t be reached', 'Try again'],
            [connected({ wokeAt: at }), 'asleep', 'This computer was asleep', 'Carry on now'],
            [connected({ phase: 'resting', restReason: 'claude_signed_out' }), 'claude_signed_out', 'You’re signed out of Claude', 'Sign in to Claude'],
            [connected({ phase: 'resting', restReason: 'folder_missing' }), 'folder_missing', 'The folder is missing', 'Choose it again'],
            [{ phase: 'signedOut', setupDone: true, error: { key: 'errors.signedOut' }, jobs: {} }, 'signed_out', 'You’re signed out of AlianHub', 'Sign in again'],
        ];
        const actions = new Set();
        cases.forEach(([state, reason, title, button]) => {
            const wait = WaitView.waitFor(state);
            expect([wait.reason, words(wait.title), words(wait.button)]).toEqual([reason, title, button]);
            expect(fromLocale(lookup(wait.body.key))).toBe(true);
            actions.add(wait.action);
        });
        expect(actions.size).toBe(6);
        expect(words(WaitView.waitFor(cases[0][0]).body)).toMatch(/carries on by itself at 21:00/);
    });

    it('shows nothing when all is well or the team is only paused', () => {
        expect(WaitView.waitFor(connected({ phase: 'working' }))).toBeNull();
        expect(WaitView.waitFor(connected({ phase: 'resting', restReason: 'paused', paused: true }))).toBeNull();
        expect(WaitView.waitFor({ phase: 'signedOut', setupDone: false, error: { key: 'errors.signedOut' } })).toBeNull();
    });
});

describe('a job that cannot go on (14.3)', () => {
    let dir;
    beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-shapes-')); });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    /* Claude Code stand-in that prints a recorded job through the real parser, or only says something on stderr. */
    const replaying = ({ file, stderr }) => (options) => {
        const parser = createParser();
        const lines = file ? fs.readFileSync(path.join(FIXTURES, file), 'utf8').split(/\r?\n/) : [];
        const events = lines.flatMap((l) => parser.push(l));
        const done = new Promise((resolve) => setImmediate(() => {
            events.forEach((e) => options.onEvent(e));
            resolve({ ...(parser.ended() || parser.finish({ code: 1, stderr })), stopped: false });
        }));
        return { done, stop: async () => done };
    };

    const SHAPES = [
        ...fs.readdirSync(FIXTURES).filter((f) => f.endsWith('.jsonl')).map((file) => ({ file })),
        { stderr: 'Error: spawn EPERM\n    at ChildProcess.spawn (node:internal/child_process:420:11)' },
        { stderr: 'getaddrinfo ENOTFOUND api.anthropic.com' },
        { stderr: 'OAuth token has expired. Please run /login' },
        { stderr: '' },
    ];

    it('shows only words from the locale, never what Claude Code printed', async () => {
        for (const shape of SHAPES) {
            const reported = [];
            const api = {
                waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: reported.length ? [] : [{ _id: 'r1', status: 'queued', computerId: null, agentName: 'Writer' }] })),
                takeRun: jest.fn(async () => ({ outcome: 'ok', code: null })),
                getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { token: 'ahp_x', role: 'lead' }, passes: [], left: [], mcpUrl: 'http://localhost/mcp' })),
                reportState: jest.fn(async (id, cid, body) => { reported.push(body); return { outcome: 'ok' }; }),
            };
            const loop = createJobLoop({
                api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude' }), startJob: replaying(shape),
                store: createJobStore({ file: path.join(dir, `${reported.length}-job.json`) }), rootFolder: () => path.join(dir, 'Agents'),
                timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} }, now: () => 1800000000000,
            });
            await loop.start();
            await new Promise((r) => setImmediate(r));
            await new Promise((r) => setImmediate(r));
            const end = reported.find((r) => r.state !== 'working');
            const status = loop.status();
            const shown = [];
            if (end.state === 'failed') {
                expect(fromLocale(end.reason)).toBe(true);
                shown.push(words({ key: 'jobs.failedTitle', params: { reason: status.lastEnd.reason } }));
            }
            const wait = WaitView.waitFor({ phase: 'connected', setupDone: true, folder: { ok: true }, jobs: status });
            if (end.state === 'resting') {
                expect(wait).not.toBeNull();
                shown.push(words(wait.title), words(wait.body), words(wait.button));
            }
            const raw = shape.file ? fs.readFileSync(path.join(FIXTURES, shape.file), 'utf8') : shape.stderr;
            const printed = [...raw.matchAll(/"result":"([^"]{6,})"/g)].map((m) => m[1]).concat(shape.stderr ? [shape.stderr.split('\n')[0]] : []).filter(Boolean);
            shown.forEach((text) => printed.forEach((p) => expect(text).not.toContain(p)));
            if (end.state === 'done') expect(end.result).toEqual(expect.any(String));
        }
    });
});
