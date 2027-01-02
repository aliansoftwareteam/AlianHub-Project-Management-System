/* AlianHub Agents: talking to the team, what needs you, one agent up close and the apps routes. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { createApi } = require('../agents-app/main/helpers/api');
const { NOTES } = require('../agents-app/main/helpers/liveNotes');
const { createParser, KIND } = require('../agents-app/main/claude/parser');
const { createTalk, commandOf } = require('../agents-app/main/jobs/talk');
const { createQuestions } = require('../agents-app/main/jobs/questions');
const { createCloseUp } = require('../agents-app/main/jobs/closeUp');
const { createJobLoop } = require('../agents-app/main/jobs/jobLoop');

const FIXTURES = path.join(__dirname, '..', 'agents-app', 'test-fixtures');
const RUN = '6f00000000000000000000a1';
const TEAM = '6f00000000000000000000b1';
const LEAD_ID = '6f00000000000000000000d1';
const SCOUT_ID = '6f00000000000000000000d2';
const FREE_ID = '6f00000000000000000000d3';
const P1 = '6f00000000000000000000e1';
const P2 = '6f00000000000000000000e2';

const step = (agent, kind, extra = {}) => ({ type: 'step', agent, kind, ...extra });

const roster = [
    { key: 'lead', agentId: LEAD_ID, name: 'Lead', role: 'lead' },
    { key: 'scout', agentId: SCOUT_ID, name: 'Scout', role: 'helper' },
];

const fakeJobs = ({ phase = 'working', running = true, paused = false, steps = [] } = {}) => {
    const said = [];
    const jobs = {
        state: { phase, runId: RUN, paused, team: { runId: RUN, teamId: TEAM, roster, left: [{ agentId: FREE_ID, heldBack: 'off' }] } },
        running,
        journal: steps,
        said,
        status: () => ({ ...jobs.state }),
        steps: () => ({ runId: RUN, steps: jobs.journal.slice() }),
        say: jest.fn((text) => {
            if (!jobs.running) return false;
            said.push(text);
            return true;
        }),
        stopTask: jest.fn(() => jobs.running),
        runningId: () => (jobs.running ? RUN : null),
        paused: () => jobs.state.paused,
        pause: jest.fn(async () => { jobs.state.paused = true; }),
    };
    return jobs;
};

const fakeTalkApi = () => ({ postTalk: jest.fn(async () => ({ outcome: 'ok' })) });

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('talking to the team', () => {
    it('answers "What’s everyone doing?" from its own journal, without Claude', async () => {
        const jobs = fakeJobs({ steps: [step('lead', KIND.HELPER_STARTS, { helper: 'scout', text: 'Read the notes' }), step('scout', KIND.READING, { file: 'C:\\job\\apples.txt' })] });
        const api = fakeTalkApi();
        const talk = createTalk({ jobs, api });
        const out = await talk.send({ to: 'lead', text: 'What’s everyone doing?' });
        expect(out.outcome).toBe('answered');
        expect(jobs.say).not.toHaveBeenCalled();
        expect(api.postTalk).not.toHaveBeenCalled();
        const answer = talk.snapshot().entries.find((e) => e.from === 'app');
        expect(answer.text).toBe('Lead: Waiting for Scout\nScout: Reading apples.txt');
    });

    it('works while the plan is used up: the team is resting, nothing is sent', async () => {
        const jobs = fakeJobs({ phase: 'resting', running: false });
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        await talk.quick('everyone');
        expect(talk.snapshot().entries.pop().text).toBe(strings.talk.app.resting);
        expect(jobs.say).not.toHaveBeenCalled();
    });

    it('pauses everyone itself when asked to pause', async () => {
        const jobs = fakeJobs();
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        expect(commandOf('pause everyone')).toBe('pause');
        await talk.send({ to: 'lead', text: 'Pause' });
        expect(jobs.pause).toHaveBeenCalledTimes(1);
        expect(jobs.say).not.toHaveBeenCalled();
        expect(talk.snapshot().entries.pop().text).toBe(strings.talk.app.paused);
    });

    it('takes a message to the lead into the open conversation and shows its next words as the answer', async () => {
        const jobs = fakeJobs();
        const api = fakeTalkApi();
        const talk = createTalk({ jobs, api, computerId: () => 'pc1' });
        const out = await talk.send({ to: 'lead', text: 'Keep it short, please.' });
        expect(out.outcome).toBe('sent');
        expect(jobs.said).toEqual(['Keep it short, please.']);
        expect(talk.snapshot().awaitingReply).toBe(true);
        talk.step(step('scout', KIND.TALKING, { text: 'apples noted' }), RUN);
        expect(talk.snapshot().awaitingReply).toBe(true);
        talk.step(step('lead', KIND.TALKING, { text: 'Sure, I will keep it short.' }), RUN);
        const snap = talk.snapshot();
        expect(snap.awaitingReply).toBe(false);
        expect(snap.entries.find((e) => e.reply).text).toBe('Sure, I will keep it short.');
        await flush();
        expect(api.postTalk.mock.calls).toEqual([
            [RUN, { from: 'person', agentId: LEAD_ID, text: 'Keep it short, please.', computerId: 'pc1' }],
            [RUN, { from: 'agent', agentId: LEAD_ID, text: 'Sure, I will keep it short.', computerId: 'pc1' }],
        ]);
    });

    it('passes a message for a busy helper through the lead and says so at once', async () => {
        const jobs = fakeJobs();
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        const out = await talk.send({ to: SCOUT_ID, text: 'Only the apples, please.' });
        expect(out.outcome).toBe('passOn');
        expect(jobs.said[0]).toMatch(/pass this on to your helper "scout" \(Scout\).*Only the apples, please\./);
        expect(talk.snapshot().entries.pop().text).toBe('The lead will pass it on to Scout at the next step.');
    });

    it('says plainly that a helper outside the job can’t answer by itself yet', async () => {
        const jobs = fakeJobs();
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        const out = await talk.send({ to: FREE_ID, text: 'Hello', name: 'Checker' });
        expect(out.outcome).toBe('notYet');
        expect(jobs.say).not.toHaveBeenCalled();
        expect(talk.snapshot().entries.pop().text).toMatch(/^Checker is not in this job/);
    });

    it('keeps a message while the team rests and hands it to the lead when work goes on', async () => {
        const jobs = fakeJobs({ phase: 'resting', running: false });
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        expect((await talk.send({ to: 'lead', text: 'Use the new price list.' })).outcome).toBe('queued');
        expect(talk.snapshot().queued).toBe(1);
        jobs.running = true;
        jobs.state.phase = 'working';
        talk.step(step('lead', KIND.READING, { file: 'a.txt' }), RUN);
        expect(jobs.said).toEqual(['Use the new price list.']);
        expect(talk.snapshot().queued).toBe(0);
    });

    it('gives the team a job when there is none and the person writes to the lead', async () => {
        const jobs = fakeJobs();
        jobs.state = { phase: 'idle', runId: null, paused: false, team: null };
        const giveTeamJob = jest.fn(async () => ({ outcome: 'ok' }));
        const talk = createTalk({ jobs, api: fakeTalkApi(), giveTeamJob });
        expect((await talk.send({ to: 'lead', text: 'Plan the coupon field', teamId: TEAM })).outcome).toBe('given');
        expect(giveTeamJob).toHaveBeenCalledWith(TEAM, 'Plan the coupon field');
    });

    it.each(['only_its_owner', 'awaiting_approval', 'text'])('says why AlianHub gives the team no job (%s)', async (code) => {
        const jobs = fakeJobs();
        jobs.state = { phase: 'idle', runId: null, paused: false, team: null };
        const talk = createTalk({ jobs, api: fakeTalkApi(), giveTeamJob: async () => ({ outcome: 'refused', code }) });
        expect(await talk.send({ to: 'lead', text: 'Plan the coupon field', teamId: TEAM })).toEqual({ outcome: 'failed', key: `teams.give.${code}` });
        expect(talk.snapshot().entries.pop().text).toBe(strings.teams.give[code]);
    });

    it('calls a helper Claude Code started itself an extra helper, never by its technical name', async () => {
        const OWN_HELPER = 'general-purpose';
        const jobs = fakeJobs({ steps: [step('lead', KIND.HELPER_STARTS, { helper: OWN_HELPER, text: 'Look it up' })] });
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        const last = () => talk.snapshot().entries.pop();
        await talk.quick('everyone');
        expect(last().text.split('\n')).toEqual(['Lead: Giving Extra helper a part', expect.stringMatching(/^Scout: /), expect.stringMatching(/^Extra helper: /)]);
        talk.step(step(OWN_HELPER, KIND.TALKING, { text: 'Found it.' }), RUN);
        expect(last()).toMatchObject({ agentName: 'Extra helper', text: 'Found it.' });
        talk.stopAgent(OWN_HELPER);
        expect(last().text).toBe('Extra helper could not be stopped. It may have finished already.');
    });

    it('still knows the name of a helper whose job has just ended', () => {
        const jobs = fakeJobs({ running: false });
        jobs.state.runId = null;
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        talk.stopAgent('scout');
        expect(talk.snapshot().entries.pop().text).toBe('Scout could not be stopped. It may have finished already.');
    });

    it('stops one helper alone with its task id and tells the lead to decide how to go on', () => {
        const jobs = fakeJobs();
        const closeUp = createCloseUp();
        closeUp.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_A', name: 'Agent', input: { subagent_type: 'scout' } }] }, parent_tool_use_id: null }), RUN);
        closeUp.line(JSON.stringify({ type: 'system', subtype: 'task_started', task_id: 't1', tool_use_id: 'toolu_A', subagent_type: 'scout' }), RUN);
        const talk = createTalk({ jobs, api: fakeTalkApi(), closeUp });
        expect(talk.stopAgent('scout').outcome).toBe('stopped');
        expect(jobs.stopTask).toHaveBeenCalledWith('t1');
        expect(jobs.said[0]).toMatch(/stopped your helper "scout".*Decide how to go on/);
        expect(closeUp.view('scout').stopped).toBe(true);
        expect(talk.stopAgent('lead').outcome).toBe('failed');
    });
});

describe('one agent up close', () => {
    const fromFixture = () => {
        const closeUp = createCloseUp({ nameOf: (key) => (key === 'scout' ? 'Scout' : key) });
        const parser = createParser();
        fs.readFileSync(path.join(FIXTURES, 'claude-2.1.353-helpers.jsonl'), 'utf8').split(/\r?\n/).forEach((line) => {
            closeUp.line(line, RUN);
            parser.push(line).forEach((event) => closeUp.step(event, RUN));
        });
        return closeUp;
    };

    it('keeps each agent’s own text in full, what it opened, its steps and its task id', () => {
        const closeUp = fromFixture();
        const scout = closeUp.view('scout');
        expect(scout.texts.map((x) => x.text)).toEqual(['apples.txt: note about apples.']);
        expect(scout.opened).toEqual(['*.txt', 'apples.txt']);
        expect(scout.steps.map((s) => [s.key, s.params])).toEqual([
            ['closeUp.did.looked', { what: '*.txt' }], ['closeUp.did.read', { file: 'apples.txt' }], ['closeUp.did.finished', {}],
        ]);
        expect(closeUp.taskIdOf('scout')).toBe('t1');
        expect(scout.canStop).toBe(false);
        const lead = closeUp.view('lead');
        expect(lead.texts.map((x) => x.text)).toEqual(['The scout read the notes.']);
        expect(lead.steps[0]).toMatchObject({ key: 'closeUp.did.gave', params: { name: 'Scout' } });
    });

    it('can stop a helper only while it works', () => {
        const closeUp = createCloseUp();
        closeUp.line(JSON.stringify({ type: 'system', subtype: 'task_started', task_id: 't9', tool_use_id: 'toolu_B', subagent_type: 'writer' }), RUN);
        expect(closeUp.view('writer').canStop).toBe(true);
        closeUp.step(step('writer', KIND.HELPER_DONE), RUN);
        expect(closeUp.view('writer').canStop).toBe(false);
    });

    it('starts empty for a new job', () => {
        const closeUp = fromFixture();
        closeUp.step(step('lead', KIND.READING, { file: 'b.txt' }), 'another-run');
        expect(closeUp.view('scout').texts).toEqual([]);
        expect(closeUp.taskIdOf('scout')).toBeNull();
    });
});

const question = (id, extra = {}) => ({
    proposalId: id, runId: RUN, agentId: SCOUT_ID, agentName: 'Scout', title: 'Scout wants to comment on a task: Intro',
    text: 'Scout wants to comment on a task: Intro\n\nHi Sam, yes.', where: { kind: 'task', name: 'Intro' }, undoable: true, createdAt: '2026-12-21T10:00:00Z', ...extra,
});

const fakeQuestionsApi = (list) => ({
    listQuestions: jest.fn(async () => ({ outcome: 'ok', questions: list.slice() })),
    answerProposal: jest.fn(async () => ({ outcome: 'ok' })),
    changeProposal: jest.fn(async () => ({ outcome: 'ok' })),
});

describe('what needs you', () => {
    it('lists this PC’s questions in full and closes one when it is answered here', async () => {
        const api = fakeQuestionsApi([question(P1), question(P2)]);
        const questions = createQuestions({ api, computerId: () => 'pc1' });
        await questions.refresh();
        expect(api.listQuestions).toHaveBeenCalledWith('pc1');
        expect(questions.snapshot().list[0].text).toBe('Scout wants to comment on a task: Intro\n\nHi Sam, yes.');
        expect((await questions.answer(P1, true)).outcome).toBe('ok');
        expect(api.answerProposal).toHaveBeenCalledWith(P1, true);
        expect(questions.list().map((q) => q.proposalId)).toEqual([P2]);
        await questions.answer(P2, false);
        expect(api.answerProposal).toHaveBeenLastCalledWith(P2, false);
        expect(questions.list()).toHaveLength(0);
    });

    it('drops a question answered or changed elsewhere first (409)', async () => {
        const api = fakeQuestionsApi([question(P1)]);
        api.answerProposal.mockResolvedValue({ outcome: 'taken' });
        const questions = createQuestions({ api, computerId: () => 'pc1' });
        await questions.refresh();
        expect((await questions.answer(P1, true)).outcome).toBe('taken');
        expect(questions.list()).toHaveLength(0);
    });

    it('keeps the Inbox and the app the same through proposal.changed notes', async () => {
        const api = fakeQuestionsApi([question(P1)]);
        const questions = createQuestions({ api, computerId: () => 'pc1' });
        await questions.refresh();
        await questions.note('proposal.changed', { proposalId: P1, status: 'approved', runId: RUN });
        expect(questions.list()).toHaveLength(0);
        api.listQuestions.mockResolvedValue({ outcome: 'ok', questions: [question(P2)] });
        await questions.note('proposal.changed', { proposalId: P2, status: 'pending', runId: RUN });
        expect(questions.list().map((q) => q.proposalId)).toEqual([P2]);
        expect(NOTES).toEqual(expect.arrayContaining(['proposal.changed', 'proposal.change', 'run.talk']));
    });

    it('"Change it" closes the old question and sends the words to the agent that asked, once', async () => {
        const api = fakeQuestionsApi([question(P1)]);
        const relay = jest.fn(() => 'sent');
        const questions = createQuestions({ api, computerId: () => 'pc1', relay });
        await questions.refresh();
        expect((await questions.change(P1, '  ')).outcome).toBe('refused');
        const out = await questions.change(P1, 'Say it more warmly.');
        expect(out).toEqual({ outcome: 'ok', relayed: 'sent' });
        expect(api.changeProposal).toHaveBeenCalledWith(P1, 'Say it more warmly.');
        expect(questions.list()).toHaveLength(0);
        await questions.note('proposal.change', { proposalId: P1, runId: RUN, agentId: SCOUT_ID, words: 'Say it more warmly.' });
        expect(relay).toHaveBeenCalledTimes(1);
        expect(relay).toHaveBeenCalledWith({ runId: RUN, agentId: SCOUT_ID, words: 'Say it more warmly.', name: 'Scout' });
    });

    it('"Change it" on a question whose job has ended relays nothing: the server queued a new job', async () => {
        const api = fakeQuestionsApi([question(P1)]);
        api.changeProposal.mockResolvedValue({ outcome: 'ok', data: { proposalId: P1, status: 'superseded', queued: true, runId: 'r-new' } });
        const relay = jest.fn(() => 'ended');
        const questions = createQuestions({ api, computerId: () => 'pc1', relay });
        await questions.refresh();
        expect(await questions.change(P1, 'Two lines.')).toEqual({ outcome: 'ok', queued: true, runId: 'r-new' });
        expect(relay).not.toHaveBeenCalled();
        expect(questions.list()).toHaveLength(0);
    });

    it('relays words changed elsewhere, to the helper through the lead', async () => {
        const jobs = fakeJobs();
        const talk = createTalk({ jobs, api: fakeTalkApi() });
        const questions = createQuestions({ api: fakeQuestionsApi([]), computerId: () => 'pc1', relay: (ask) => talk.relay(ask) });
        await questions.note('proposal.change', { proposalId: P1, runId: RUN, agentId: SCOUT_ID, words: 'Shorter' });
        expect(jobs.said[0]).toMatch(/pass this on to your helper "scout".*Change it.*Shorter/s);
        expect(talk.relay({ runId: 'an-ended-run', agentId: LEAD_ID, words: 'x' })).toBe('ended');
    });

    it('never takes silence as a yes: a question is still open after a week', async () => {
        jest.useFakeTimers();
        try {
            const api = fakeQuestionsApi([question(P1)]);
            const questions = createQuestions({ api, computerId: () => 'pc1' });
            await questions.refresh();
            jest.advanceTimersByTime(7 * 24 * 60 * 60 * 1000);
            expect(api.answerProposal).not.toHaveBeenCalled();
            expect(questions.list().map((q) => q.proposalId)).toEqual([P1]);
        } finally {
            jest.useRealTimers();
        }
    });
});

describe('the routes for questions, talk and apps', () => {
    const LOCAL = 'http://localhost:4000';
    const jwt = `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ aud: '6f00000000000000000000c1' })).toString('base64url')}.sig`;
    const secrets = { accessToken: () => jwt, refreshToken: () => 'r', userId: () => 'u1', setSession: () => ({}) };
    const reply = (status, body) => ({ status, json: async () => body });

    it('uses the questions, answers, change, talk and apps routes', async () => {
        const calls = [];
        const fetchImpl = jest.fn(async (url, options) => {
            calls.push([options.method, url.replace(LOCAL, ''), options.body ? JSON.parse(options.body) : undefined]);
            if (url.includes('/approve')) return reply(409, { status: false, message: 'superseded' });
            if (url.endsWith('/apps')) return reply(200, { status: true, data: { agents: [{ agentId: 'a1', name: 'Scout' }], apps: [{ key: 'gmail', name: 'Gmail', agents: [] }] } });
            if (url.includes('/apps/')) return reply(200, { status: true, data: { app: { key: 'gmail', on: false }, waiting: true } });
            if (url.includes('/questions')) return reply(200, { status: true, data: { questions: [question(P1)] } });
            return reply(200, { status: true, data: { turn: { from: 'person' } } });
        });
        const api = createApi({ fetchImpl, secrets, workspace: () => LOCAL });
        expect((await api.listQuestions('pc 1')).questions).toHaveLength(1);
        expect((await api.answerProposal(P1, true)).outcome).toBe('taken');
        await api.answerProposal(P1, false);
        await api.changeProposal(P1, 'warmer');
        expect((await api.postTalk(RUN, { from: 'person', agentId: LEAD_ID, text: 'hi', computerId: 'pc1' })).turn).toEqual({ from: 'person' });
        expect((await api.listApps()).apps[0].key).toBe('gmail');
        expect(await api.switchApp('a1', 'gmail', true)).toMatchObject({ outcome: 'ok', waiting: true });
        expect(calls).toEqual([
            ['GET', '/api/v2/agents/questions?computerId=pc%201', undefined],
            ['POST', `/api/v2/agents/proposals/${P1}/approve`, {}],
            ['POST', `/api/v2/agents/proposals/${P1}/decline`, {}],
            ['POST', `/api/v2/agents/proposals/${P1}/change`, { words: 'warmer' }],
            ['POST', `/api/v2/agents/runs/${RUN}/talk`, { from: 'person', agentId: LEAD_ID, text: 'hi', computerId: 'pc1' }],
            ['GET', '/api/v2/agents/apps', undefined],
            ['PUT', '/api/v2/agents/a1/apps/gmail', { on: true }],
        ]);
    });
});

describe('the job loop for talk', () => {
    it('says nothing and stops nothing when no Claude program runs', () => {
        const loop = createJobLoop({ api: {}, computerId: () => 'pc1', ready: async () => ({ ok: false }), startJob: jest.fn(), store: { get: () => null, set: () => {}, clear: () => {} }, rootFolder: () => 'C:/x' });
        expect(loop.say('hello')).toBe(false);
        expect(loop.stopTask('t1')).toBe(false);
        expect(loop.runningId()).toBeNull();
    });
});

describe('words on screen', () => {
    it('say what Yes does by the question\'s kind, and "Yes, do it" otherwise', () => {
        expect(strings.needs.yesBy).toMatchObject({ comment: 'Yes, post the comment', status: 'Yes, change the status', other: 'Yes, do it' });
        ['comment', 'status', 'assign', 'task_create', 'task_update', 'draft', 'send', 'delete', 'files', 'other'].forEach((kind) => {
            expect(strings.needs.yesBy[kind]).toMatch(/^Yes, /);
        });
        expect(strings.needs.yes).toBe('Yes, do it');
        expect(strings.needs.changeWorking).toBeTruthy();
        expect(strings.needs.changeLater).toMatch(/when this computer is on/);
    });

    it('come from locales/en.json in plain words', () => {
        const all = JSON.stringify({ talk: strings.talk, closeUp: strings.closeUp, needs: strings.needs, apps: strings.apps });
        expect(all).not.toMatch(/\b(token|CLI|MCP|API|run)\b/);
    });
});
