/* Words sent to the team or to one agent, from every place they can be typed: they go once, and come back when they could not be sent. */
const strings = require('../agents-app/locales/en.json');
const { openApp, loadSmall, signedIn } = require('./support/agentsRenderer');

const RUN = '6f00000000000000000000a1';
const TEAM_ID = '6f00000000000000000000b1';
const PLANNER = '6f00000000000000000000d1';
const WRITER = '6f00000000000000000000d2';
const TEAMS = [{ _id: TEAM_ID, name: 'Blog team', openJobs: 0, agents: [{ _id: PLANNER, name: 'Planner', role: 'lead' }, { _id: WRITER, name: 'Writer', role: 'helper' }] }];
const JOB = {
    runId: RUN, teamId: TEAM_ID, teamName: 'Blog team', note: 'Write the post', left: [], atOnce: 3,
    roster: [{ key: 'lead', agentId: PLANNER, name: 'Planner', role: 'lead' }, { key: 'writer', agentId: WRITER, name: 'Writer', role: 'helper' }],
};

/* A call that answers only when the test says so. */
const waitingCall = () => {
    const waiting = [];
    return { call: () => new Promise((resolve) => waiting.push(resolve)), answer: (value) => waiting.shift()(value) };
};

const teamsPage = (answers) => openApp({ state: signedIn({ teams: { phase: 'ok', list: TEAMS } }), answers });

const teamTalk = async (answers) => {
    const app = await teamsPage(answers);
    await app.press(app.byId('teams-grid').querySelectorAll('.team-card')[0]);
    return { ...app, form: 'talk-form', field: app.byId('talk-text'), said: () => app.byId('talk-message').textContent, sent: () => app.called('talk') };
};

const jobByTyping = async ({ talk }) => {
    const app = await teamsPage({ giveTeamJob: async () => ({ ...(await talk()), data: {} }) });
    app.byId('give-team').value = TEAM_ID;
    return { ...app, form: 'give-form', field: app.byId('give-text'), said: () => app.byId('give-message').textContent, sent: () => app.called('giveTeamJob') };
};

const closeUp = async (answers) => {
    const state = signedIn({ teams: { phase: 'ok', list: TEAMS }, jobs: { phase: 'working', runId: RUN, agentName: 'Planner', team: JOB } });
    const app = await openApp({ state, answers: { jobSteps: () => ({ runId: RUN, team: JOB, steps: [], lastStepAt: 0 }), ...answers } });
    app.handlers.onGo('team');
    await app.settle();
    await app.press(app.byId('team-faces').querySelectorAll('.member__open').find((button) => button.textContent === 'Writer'));
    return { ...app, form: 'closeup-form', field: app.byId('closeup-tell'), said: () => app.byId('closeup-message').textContent, sent: () => app.called('talk') };
};

const small = (kind) => async ({ talk, ...answers }) => {
    const state = { phase: 'connected', paused: false, jobPhase: 'idle', members: [], liveTeamId: null, jobLive: false, teams: [{ _id: TEAM_ID, name: 'Blog team' }], questions: [], shortcut: null, motion: true };
    const app = await loadSmall({ kind, answers: { state: () => state, ask: talk, ...answers } });
    return { ...app, form: `${kind}-form`, field: app.byId(`${kind}-text`), said: () => app.byId(`${kind}-reply`).textContent, sent: () => app.called('ask') };
};

const TALK = { sent: 'sent', failed: strings.talk.app.giveFailed };
const PLACES = [
    ['to the team', teamTalk, TALK], ['to one agent', closeUp, TALK], ['from the ask window', small('ask'), TALK], ['from the tray window', small('tray'), TALK],
    ['as a job for a team', jobByTyping, { sent: 'ok', failed: strings.teams.give.failed }],
];

