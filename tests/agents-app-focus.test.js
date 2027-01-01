/* For a person who works with the keyboard: what has the focus keeps it when its list is drawn again, and a button that makes way for another hands it over. */
const strings = require('../agents-app/locales/en.json');
const { openApp, loadSmall, signedIn } = require('./support/agentsRenderer');

const ANNA = '6f00000000000000000000a1';
const BELLA = '6f00000000000000000000a2';
const TEAM = '6f00000000000000000000b1';
const RUN = '6f00000000000000000000c1';

const question = (proposalId, title) => ({ proposalId, runId: RUN, agentId: ANNA, agentName: 'Anna', title, text: title, where: { kind: 'task', name: 'Reply to Sam' }, yesKind: 'comment', undoable: true, createdAt: '2026-12-01T09:00:00.000Z' });
const agents = { phase: 'ok', list: [[ANNA, 'Anna'], [BELLA, 'Bella']].map(([_id, name]) => ({ _id, name, role: 'helper', on: true, mine: true, mayEdit: true, skills: [] })) };
const team = (more = {}) => ({ _id: TEAM, name: 'Support', description: '', openJobs: 0, agents: [{ _id: ANNA, name: 'Anna', role: 'lead' }], ...more });

beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] }));
afterEach(() => jest.useRealTimers());

describe('the focus stays on', () => {
    const open = async (page, state, answers = {}) => {
        const app = await openApp({ state: signedIn(state), answers });
        app.goTo(page);
        await app.settle();
        return { ...app, buttonsIn: (id) => app.byId(id).querySelectorAll('button') };
    };

    it('the question picked in the Inbox', async () => {
        const app = await open('needs', { questions: { phase: 'ok', list: [question('p1', 'Post this comment'), question('p2', 'Delete the old tasks')], count: 2 } });
        await app.press(app.buttonsIn('needs-list')[1]);
        expect(app.byId('needs-one').textContent).toContain('Delete the old tasks');
        expect(app.focused()).toBe(app.buttonsIn('needs-list')[1].textContent);
        expect(app.focused()).toContain('Delete the old tasks');
    });

    it('a team\'s card when what the card says changes', async () => {
        const app = await open('agents', { agents, teams: { phase: 'ok', list: [team()] } });
        const card = () => app.byId('teams-grid').querySelectorAll('.team-card').find((node) => node.textContent.includes('Support'));
        card().focus();
        await app.push(signedIn({ agents, teams: { phase: 'ok', list: [team({ name: 'Support at night' })] } }));
        expect(card().textContent).toContain('Support at night');
        expect(app.focused()).toBe(card().textContent);
    });

    it('another agent\'s tab while the team goes on working', async () => {
        const app = await open('agents', { agents }, { choices: (id) => ({ outcome: 'ok', choices: { agentId: id, agentName: '', kinds: [] } }) });
        await app.press(app.buttonsIn('agents-grid').find((button) => button.textContent === strings.agents.mayDo));
        const tab = () => app.buttonsIn('agent-tabs')[1];
        tab().focus();
        await app.push(signedIn({ agents, jobs: { phase: 'resting' } }));
        expect(tab().textContent).toContain('Bella');
        expect(app.focused()).toBe(tab().textContent);
    });

    it('the connector just picked', async () => {
        const connector = (key, name) => ({ key, name, status: 'ok', later: false, live: false, custom: false, tools: [], agents: [] });
        const app = await open('apps', { agents }, { apps: () => ({ outcome: 'ok', agents: [], apps: [connector('canva', 'Canva'), connector('notion', 'Notion')] }) });
        const row = (name) => app.byId('apps-list').querySelectorAll('.app-row').find((node) => node.textContent.includes(name));
        await app.press(row('Notion'));
        expect(app.byId('apps-detail').textContent).toContain('Notion');
        expect(app.focused()).toBe(row('Notion').textContent);
        await app.press(row('Canva'));
        expect(app.focused()).toBe(row('Canva').textContent);
    });

    it('a link in an answer when the next message comes in', async () => {
        const job = { runId: RUN, teamId: TEAM, teamName: 'Support', note: 'Answer Sam', left: [], atOnce: 3, roster: [{ key: 'lead', agentId: ANNA, name: 'Anna', role: 'lead' }] };
        const first = { id: 'e1', from: 'agent', agentKey: 'lead', agentName: 'Anna', text: 'See [the guide](https://example.com/guide).', at: 1800000000000 };
        const snapshot = (...entries) => ({ key: TEAM, jobKey: TEAM, entries });
        const app = await openApp({
            state: signedIn({ agents, teams: { phase: 'ok', list: [team()] }, jobs: { phase: 'working', runId: RUN, agentName: 'Anna', team: job } }),
            answers: { jobSteps: () => ({ runId: RUN, team: job, steps: [], lastStepAt: 0 }), talkState: () => snapshot(first) },
        });
        app.handlers.onGo('team');
        await app.settle();
        app.byId('talk-log').querySelectorAll('a')[0].focus();
        expect(app.focused()).toBe('the guide');
        app.handlers.onTalk(snapshot(first, { ...first, id: 'e2', text: 'Anything else?', at: first.at + 1000 }));
        await app.settle();
        expect(app.byId('talk-log').textContent).toContain('Anything else?');
        expect(app.focused()).toBe('the guide');
    });
});

describe('the focus goes over', () => {
    it('from Start to Stop when the try-out begins, and back when it is done', async () => {
        const state = (phase) => signedIn({ agents, setupDone: false, folderChosen: true, tryOut: { phase, steps: [], reply: 'Dear Maya' } });
        const app = await openApp({ state: state('idle') });
        await app.press(app.byId('connect-next'));
        expect(app.byId('view-meet').hidden).toBe(false);
        await app.press(app.byId('tryout-start'));
        await app.push(state('working'));
        expect(app.focused()).toBe(strings.tryOut.stop);
        await app.push(state('done'));
        expect(app.focused()).toBe(strings.tryOut.again);
    });

    it('from Pause everyone to Carry on in the window by the clock, and back', async () => {
        const state = (paused) => ({ phase: 'connected', paused, jobPhase: 'idle', members: [], liveTeamId: null, jobLive: false, teams: [], questions: [], shortcut: null, motion: true });
        const tray = await loadSmall({ kind: 'tray', answers: { state: () => state(false) } });
        await tray.press('tray-pause');
        tray.handlers.onState(state(true));
        expect([tray.called('pause').length, tray.focused()]).toEqual([1, 'tray-carry-on']);
        await tray.press('tray-carry-on');
        tray.handlers.onState(state(false));
        expect([tray.called('carryOn').length, tray.focused()]).toEqual([1, 'tray-pause']);
    });
});
