/* AlianHub Agents task 138: one conversation per team, kept for 30 days, and given to the next job so the team remembers. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { createConversations, KEEP_DAYS, ENTRIES_KEPT, TALKS_KEPT, TEXT_KEPT } = require('../agents-app/main/jobs/conversations');
const { createTalk, MEMORY_TURNS, MEMORY_TURN_MAX, MEMORY_MAX } = require('../agents-app/main/jobs/talk');
const { createJobLoop, promptFor } = require('../agents-app/main/jobs/jobLoop');
const { createJobStore } = require('../agents-app/main/jobs/jobStore');
const { helperAgents, planTeam } = require('../agents-app/main/claude/team');
const { promptFor: freePromptFor } = require('../agents-app/main/jobs/freeTalk');
const { KIND, OUTCOME } = require('../agents-app/main/claude/parser');

const DAY = 24 * 60 * 60 * 1000;
const T0 = 1800000000000;
const PC = 'pc1';
const TEAM = '6f00000000000000000000b1';
const OTHER_TEAM = '6f00000000000000000000b2';
const MAYA = '6f00000000000000000000a1';
const RAVI = '6f00000000000000000000a2';
const ROSTER = [{ key: 'lead', agentId: MAYA, name: 'Maya', role: 'lead' }, { key: 'ravi', agentId: RAVI, name: 'Ravi', role: 'helper' }];
const INTRODUCE = "Hi, I'm Maya, the lead of the Website team.\n\n**What I can do for you in AlianHub:**\n- Read tasks and docs\n- Create tasks";

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-talk-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const talkFile = () => path.join(dir, 'talk.json');

/* The job loop as the talk panel sees it: no job, or one job of the team running. */
const fakeJobs = () => {
    const jobs = {
        state: { phase: 'idle', runId: null, team: null, paused: false },
        start(runId, note) { jobs.state = { phase: 'working', runId, paused: false, team: { runId, teamId: TEAM, teamName: 'Website', note, taskName: null, roster: ROSTER } }; },
        end() { jobs.state = { phase: 'idle', runId: null, team: null, paused: false }; },
        status: () => ({ ...jobs.state }),
        steps: () => ({ steps: [] }),
        say: jest.fn(() => Boolean(jobs.state.runId)),
        runningId: () => jobs.state.runId,
        paused: () => false,
    };
    return jobs;
};

const makeTalk = ({ conversations, jobs = fakeJobs(), clock = { now: T0 } } = {}) => {
    let next = 0;
    const given = [];
    const giveTeamJob = jest.fn(async (teamId, text) => {
        next += 1;
        const run = { _id: `run-${next}`, teamId, note: text };
        given.push(run);
        return { outcome: 'ok', data: { run, deduplicated: false } };
    });
    const onChange = jest.fn();
    const talk = createTalk({ jobs, api: { postTalk: jest.fn(async () => ({ outcome: 'ok' })) }, giveTeamJob, conversations, now: () => clock.now, onChange });
    return { talk, jobs, given, giveTeamJob, onChange, clock };
};

const say = (talk, text, runId) => talk.step({ type: 'step', agent: 'lead', kind: KIND.TALKING, text }, runId);