describe.each(PLACES)('words sent %s', (place, open, { sent, failed }) => {
    it('go once, however often Enter is pressed, and leave the field free for the next ones', async () => {
        const talk = waitingCall();
        const app = await open({ talk: talk.call });
        app.field.value = 'Write three ideas';
        app.submit(app.form);
        app.submit(app.form);
        await app.settle();
        expect(app.sent()).toHaveLength(1);
        expect(app.sent()[0]).toContain('Write three ideas');
        expect(app.field.value).toBe('');

        app.field.value = 'And a title';
        talk.answer({ outcome: sent });
        await app.settle();
        expect(app.field.value).toBe('And a title');
        app.submit(app.form);
        await app.settle();
        expect(app.sent()).toHaveLength(2);
        expect(app.sent()[1]).toContain('And a title');
    });

    it('come back, before what was typed since, when they could not be sent', async () => {
        const talk = waitingCall();
        const app = await open({ talk: talk.call });
        app.field.value = 'Write three ideas';
        app.submit(app.form);
        await app.settle();
        app.field.value = 'and a title';
        talk.answer({ outcome: 'failed' });
        await app.settle();
        expect(app.field.value).toBe('Write three ideas and a title');
        expect(app.said()).toBe(failed);

        app.submit(app.form);
        await app.settle();
        expect(app.sent()).toHaveLength(2);
        expect(app.sent()[1]).toContain('Write three ideas and a title');
    });

    it('come back when the app itself fails, and can be sent again', async () => {
        const fails = [() => Promise.reject(new Error('closed')), () => ({ outcome: sent })];
        const app = await open({ talk: () => fails.shift()() });
        app.field.value = 'Write three ideas';
        app.submit(app.form);
        await app.settle();
        expect(app.field.value).toBe('Write three ideas');
        expect(app.said()).toBe(failed);
        app.submit(app.form);
        await app.settle();
        expect(app.sent()).toHaveLength(2);
        expect(app.field.value).toBe('');
    });
});

describe('the note that a team has the job', () => {
    const given = async () => {
        const app = await teamsPage({ giveTeamJob: () => ({ outcome: 'ok', data: { run: { _id: RUN } } }) });
        app.byId('give-team').value = TEAM_ID;
        app.byId('give-text').value = 'Write three ideas';
        app.submit('give-form');
        await app.settle();
        const said = () => app.byId('give-message').textContent;
        expect(said()).toBe('Blog team has it. It starts on this computer in a few seconds.');
        return { said, jobs: (jobs) => app.push(signedIn({ teams: { phase: 'ok', list: TEAMS }, jobs })) };
    };

    it('stays while another job runs, and goes once this one has started', async () => {
        const { said, jobs } = await given();
        await jobs({ phase: 'working', runId: '6f00000000000000000000a2' });
        expect(said()).toMatch(/^Blog team has it/);
        await jobs({ phase: 'working', runId: RUN });
        expect(said()).toBe('');
    });

    it('goes when the page hears of the job only once it has ended', async () => {
        const { said, jobs } = await given();
        await jobs({ phase: 'idle', runId: null, lastEnd: { runId: RUN, state: 'done' } });
        expect(said()).toBe('');
    });
});

describe('a job for a team led by someone else\'s agent', () => {
    it('says that only its owner can give it work', async () => {
        const app = await jobByTyping({ talk: () => ({ outcome: 'taken', code: 'only_its_owner' }) });
        app.field.value = 'Write three ideas';
        app.submit(app.form);
        await app.settle();
        expect(app.said()).toBe(strings.teams.give.only_its_owner);
        expect(app.said()).toMatch(/only its owner can give it work/);
    });
});

describe('the quick questions beside the talk', () => {
    it('are asked once, however often the button is pressed', async () => {
        const quick = waitingCall();
        const app = await teamTalk({ talkQuick: quick.call });
        await app.press(app.byId('talk-everyone'));
        await app.press(app.byId('talk-everyone'));
        expect(app.called('talkQuick')).toHaveLength(1);
        quick.answer({ outcome: 'answered' });
        await app.settle();
        await app.press(app.byId('talk-everyone'));
        expect(app.called('talkQuick')).toHaveLength(2);
    });
});

describe('words for one agent', () => {
    it('stay with that agent when another one is opened before they are sent', async () => {
        const app = await closeUp({});
        app.field.value = 'Shorter, please';
        await app.press(app.byId('closeup-back'));
        const open = (name) => app.press(app.byId('team-faces').querySelectorAll('.member__open').find((button) => button.textContent === name));
        await open('Planner');
        expect(app.field.value).toBe('');
        await app.press(app.byId('closeup-back'));
        await open('Writer');
        expect(app.field.value).toBe('Shorter, please');
    });
});
