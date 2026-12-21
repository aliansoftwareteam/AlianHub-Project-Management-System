/* AlianHub Agents 7.2: "Make a team" suggests a team and saves nothing until the person presses Save. */
const { loadRenderer } = require('./support/agentsRenderer');
const { createApi } = require('../agents-app/main/helpers/api');

const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] }, jobs: {},
};

const DRAFT = {
    outcome: 'ok',
    data: {
        name: 'Blog team', folderName: 'blog-team',
        lead: { existing: true, agentId: '6f0000000000000000000a01', ref: '6f0000000000000000000a01', name: 'Planner' },
        helpers: [
            { existing: true, agentId: '6f0000000000000000000a02', ref: '6f0000000000000000000a02', name: 'Writer' },
            { existing: false, agentId: null, ref: 'new:checker', name: 'Checker' },
        ],
        newAgents: [{ key: 'checker', name: 'Checker' }],
    },
};

const fakeAgents = () => {
    const calls = [];
    const known = {
        state: async () => STATE,
        talkState: async () => null,
        draftTeam: async () => DRAFT,
        saveTeam: async () => ({ outcome: 'ok', data: { team: { name: 'Blog team' } } }),
    };
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                calls.push(name);
                if (known[name]) return known[name](...args);
                return name.startsWith('on') ? undefined : Promise.resolve(null);
            };
        },
    });
    return { agents, calls };
};

const draftShown = async () => {
    const { agents, calls } = fakeAgents();
    const ui = loadRenderer({ agents });
    await ui.settle();
    ui.goTo('newTeam');
    expect(ui.byId('page-newTeam').hidden).toBe(false);
    ui.byId('new-words').value = 'Plan, write and check a blog post about our launch';
    ui.submit('new-form');
    await ui.settle();
    expect(calls).toEqual(expect.arrayContaining(['onState', 'draftTeam']));
    expect(ui.byId('new-draft').hidden).toBe(false);
    expect(ui.byId('new-members').children).toHaveLength(3);
    return { ui, calls };
};

const SAVES = /^(saveTeam|giveTeamJob|switchAgent|saveChoices|switchApp|addLesson)$/;

describe('7.2 nothing is saved before yes', () => {
    it('showing a suggestion asks only for the draft', async () => {
        const { calls } = await draftShown();
        expect(calls.filter((name) => SAVES.test(name))).toEqual([]);
    });

    it('leaving screen 10 for another page saves nothing', async () => {
        const { ui, calls } = await draftShown();
        ui.goTo('agents');
        await ui.settle();
        expect(ui.byId('page-newTeam').hidden).toBe(true);
        expect(calls.filter((name) => SAVES.test(name))).toEqual([]);
    });

    it('closing the window saves nothing: no close, hide or unload handler sends the team', async () => {
        const { ui, calls } = await draftShown();
        ['beforeunload', 'pagehide', 'unload', 'visibilitychange', 'blur'].forEach((type) => ui.fire(type));
        await ui.settle();
        expect(calls.filter((name) => SAVES.test(name))).toEqual([]);
    });

    it('only Save sends the team', async () => {
        const { ui, calls } = await draftShown();
        ui.submit('new-draft');
        await ui.settle();
        expect(calls.filter((name) => SAVES.test(name))).toEqual(['saveTeam']);
    });

    it('the draft call goes to /teams/draft and nowhere that saves', async () => {
        const sent = [];
        const fetchImpl = jest.fn(async (url, options) => {
            sent.push({ url, method: options.method });
            return { ok: true, status: 200, json: async () => ({ status: true, data: DRAFT.data }) };
        });
        const secrets = { accessToken: () => 'access-for-the-test', refreshToken: () => 'refresh-for-the-test', companyId: () => 'c1', computerId: () => 'pc1', save: () => {}, clear: () => {} };
        const api = createApi({ fetchImpl, secrets, workspace: () => 'http://localhost:4000' });
        await api.draftTeam('Plan, write and check a blog post');
        expect(sent).toEqual([{ url: 'http://localhost:4000/api/v2/agents/teams/draft', method: 'POST' }]);
    });
});