describe('the kept conversations', () => {
    it('keeps each team\'s talk in a file and reads it back after a restart', () => {
        const first = createConversations({ file: talkFile(), now: () => T0, delay: 10 });
        first.add(TEAM, { id: '1', at: T0, from: 'person', text: 'Hi' });
        first.add(OTHER_TEAM, { id: '2', at: T0, from: 'person', text: 'Hello' });
        first.flush();
        const again = createConversations({ file: talkFile(), now: () => T0 + DAY });
        expect(again.entries(TEAM).map((e) => e.text)).toEqual(['Hi']);
        expect(again.entries(OTHER_TEAM).map((e) => e.text)).toEqual(['Hello']);
        expect(fs.readdirSync(dir)).toEqual(['talk.json']);
    });

    it('writes a burst of changes once, after a short wait', async () => {
        const writes = [];
        const quiet = { ...fs, writeFileSync: (file, body, how) => { writes.push(file); return fs.writeFileSync(file, body, how); } };
        const store = createConversations({ file: talkFile(), fs: quiet, now: () => T0, delay: 20 });
        for (let i = 0; i < 25; i += 1) store.add(TEAM, { id: String(i), at: T0, from: 'agent', text: `step ${i}` });
        expect(writes).toHaveLength(0);
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(writes).toHaveLength(1);
        expect(createConversations({ file: talkFile(), now: () => T0 }).entries(TEAM)).toHaveLength(25);
    });

    it('drops what is older than 30 days, when it starts and when it tidies up', () => {
        const clock = { now: T0 };
        const store = createConversations({ file: talkFile(), now: () => clock.now });
        store.add(TEAM, { id: 'old', at: T0 - (KEEP_DAYS + 1) * DAY, from: 'person', text: 'Long ago' });
        store.add(TEAM, { id: 'new', at: T0 - DAY, from: 'person', text: 'Yesterday' });
        store.add(OTHER_TEAM, { id: 'gone', at: T0 - (KEEP_DAYS + 2) * DAY, from: 'person', text: 'Only old' });
        store.flush();
        const later = createConversations({ file: talkFile(), now: () => clock.now });
        expect(later.entries(TEAM).map((e) => e.id)).toEqual(['new']);
        expect(later.keys()).toEqual([TEAM]);

        clock.now = T0 + KEEP_DAYS * DAY;
        expect(later.prune()).toEqual([TEAM]);
        expect(later.entries(TEAM)).toEqual([]);
        later.flush();
        expect(createConversations({ file: talkFile(), now: () => clock.now }).keys()).toEqual([]);
    });

    it('keeps the newest entries of a long talk, and the busiest talks when there are many', () => {
        const store = createConversations({ now: () => T0 });
        for (let i = 0; i < ENTRIES_KEPT + 20; i += 1) store.add(TEAM, { id: String(i), at: T0, from: 'agent', text: String(i) });
        expect(store.entries(TEAM)).toHaveLength(ENTRIES_KEPT);
        expect(store.entries(TEAM)[0].text).toBe('20');
        for (let i = 0; i < TALKS_KEPT; i += 1) store.add(`team-${i}`, { id: `t${i}`, at: T0 + i + 1, from: 'person', text: 'hi' });
        expect(store.keys()).toHaveLength(TALKS_KEPT);
        expect(store.keys()).not.toContain(TEAM);
        expect(store.keys()).toContain(`team-${TALKS_KEPT - 1}`);
    });

    it('keeps a long reply whole up to a very large size, and starts empty from a broken file', () => {
        const store = createConversations({ file: talkFile(), now: () => T0 });
        store.add(TEAM, { id: 'long', at: T0, from: 'agent', text: 'a'.repeat(12000) });
        store.add(TEAM, { id: 'huge', at: T0, from: 'agent', text: 'b'.repeat(TEXT_KEPT + 10) });
        store.flush();
        const [long, huge] = createConversations({ file: talkFile(), now: () => T0 }).entries(TEAM);
        expect(long.text).toHaveLength(12000);
        expect(huge.text).toHaveLength(TEXT_KEPT + 1);
        fs.writeFileSync(talkFile(), '{ not json', 'utf8');
        expect(createConversations({ file: talkFile(), now: () => T0 }).keys()).toEqual([]);
    });

    it('deletes the file when asked', () => {
        const store = createConversations({ file: talkFile(), now: () => T0 });
        store.add(TEAM, { id: '1', at: T0, from: 'person', text: 'Hi' });
        store.flush();
        store.deleteAll();
        expect(fs.existsSync(talkFile())).toBe(false);
        expect(store.entries(TEAM)).toEqual([]);
    });
});

