/* AlianHub Agents 8.3: with no reported step for 3 minutes the team screen says so and stops moving; the next step clears it. */
const strings = require('../agents-app/locales/en.json');
const { loadRenderer } = require('./support/agentsRenderer');

const T0 = 1800000000000;
const MINUTE = 60 * 1000;
const ROSTER = [{ key: 'lead', name: 'Planner', role: 'lead' }, { key: 'writer', name: 'Writer', role: 'helper' }];
const TEAM = { runId: 'run-1', teamId: 'team-1', teamName: 'Blog team', note: '', roster: ROSTER, left: [], atOnce: 3 };
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] },
    jobs: { phase: 'working', runId: 'run-1', team: TEAM },
};

const openTeamScreen = async () => {
    const handlers = {};
    const known = {
        state: async () => STATE,
        talkState: async () => null,
        jobSteps: async () => ({ runId: 'run-1', team: TEAM, steps: [{ type: 'step', agent: 'lead', kind: 'reading', file: 'brief.txt' }], lastStepAt: T0 }),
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
    handlers.onGo('team');
    await ui.settle();
    return { ui, handlers };
};

const looksSlow = (ui) => {
    ui.tick();
    return { said: !ui.byId('team-slow').hidden, still: ui.byId('team-stage').classList.contains('stage--still') };
};

describe('8.3 taking longer than usual', () => {
    it('stays quiet up to 3 minutes after the last step', async () => {
        const { ui } = await openTeamScreen();
        expect(ui.byId('page-team').hidden).toBe(false);
        ui.clock.now = T0 + 3 * MINUTE - 1000;
        expect(looksSlow(ui)).toEqual({ said: false, still: false });
    });

    it('says so and stops moving after 3 minutes with no step, and a new step clears it', async () => {
        const { ui, handlers } = await openTeamScreen();
        ui.clock.now = T0 + 3 * MINUTE + 1000;
        expect(looksSlow(ui)).toEqual({ said: true, still: true });
        expect(ui.byId('team-slow').textContent).toBe(strings.team.slow);

        ui.clock.now += 10 * MINUTE;
        expect(looksSlow(ui)).toEqual({ said: true, still: true });

        handlers.onStep({ runId: 'run-1', step: { type: 'step', agent: 'writer', kind: 'writing', file: 'post.md' } });
        ui.paint();
        expect(looksSlow(ui)).toEqual({ said: false, still: false });

        ui.clock.now += 3 * MINUTE + 1000;
        expect(looksSlow(ui)).toEqual({ said: true, still: true });
    });

    it('a step for another run does not count', async () => {
        const { ui, handlers } = await openTeamScreen();
        ui.clock.now = T0 + 4 * MINUTE;
        handlers.onStep({ runId: 'run-other', step: { type: 'step', agent: 'lead', kind: 'reading' } });
        ui.paint();
        expect(looksSlow(ui).said).toBe(true);
    });
});
