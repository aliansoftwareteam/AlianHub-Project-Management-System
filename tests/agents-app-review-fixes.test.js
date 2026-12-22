/* Small things found on review of the clean look: buttons that read alike, a time format of its own, a sentence twice and a button out of sight. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { loadRenderer } = require('./support/agentsRenderer');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');

const AGENT = '6f00000000000000000000c1';
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, teams: { phase: 'ok', list: [] }, jobs: { phase: 'idle' },
    agents: { phase: 'ok', list: [{ _id: AGENT, name: 'Planner', role: 'lead', on: true, mine: true }] },
};

const openApp = async (known) => {
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (known[name]) return known[name](...args);
                if (name.startsWith('on')) return undefined;
                return Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    await ui.settle();
    return ui;
};

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

describe('Today', () => {
    const early = new Date(2026, 11, 21, 13, 43).getTime();
    const late = new Date(2026, 11, 21, 16, 3).getTime();
    const days = {
        timeZone: 'UTC', from: '2026-12-15', to: '2026-12-21',
        agents: [{ agentId: AGENT, name: 'Planner', deleted: false, days: ['15', '16', '17', '18', '19', '20', '21'].map((d, i) => ({ date: `2026-12-${d}`, done: i === 6 ? 2 : 0, failed: 0, stopped: 0 })), total: { done: 2, failed: 0, stopped: 0 } }],
    };
    const local = [{ runId: 'r2', agentName: 'Planner', endedAt: late, state: 'done' }, { runId: 'r1', agentName: 'Planner', endedAt: early, state: 'done' }];

    const openToday = async () => {
        const ui = await openApp({ state: async () => STATE, days: async () => ({ outcome: 'ok', days }), recordings: async () => local });
        ui.goTo('today');
        await ui.settle();
        await ui.settle();
        return ui;
    };

    it('names each of a day\'s jobs by the time it finished, so its buttons do not read alike', async () => {
        const ui = await openToday();
        const bars = ui.byId('today-chart').querySelectorAll('.chart__bar');
        bars[bars.length - 1].click();
        const opens = ui.byId('today-day').querySelectorAll('.btn');
        expect(opens.map((b) => b.textContent)).toEqual([`Open the ${clock(late)} job`, `Open the ${clock(early)} job`]);
        opens.forEach((b) => expect(b.getAttribute('aria-label')).toBeNull());
    });

    it('starts each spoken name in the list of this computer\'s jobs with the words on its button', async () => {
        const ui = await openToday();
        const opens = ui.byId('today-here').querySelectorAll('.btn');
        expect(opens).toHaveLength(2);
        opens.forEach((b) => {
            expect(b.textContent).toBe(strings.today.openJob);
            expect(b.getAttribute('aria-label').startsWith(`${strings.today.openJob}: Planner, `)).toBe(true);
        });
    });
});

describe('Meet your agents', () => {
    it('keeps Start the team in sight at the foot of a short window, the way Connect keeps its button', () => {
        const css = fs.readFileSync(path.join(RENDERER, 'styles.css'), 'utf8');
        const rule = css.match(/([^{}]*#meet-start[^{}]*)\{([^}]*)\}/);
        expect(rule).not.toBeNull();
        expect(rule[1]).toMatch(/#connect-next/);
        expect(rule[2]).toMatch(/position:\s*sticky/);
        const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
        expect(html.slice(html.indexOf('id="view-meet"'))).toMatch(/<\/section>\s*<button class="btn btn--primary" type="button" id="meet-start">/);
    });
});