describe('one conversation per team in the talk panel', () => {
    it('keeps each team\'s messages apart and tells the window which one changed', async () => {
        const { talk, onChange } = makeTalk({ conversations: createConversations() });
        await talk.send({ to: 'lead', text: 'Plan the launch.', teamId: TEAM });
        await talk.send({ to: 'lead', text: 'Write the post.', teamId: OTHER_TEAM });
        expect(talk.snapshot(TEAM).entries.filter((e) => e.from === 'person').map((e) => e.text)).toEqual(['Plan the launch.']);
        expect(talk.snapshot(OTHER_TEAM).entries.filter((e) => e.from === 'person').map((e) => e.text)).toEqual(['Write the post.']);
        const last = onChange.mock.calls[onChange.mock.calls.length - 1][0];
        expect(last.key).toBe(OTHER_TEAM);
        expect(last.entries.map((e) => e.text)).toContain('Write the post.');
    });

    it('keeps the talk after a job ends and through the next job, with a line where each job starts', async () => {
        const { talk, jobs, clock } = makeTalk({ conversations: createConversations() });
        await talk.send({ to: 'lead', text: 'Hi', teamId: TEAM });
        jobs.start('run-1', 'Hi');
        say(talk, 'Hi! How can I help?', 'run-1');
        jobs.end();
        clock.now += 60000;
        await talk.send({ to: 'lead', text: 'introduce your self', teamId: TEAM });
        jobs.start('run-2', 'introduce your self');
        say(talk, INTRODUCE, 'run-2');
        const entries = talk.snapshot(TEAM).entries;
        expect(entries.map((e) => [e.from, e.from === 'job' ? e.runId : e.text || e.key])).toEqual([
            ['job', 'run-1'],
            ['person', 'Hi'],
            ['app', strings.talk.app.given],
            ['agent', 'Hi! How can I help?'],
            ['job', 'run-2'],
            ['person', 'introduce your self'],
            ['app', strings.talk.app.given],
            ['agent', INTRODUCE],
        ]);
        expect(entries.filter((e) => e.from === 'job').map((e) => e.what)).toEqual(['', '']);
        expect(entries.find((e) => e.text === 'introduce your self').runId).toBe('run-2');
    });

    it('puts the line above the message even when the job starts before AlianHub answers', async () => {
        const jobs = fakeJobs();
        let answer;
        const talk = createTalk({ jobs, api: { postTalk: jest.fn() }, conversations: createConversations(), now: () => T0, giveTeamJob: () => new Promise((resolve) => { answer = resolve; }) });
        const sent = talk.send({ to: 'lead', text: 'Hi', teamId: TEAM });
        jobs.start('run-9', 'Hi');
        say(talk, 'Hello!', 'run-9');
        answer({ outcome: 'ok', data: { run: { _id: 'run-9' } } });
        await sent;
        expect(talk.snapshot(TEAM).entries.map((e) => e.from)).toEqual(['job', 'person', 'agent', 'app']);
        expect(talk.snapshot(TEAM).entries.filter((e) => e.from === 'job')).toHaveLength(1);
    });

    it('names the task on the line of a job that did not start from this talk', async () => {
        const jobs = fakeJobs();
        const talk = createTalk({ jobs, api: { postTalk: jest.fn() }, conversations: createConversations(), now: () => T0 });
        jobs.start('run-5', '');
        jobs.state.team.taskName = 'Write the spring post';
        say(talk, 'On it.', 'run-5');
        expect(talk.snapshot(TEAM).entries.map((e) => [e.from, e.what || e.text])).toEqual([['job', 'Write the spring post'], ['agent', 'On it.']]);
    });

    it('keeps the talk on a plain sign out and deletes it with the records', async () => {
        const conversations = createConversations({ file: talkFile(), now: () => T0 });
        const { talk, onChange } = makeTalk({ conversations });
        await talk.send({ to: 'lead', text: 'Hi', teamId: TEAM });
        talk.clear();
        expect(onChange.mock.calls[onChange.mock.calls.length - 1][0].cleared).toBe(true);
        expect(talk.snapshot(TEAM).entries.length).toBeGreaterThan(0);
        talk.clear({ forget: true });
        expect(talk.snapshot(TEAM).entries).toEqual([]);
        expect(fs.existsSync(talkFile())).toBe(false);
    });
});

