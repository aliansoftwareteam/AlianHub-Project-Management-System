/* AlianHub Agents task 139 part 6: "Open in AlianHub" on an agent's page and on each app. */
const strings = require('../agents-app/locales/en.json');
const { alianhubLink } = require('../agents-app/main/helpers/alianhubLinks');
const { loadRenderer } = require('./support/agentsRenderer');

const LOCAL = 'http://localhost:4000';
const COMPANY = '6f00000000000000000000f1';
const WRITER = '6f00000000000000000000a1';
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: LOCAL, workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, teams: { phase: 'ok', list: [] }, jobs: { phase: 'idle' },
    agents: { phase: 'ok', list: [{ _id: WRITER, name: 'Writer', role: 'lead', on: true, mine: true }] },
};
const APPS = {
    agents: [{ agentId: WRITER, name: 'Writer' }],
    apps: [
        { key: 'slack', name: 'Slack', status: 'ok', later: false, agents: [{ agentId: WRITER, name: 'Writer', on: true, partly: false }] },
        { key: 'web-browser', name: 'Web browser', status: 'later', later: true, agents: [{ agentId: WRITER, name: 'Writer', on: false, partly: false }] },
    ],
};

const openApp = async ({ opened = { ok: true } } = {}) => {
    const openInAlianHub = jest.fn(async () => opened);
    const known = {
        state: async () => STATE,
        apps: async () => ({ outcome: 'ok', ...APPS }),
        choices: async (id) => ({ outcome: 'ok', choices: { agentId: id, agentName: 'Writer', kinds: [] } }),
        openInAlianHub,
    };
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
    const press = async (node) => { node.click(); await ui.settle(); };
    return { ui, press, openInAlianHub };
};

const openAgentPage = async (setup) => {
    const app = await openApp(setup);
    const row = app.ui.byId('agents-grid').querySelectorAll('.agent').find((item) => item.querySelectorAll('.agent__name').some((n) => n.id === `agent-${WRITER}-name`));
    await app.press(row.querySelectorAll('button').find((b) => b.textContent === strings.agents.mayDo));
    return app;
};

const openAppsPage = async (setup) => {
    const app = await openApp(setup);
    app.ui.goTo('apps');
    await app.ui.settle();
    return app;
};
const opener = (ui) => ui.byId('apps-detail').querySelectorAll('.apps__open')[0] || null;
const pickApp = async ({ ui, press }, name) => press(ui.byId('apps-list').querySelectorAll('.app-tile').find((tile) => tile.textContent.startsWith(name.charAt(0)) && tile.textContent.includes(name)));

describe('the address of an agent and of an app in AlianHub', () => {
    it('leads to the agent\'s own settings page and to the app\'s page', () => {
        expect(alianhubLink('agent', { workspace: LOCAL, companyId: COMPANY, id: WRITER })).toBe(`${LOCAL}/#/${COMPANY}/ai/agent/${WRITER}`);
        expect(alianhubLink('app', { workspace: 'https://pm.example.com/hub/', companyId: COMPANY, id: 'google_drive' })).toBe(`https://pm.example.com/hub/#/${COMPANY}/ai/customize/connectors/google_drive`);
        expect(alianhubLink('app', { workspace: LOCAL, companyId: COMPANY, id: 'custom:7a' })).toBe(`${LOCAL}/#/${COMPANY}/ai/customize/connectors/custom%3A7a`);
    });

    it('gives no address for an id that is not one, and leaves the Inbox as it was', () => {
        ['', 'abc', `${WRITER}0`, '../settings', 7, null].forEach((id) => expect(alianhubLink('agent', { workspace: LOCAL, companyId: COMPANY, id })).toBeNull());
        ['', '../x', 'a/b', 'a b', '-x', 'x'.repeat(101), ['slack']].forEach((id) => expect(alianhubLink('app', { workspace: LOCAL, companyId: COMPANY, id })).toBeNull());
        expect(alianhubLink('agent', { workspace: 'javascript:alert(1)', companyId: COMPANY, id: WRITER })).toBeNull();
        expect(alianhubLink('agent', { workspace: LOCAL, companyId: '../x', id: WRITER })).toBeNull();
        expect(alianhubLink('inbox', { workspace: LOCAL, companyId: COMPANY, id: 'ignored' })).toBe(`${LOCAL}/#/${COMPANY}/inbox?tab=approval`);
    });
});

describe('Open in AlianHub on an agent\'s page', () => {
    it('opens the agent in AlianHub', async () => {
        const { ui, press, openInAlianHub } = await openAgentPage();
        const button = ui.byId('agent-alianhub');
        expect(button.hidden).toBe(false);
        expect(ui.document.querySelectorAll('[data-i18n="agent.openInAlianHub"]').map((label) => label.textContent)).toEqual([strings.agent.openInAlianHub]);
        expect(button.getAttribute('aria-label')).toBe('Open Writer in AlianHub');
        await press(button);
        expect(openInAlianHub).toHaveBeenCalledWith('agent', WRITER);
        expect(ui.byId('agent-message').hidden).toBe(true);
    });

    it('says so when AlianHub could not be opened', async () => {
        const { ui, press } = await openAgentPage({ opened: { ok: false } });
        await press(ui.byId('agent-alianhub'));
        expect(ui.byId('agent-message').hidden).toBe(false);
        expect(ui.byId('agent-message').textContent).toBe(strings.agent.openFailed);
    });
});

describe('Open in AlianHub on each app', () => {
    it('opens the app\'s page in AlianHub', async () => {
        const app = await openAppsPage();
        const button = opener(app.ui);
        expect(button.textContent).toBe(strings.apps.openInAlianHub);
        expect(button.getAttribute('aria-label')).toBe('Open Slack in AlianHub');
        await app.press(button);
        expect(app.openInAlianHub).toHaveBeenCalledWith('app', 'slack');
        expect(app.ui.byId('apps-detail').textContent).not.toContain(strings.apps.openFailed);
    });

    it('says so when AlianHub could not be opened', async () => {
        const app = await openAppsPage({ opened: null });
        await app.press(opener(app.ui));
        expect(app.ui.byId('apps-detail').textContent).toContain(strings.apps.openFailed);
    });

    it('offers no button for an app that AlianHub has no page for yet', async () => {
        const app = await openAppsPage();
        await pickApp(app, 'Web browser');
        expect(app.ui.byId('apps-detail').textContent).toContain(strings.apps.laterBody);
        expect(opener(app.ui)).toBeNull();
    });
});
