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
        expect(opens.map((b) => b.textContent)).toEqual(['Open the 16:03 job', 'Open the 13:43 job']);
        opens.forEach((b) => expect(b.getAttribute('aria-label')).toBeNull());
    });

    it('starts each spoken name in the list of this computer\'s jobs with the words on its button, and gives its time in 24 hours', async () => {
        const ui = await openToday();
        const opens = ui.byId('today-here').querySelectorAll('.btn');
        expect(opens).toHaveLength(2);
        opens.forEach((b) => {
            expect(b.textContent).toBe(strings.today.openJob);
            expect(b.getAttribute('aria-label').startsWith(`${strings.today.openJob}: Planner, `)).toBe(true);
        });
        expect(opens[0].getAttribute('aria-label')).toMatch(/16:03$/);
        expect(ui.byId('today-here').textContent).not.toMatch(/\b[AP]M\b/);
    });
});

describe('every time is in 24 hours, as on the agreed screens', () => {
    const PREFS = { stayAwake: true, byClock: true, sounds: false, quiet: { on: true, from: '20:00', to: '09:00' } };
    const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

    const openSettings = async (prefs, setPrefs = async () => ({ ok: true })) => {
        const ui = await openApp({ state: async () => ({ ...STATE, prefs }), setPrefs });
        ui.goTo('settings');
        await ui.settle();
        return ui;
    };

    it('offers quiet hours as 24-hour times, every half hour, with the saved ones chosen', async () => {
        const ui = await openSettings(PREFS);
        ['quiet-from', 'quiet-to'].forEach((id) => {
            expect(ui.byId(id).tagName.toLowerCase()).toBe('select');
            expect(ui.byId(id).children.map((option) => option.textContent)).toEqual(HALF_HOURS);
            expect(ui.byId(id).children.map((option) => option.getAttribute('value'))).toEqual(HALF_HOURS);
        });
        expect(ui.byId('quiet-from').value).toBe('20:00');
        expect(ui.byId('quiet-to').value).toBe('09:00');
    });

    it('keeps a saved time that is not on the half hour, in its place in the list', async () => {
        const ui = await openSettings({ ...PREFS, quiet: { on: true, from: '22:15', to: '07:00' } });
        const times = ui.byId('quiet-from').children.map((option) => option.textContent);
        expect(times).toHaveLength(49);
        expect(times.slice(44, 47)).toEqual(['22:00', '22:15', '22:30']);
        expect(ui.byId('quiet-from').value).toBe('22:15');
        expect(ui.byId('quiet-to').children).toHaveLength(48);
    });

    it('saves the chosen times as they are listed', async () => {
        const setPrefs = jest.fn(async () => ({ ok: true }));
        const ui = await openSettings(PREFS, setPrefs);
        ui.byId('quiet-from').value = '21:30';
        ui.byId('quiet-from').dispatchEvent({ type: 'change' });
        await ui.settle();
        expect(setPrefs).toHaveBeenCalledWith({ quiet: { on: true, from: '21:30', to: '09:00' } });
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

describe('Apps', () => {
    it('says once, under the page title, that every app is reached through AlianHub', async () => {
        const apps = { agents: [{ agentId: AGENT, name: 'Planner' }], apps: [{ key: 'slack', name: 'Slack', status: 'ok', later: false, agents: [{ agentId: AGENT, name: 'Planner', on: true, partly: false }] }] };
        const ui = await openApp({ state: async () => STATE, apps: async () => ({ outcome: 'ok', ...apps }) });
        ui.goTo('apps');
        await ui.settle();
        const intro = ui.document.querySelectorAll('[data-i18n="apps.intro"]');
        expect(intro).toHaveLength(1);
        expect(intro[0].textContent).toBe(strings.apps.intro);
        expect(ui.byId('apps-detail').textContent).toContain('Slack');
        expect(ui.byId('apps-detail').textContent).toContain(strings.apps.addInAlianHub);
        expect(ui.byId('apps-detail').textContent).not.toContain(strings.apps.intro);
    });
});