describe('the team remembers', () => {
    const noteRun = (id, note) => ({ _id: id, teamId: TEAM, note, agentName: 'Maya' });

    it('gives a job the turns before the message that gave it, oldest first, with who said each', async () => {
        const { talk, jobs } = makeTalk({ conversations: createConversations() });
        await talk.send({ to: 'lead', text: 'Hi', teamId: TEAM });
        jobs.start('run-1', 'Hi');
        say(talk, 'Hi! How can I help?', 'run-1');
        talk.step({ type: 'step', agent: 'ravi', kind: KIND.TALKING, text: 'I can read the tasks.' }, 'run-1');
        jobs.end();
        await talk.send({ to: 'lead', text: 'introduce your self', teamId: TEAM });
        expect(talk.memoryFor(noteRun('run-2', 'introduce your self'), { teamId: TEAM, roster: ROSTER })).toEqual([
            'The person: Hi',
            'Maya (you): Hi! How can I help?',
            'Ravi: I can read the tasks.',
        ]);
        expect(talk.memoryFor(noteRun('run-1', 'Hi'), { teamId: TEAM, roster: ROSTER })).toEqual([]);
    });

    it('finds the message by its words when AlianHub gave no run id, and keeps each turn on its own lines', async () => {
        const jobs = fakeJobs();
        const talk = createTalk({ jobs, api: { postTalk: jest.fn() }, conversations: createConversations(), now: () => T0, giveTeamJob: async () => ({ outcome: 'ok', data: {} }) });
        await talk.send({ to: 'lead', text: 'introduce your self', teamId: TEAM });
        jobs.start('run-1', 'introduce your self');
        say(talk, INTRODUCE, 'run-1');
        jobs.end();
        await talk.send({ to: 'lead', text: 'make it shorter', teamId: TEAM });
        const turns = talk.memoryFor(noteRun('run-2', 'make it shorter'), null);
        expect(turns[0]).toBe('The person: introduce your self');
        expect(turns[1]).toBe(`Maya (you): ${INTRODUCE.replace(/\n/g, '\n  ')}`);
        expect(turns).toHaveLength(2);
    });

    it('keeps the memory short: the last ten turns, each and all of them cut to size', async () => {
        const { talk, jobs } = makeTalk({ conversations: createConversations() });
        for (let i = 1; i <= 8; i += 1) {
            await talk.send({ to: 'lead', text: `question ${i}`, teamId: TEAM });
            jobs.start(`run-${i}`, `question ${i}`);
            say(talk, `answer ${i} ${'x'.repeat(i === 8 ? 3000 : 10)}`, `run-${i}`);
            jobs.end();
        }
        await talk.send({ to: 'lead', text: 'last one', teamId: TEAM });
        const turns = talk.memoryFor(noteRun('run-9', 'last one'), null);
        expect(turns).toHaveLength(MEMORY_TURNS);
        expect(turns[0]).toBe('The person: question 4');
        expect(turns[turns.length - 1].length).toBeLessThanOrEqual('Maya (you): '.length + MEMORY_TURN_MAX);
        expect(turns[turns.length - 1].endsWith('…')).toBe(true);
        expect(turns.join('\n').length).toBeLessThanOrEqual(MEMORY_MAX);
    });

    it('gives a job for a task no talk, and labels a message to a helper', async () => {
        const { talk, jobs } = makeTalk({ conversations: createConversations() });
        await talk.send({ to: 'lead', text: 'Hi', teamId: TEAM });
        jobs.start('run-1', 'Hi');
        await talk.send({ to: RAVI, text: 'Only the open tasks.', teamId: TEAM });
        jobs.end();
        await talk.send({ to: 'lead', text: 'Go on', teamId: TEAM });
        expect(talk.memoryFor({ ...noteRun('run-2', 'Go on'), taskId: 'task-1' }, null)).toEqual([]);
        expect(talk.memoryFor(noteRun('run-2', 'Go on'), null)).toEqual(['The person: Hi', 'The person (to Ravi): Only the open tasks.']);
    });

    it('puts the earlier turns in the next job\'s instructions, after a restart, before the message that started it', async () => {
        const first = makeTalk({ conversations: createConversations({ file: talkFile(), now: () => T0 }) });
        await first.talk.send({ to: 'lead', text: 'Hi', teamId: TEAM });
        first.jobs.start('run-1', 'Hi');
        say(first.talk, 'Hi! I lead the Website team.', 'run-1');
        first.jobs.end();
        first.clock.now += 120000;
        await first.talk.send({ to: 'lead', text: 'what team can do', teamId: TEAM });
        first.talk.flush();

        const restarted = createTalk({ jobs: fakeJobs(), api: { postTalk: jest.fn() }, conversations: createConversations({ file: talkFile(), now: () => T0 }), now: () => T0 });
        expect(restarted.snapshot(TEAM).entries.filter((e) => e.from === 'person').map((e) => e.text)).toEqual(['Hi', 'what team can do']);

        const run = { _id: 'run-2', status: 'queued', computerId: null, teamId: TEAM, note: 'what team can do', agentName: 'Maya' };
        const started = [];
        const api = {
            waitingRuns: jest.fn(async () => ({ outcome: 'ok', runs: run.status === 'queued' ? [{ ...run }] : [] })),
            takeRun: jest.fn(async () => { run.status = 'running'; return { outcome: 'ok', run: { ...run } }; }),
            getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { token: 'pass', role: 'lead', agentId: MAYA, name: 'Maya' }, passes: [], mcpUrl: 'http://localhost:4000/mcp?companyId=c1' })),
            reportState: jest.fn(async () => ({ outcome: 'ok' })),
        };
        const loop = createJobLoop({
            api, computerId: () => PC, ready: async () => ({ ok: true, bin: 'C:\\claude.exe' }), store: createJobStore({ file: path.join(dir, 'job.json') }),
            rootFolder: () => path.join(dir, 'AlianHub Agents'), now: () => T0,
            timers: { setInterval: () => 1, clearInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {} },
            memoryFor: (forRun, team) => restarted.memoryFor(forRun, team),
            startJob: (options) => {
                started.push(options);
                return { done: Promise.resolve({ outcome: OUTCOME.DONE, text: 'We plan, write and check.', sessionId: 's' }), stop: async () => {} };
            },
        });
        await loop.start();
        await new Promise((resolve) => setImmediate(resolve));
        loop.halt();
        expect(started).toHaveLength(1);
        const { prompt } = started[0];
        const earlier = prompt.indexOf('Earlier in this conversation with the person, oldest first.');
        expect(earlier).toBeGreaterThan(0);
        expect(prompt.slice(earlier)).toMatch(/\nThe person: Hi\nMaya \(you\): Hi! I lead the Website team\.\n\nThe message that started this job: what team can do$/);
        expect(prompt.match(/what team can do/g)).toHaveLength(1);
    });
});

