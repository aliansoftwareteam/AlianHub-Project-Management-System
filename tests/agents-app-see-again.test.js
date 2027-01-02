/* Claude Code may start a helper of its own, which is in no team: the job still plays again to its end, and the helper gets a plain name. */
const strings = require('../agents-app/locales/en.json');
const { openApp, signedIn } = require('./support/agentsRenderer');

const RUN = '6f00000000000000000000c1';
const TEAM = {
    runId: RUN, teamId: '6f00000000000000000000b1', teamName: 'Support', note: 'Answer Sam', left: [], atOnce: 3,
    roster: [{ key: 'lead', agentId: '6f00000000000000000000a1', name: 'Anna', role: 'lead' }, { key: 'writer', agentId: '6f00000000000000000000a2', name: 'Bella', role: 'helper' }],
};
const OWN_HELPER = 'general-purpose';
const step = (agent, kind, more = {}) => ({ type: 'step', agent, kind, ...more });
const stepsWith = (helper) => [
    step('lead', 'helperStarts', { helper, text: 'Look through the notes' }), step(helper, 'reading', { file: 'notes.md' }), step(helper, 'helperDone'),
    step('lead', 'writing', { file: 'answer.md' }), step('lead', 'jobDone'),
];

const closeUps = (app) => app.byId('team-faces').querySelectorAll('.member__open').map((button) => button.textContent);
const names = (app) => app.byId('team-faces').querySelectorAll('.member__name').map((name) => name.children[0].textContent);
const lines = (app) => app.byId('team-faces').querySelectorAll('.member__line').map((line) => line.textContent);

beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] }));
afterEach(() => jest.useRealTimers());

describe('a finished job played again', () => {
    it.each([['a helper of the team', 'writer', ['Anna', 'Bella']], ['a helper of Claude Code\'s own', OWN_HELPER, ['Anna', 'Bella', 'Extra helper']]])('runs to its end with %s', async (who, helper, team) => {
        const steps = stepsWith(helper);
        const app = await openApp({
            answers: {
                recordings: () => [{ runId: RUN, agentName: 'Anna', state: 'done', endedAt: 1800000000000 }],
                result: () => ({ outcome: 'ok', local: { state: 'done', agentName: 'Anna', stepCount: steps.length }, lessons: { list: [] }, job: { status: 'done', result: 'Done', agents: [{ name: 'Anna', role: 'lead', actions: [] }] } }),
                recording: () => ({ runId: RUN, team: TEAM, steps }),
            },
        });
        const play = async () => { app.tick(); app.paint(); await app.settle(); };
        app.goTo('today');
        await app.settle();
        await app.settle();
        await app.press(app.byId('today-here').querySelectorAll('button')[0]);
        expect(app.byId('result-again').hidden).toBe(false);
        await app.press(app.byId('result-again'));
        expect(app.byId('team-title').textContent).toBe(strings.team.replaying);
        expect(names(app)).toEqual(['Anna', 'Bella']);

        for (let n = 0; n < steps.length; n += 1) await play();
        expect(names(app)).toEqual(team);
        expect(lines(app)).toEqual(team.map(() => strings.team.line.done));
        expect(closeUps(app)).toEqual([]);
        await play();
        expect(app.byId('team-title').textContent).toBe(strings.team.title.done);
        expect(app.byId('team-to-now').hidden).toBe(true);
    });
});

describe('a job going on', () => {
    it('names a helper of Claude Code\'s own in plain words, with the team and up close', async () => {
        const app = await openApp({
            state: signedIn({ jobs: { phase: 'working', runId: RUN, agentName: 'Anna', team: TEAM } }),
            answers: { jobSteps: () => ({ runId: RUN, team: TEAM, steps: stepsWith(OWN_HELPER).slice(0, 2), lastStepAt: Date.now() }) },
        });
        app.handlers.onGo('team');
        await app.settle();
        expect(closeUps(app)).toEqual(['Anna', 'Bella', 'Extra helper']);
        expect(lines(app)[0]).toBe('Waiting for Extra helper');
        expect(app.byId('team-title').textContent).toBe('Extra helper is on it');
        await app.press(app.byId('team-faces').querySelectorAll('.member__open')[2]);
        expect(app.byId('page-closeUp').hidden).toBe(false);
        expect(app.byId('closeup-title').textContent).toBe('Extra helper');
        expect(app.document.querySelectorAll('[id]').some((node) => node.textContent.includes(OWN_HELPER))).toBe(false);
    });
});
