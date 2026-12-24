/* A job given to one agent with no team: the Teams page shows it, and the talk panel reaches that agent the way it reaches a lead. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const strings = require('../agents-app/locales/en.json');
const { loadRenderer, createDocument } = require('./support/agentsRenderer');
const { createTalk, askTeamId } = require('../agents-app/main/jobs/talk');

const T0 = 1800000000000;
const RUN = '6f00000000000000000000a1';
const WRITER = '6f00000000000000000000d1';
const BLOG = '6f00000000000000000000b1';
const SHOP = '6f00000000000000000000b2';
const SOLO = { runId: RUN, teamId: null, teamName: '', note: 'Write the intro', roster: [{ key: 'lead', agentId: WRITER, name: 'Writer', role: 'lead' }], left: [], atOnce: 3 };
const TEAMS = [
    { _id: BLOG, name: 'Blog team', openJobs: 0, agents: [{ _id: 'a2', name: 'Planner', role: 'lead' }, { _id: 'a3', name: 'Checker', role: 'helper' }] },
    { _id: SHOP, name: 'Shop team', openJobs: 0, agents: [{ _id: 'a4', name: 'Seller', role: 'lead' }] },
];
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: TEAMS },
    jobs: { phase: 'working', runId: RUN, agentName: 'Writer', team: SOLO },
};

const openApp = async () => {
    const handlers = {};
    const talk = jest.fn(async () => ({ outcome: 'sent' }));
    const known = {
        state: async () => STATE,
        talkState: async () => null,
        talk,
        jobSteps: async () => ({ runId: RUN, team: SOLO, steps: [{ type: 'step', agent: 'lead', kind: 'writing', file: 'intro.md' }], lastStepAt: T0 }),
    };
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (known[name]) return known[name](...args);
                if (name.startsWith('on')) { handlers[name] = args[0]; return undefined; }
                return Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    ui.clock.now = T0;
    await ui.settle();
    return { ui, handlers, talk };
};

const openAsk = async (state) => {
    const renderer = path.join(__dirname, '..', 'agents-app', 'renderer');
    const document = createDocument(fs.readFileSync(path.join(renderer, 'small.html'), 'utf8'));
    const ask = jest.fn(async () => ({ outcome: 'sent' }));
    const small = new Proxy({ strings: async () => strings, state: async () => state, ask }, {
        get: (target, name) => target[name] || (() => Promise.resolve(null)),
    });
    const context = { document, console, setTimeout, clearTimeout, URLSearchParams, Intl, navigator: { language: 'en' }, location: { search: '?kind=ask' }, small };
    context.window = context;
    vm.createContext(context);
    ['icons.js', 'chatText.js', 'teamView.js', 'faces.js', 'small.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(renderer, file), 'utf8'), context, { filename: file }));
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    const byId = (id) => document.getElementById(id);
    const send = async (text) => {
        byId('ask-text').value = text;
        byId('ask-form').dispatchEvent({ type: 'submit' });
        await new Promise((resolve) => setImmediate(resolve));
    };
    return { byId, send, ask };
};

const SMALL = {
    phase: 'connected', paused: false, jobPhase: 'working', agentName: 'Writer', note: 'Write the intro', line: '', members: [],
    liveTeamId: null, jobLive: true, teams: TEAMS.map((team) => ({ _id: team._id, name: team.name })), questions: [], shortcut: { ok: false }, motion: true,
};

const cards = (ui) => ui.byId('teams-grid').querySelectorAll('.team-card');
const sendWords = async (ui, text) => {
    ui.byId('talk-text').value = text;
    ui.submit('talk-form');
    await ui.settle();
};

describe('a job for one agent, with no team', () => {
    it('shows the running job first on the Teams page and opens it', async () => {
        const { ui } = await openApp();
        ui.goTo('agents');
        const solo = cards(ui)[0];
        expect(cards(ui)).toHaveLength(3);
        expect(solo.getAttribute('aria-label')).toMatch(/^Writer: .+\. Open the job$/);
        solo.click();
        expect(ui.byId('page-team').hidden).toBe(false);
        expect(ui.byId('talk-to').children.map((option) => option.textContent)).toEqual(['Writer']);
    });

    it('sends the talk panel\'s words to that agent, not as a new job for a team looked at before', async () => {
        const { ui, handlers, talk } = await openApp();
        ui.goTo('agents');
        cards(ui)[2].click();
        expect(ui.byId('page-team').hidden).toBe(false);

        handlers.onGo('team');
        await ui.settle();
        await sendWords(ui, 'Keep it to one line.');
        expect(talk).toHaveBeenLastCalledWith('lead', 'Keep it to one line.', null, expect.anything());

        ui.byId('team-back').click();
        cards(ui)[0].click();
        await sendWords(ui, 'And in French.');
        expect(talk).toHaveBeenLastCalledWith('lead', 'And in French.', null, expect.anything());
    });

    it('still gives a team a job from its own page while the agent works alone', async () => {
        const { ui, talk } = await openApp();
        ui.goTo('agents');
        cards(ui)[1].click();
        await sendWords(ui, 'Plan the next post.');
        expect(talk).toHaveBeenLastCalledWith('lead', 'Plan the next post.', BLOG, expect.anything());
    });

    it('takes the words to the agent the way they reach a lead, with a team picked in the tray or not', async () => {
        const said = [];
        const jobs = {
            state: { phase: 'working', runId: RUN, paused: false, team: SOLO },
            status: () => ({ ...jobs.state }),
            steps: () => ({ runId: RUN, steps: [] }),
            say: jest.fn((text) => { said.push(text); return true; }),
            runningId: () => RUN,
            paused: () => false,
        };
        const api = { postTalk: jest.fn(async () => ({ outcome: 'ok' })) };
        const giveTeamJob = jest.fn(async () => ({ outcome: 'ok' }));
        const talk = createTalk({ jobs, api, computerId: () => 'pc1', giveTeamJob });

        expect((await talk.send({ to: 'lead', text: 'Keep it to one line.', teamId: askTeamId(SHOP, jobs.state) })).outcome).toBe('sent');
        expect((await talk.send({ to: WRITER, text: 'And in French.' })).outcome).toBe('sent');
        expect(said).toEqual(['Keep it to one line.', 'And in French.']);
        expect(giveTeamJob).not.toHaveBeenCalled();
        expect(talk.snapshot().entries.filter((e) => e.from === 'person').map((e) => e.to.name)).toEqual(['Writer', 'Writer']);
        await new Promise((resolve) => setImmediate(resolve));
        expect(api.postTalk.mock.calls.map(([run, body]) => [run, body.agentId])).toEqual([[RUN, WRITER], [RUN, WRITER]]);
    });

    it('gives the tray\'s words to the running job, solo or team, and to the team picked only with no job', () => {
        expect(askTeamId(SHOP, { runId: RUN, team: SOLO })).toBeNull();
        expect(askTeamId(SHOP, { runId: RUN, team: { ...SOLO, teamId: BLOG } })).toBe(BLOG);
        expect(askTeamId(SHOP, { runId: null, team: SOLO })).toBe(SHOP);
        expect(askTeamId(null, { runId: null, team: null })).toBeNull();
    });

    it('asks from anywhere straight to that agent: no team to pick while the job runs', async () => {
        const running = await openAsk(SMALL);
        expect(running.byId('ask-to-row').hidden).toBe(true);
        await running.send('Keep it to one line.');
        expect(running.ask).toHaveBeenLastCalledWith('Keep it to one line.', null);

        const idle = await openAsk({ ...SMALL, jobPhase: 'idle', jobLive: false });
        expect(idle.byId('ask-to-row').hidden).toBe(false);
    });

    it('has the words for the job\'s card', () => {
        expect(strings.teams.openSolo).toBe('{name}: {line}. Open the job');
    });
});