describe('agents that talk like people', () => {
    const team = planTeam({ passes: [{ role: 'lead', token: 't1', agentId: MAYA, name: 'Maya' }, { role: 'helper', token: 't2', agentId: RAVI, name: 'Ravi' }] });

    it('asks every job for plain, short words with no tool names, ids or folders', () => {
        [promptFor({ agentName: 'Maya', taskId: 'task-1' }), promptFor({ agentName: 'Maya', note: 'Hi' }, team)].forEach((prompt) => {
            expect(prompt).toMatch(/Talk to the person like a helpful colleague: plain words, and short unless they ask for more\. Never mention tool names, ids or folders unless they ask\./);
        });
        expect(helperAgents(team, 'http://localhost:4000/mcp').ravi.prompt).toMatch(/Never mention tool names, ids or folders unless asked\./);
        expect(freePromptFor({ name: 'Ravi' }, 'What do you do?')).toMatch(/like a helpful colleague\. Never mention tool names, ids or folders unless they ask\./);
    });

    it('has the lead answer small talk itself, without its helpers, only for a job from words', () => {
        expect(promptFor({ agentName: 'Maya', note: 'Hi' }, team)).toMatch(/such as "Hi" or "What can your team do\?", answer it yourself in a few lines, without giving your helpers any part\./);
        expect(promptFor({ agentName: 'Maya', note: 'Hi' })).toMatch(/such as "Hi" or "What can you do\?", answer it yourself in a few lines\./);
        expect(promptFor({ agentName: 'Maya', taskId: 'task-1', note: 'Do the task' }, team)).not.toMatch(/small talk/);
    });

    it('leaves the instructions as they were when there is no earlier talk', () => {
        expect(promptFor({ agentName: 'Maya', note: 'Hi' }, team, 3, [])).toBe(promptFor({ agentName: 'Maya', note: 'Hi' }, team));
        expect(promptFor({ agentName: 'Maya', note: 'Hi' }, team, 3, [])).not.toMatch(/Earlier in this conversation/);
    });
});
