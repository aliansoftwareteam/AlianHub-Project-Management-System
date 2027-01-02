/* AlianHub Agents: start a team from AlianHub's ready-made teams. */
const strings = require('../agents-app/locales/en.json');
const { catalogueOf, ROLE_KEY } = require('../agents-app/main/helpers/readyTeams');
const { createApi } = require('../agents-app/main/helpers/api');
const { teamSaveOf } = require('../agents-app/main/helpers/agentEdits');
const ReadyTeams = require('../agents-app/renderer/readyTeams');
const { loadRenderer } = require('./support/agentsRenderer');

const LOCAL = 'http://localhost:4000';
const SAM = '6f00000000000000000000c1';

const role = (key, name, over = {}) => ({ key, name, summary: `${name} does this part.`, agent: null, ...over });
const ENGINEERING = {
    key: 'engineering',
    roles: [
        role('it-company/tech-lead', 'Tech Lead'), role('it-company/release-manager', 'Release Manager'), role('it-company/change-checklist', 'Change Checklist'),
        role('it-company/regression-watch', 'Regression Watch'), role('it-company/qa-engineer', 'QA Engineer'), role('it-company/bug-triager', 'Bug Triager'),
        role('it-company/code-reviewer', 'Code Reviewer'), role('it-company/incident-scribe', 'Incident Scribe'), role('it-company/documentation-writer', 'Documentation Writer'),
    ],
};
const SUPPORT = { key: 'support', roles: [role('it-company/support-lead', 'Support Lead', { agent: { _id: SAM, name: 'Sam' } }), role('it-company/support-agent', 'Support Agent')] };
const ALONE = { key: 'finance', roles: [role('it-company/invoice-preparer', 'Invoice Preparer')] };
const CREATIVE = { key: 'creative', roles: [role('agency/agency-design-lead', 'Agency Design Lead'), role('agency/seo-specialist', 'SEO Specialist')] };
const CATALOGUE = { kinds: [{ key: 'it-company', teams: [ENGINEERING, SUPPORT, ALONE] }, { key: 'agency', teams: [CREATIVE] }] };
const copy = (value) => JSON.parse(JSON.stringify(value));

describe('the ready-made teams AlianHub sends', () => {
    it('keep only the shapes the window knows, every text trimmed to size', () => {
        const sent = {
            kinds: [
                { key: 'it-company', teams: [
                    { key: 'support', roles: [
                        { key: 'it-company/support-lead', name: '  Support   Lead ', summary: 'x'.repeat(400), agent: { _id: SAM, name: 'Sam' } },
                        { key: 'it-company/support-agent', name: 'Support Agent', summary: 3, agent: { _id: 'not-an-id', name: 'Eve' } },
                        { key: '../../etc', name: 'Sneaky' }, { key: 'it-company/no-name', name: ' ' }, null,
                    ] },
                    { key: 'empty', roles: [] }, { key: 'Bad Key', roles: [{ key: 'it-company/a', name: 'A' }] },
                ] },
                { key: 'nothing-left', teams: [{ key: 'gone', roles: [{ key: 'x', name: 'X' }] }] }, { key: '<b>', teams: [] }, 'agency',
            ],
        };
        expect(catalogueOf(sent)).toEqual({
            kinds: [{ key: 'it-company', teams: [{ key: 'support', roles: [
                { key: 'it-company/support-lead', name: 'Support Lead', summary: 'x'.repeat(280), agent: { _id: SAM, name: 'Sam' } },
                { key: 'it-company/support-agent', name: 'Support Agent', summary: '', agent: null },
            ] }] }],
        });
        expect(catalogueOf(null)).toEqual({ kinds: [] });
        expect(['it-company/tech-lead', 'agency/seo-specialist'].every((key) => ROLE_KEY.test(key))).toBe(true);
        expect(['../x', 'a/b/c', 'A/b', 'a/', '/b', 'a b/c'].some((key) => ROLE_KEY.test(key))).toBe(false);
    });

    it('come from AlianHub\'s own list of roles by kind of company and team', async () => {
        const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
        const apiWith = (answer) => {
            const fetchImpl = jest.fn(async () => answer);
            const secrets = { accessToken: () => 'a.b.c', refreshToken: () => null, userId: () => 'u1', setSession: () => ({ persisted: true }) };
            return { api: createApi({ fetchImpl, secrets, workspace: () => LOCAL }), fetchImpl };
        };
        const ok = apiWith(reply(200, { status: true, data: copy(CATALOGUE) }));
        expect(await ok.api.readyMadeTeams()).toEqual({ outcome: 'ok', ...CATALOGUE });
        expect(ok.fetchImpl.mock.calls[0][0]).toBe(`${LOCAL}/api/v2/agents/teams/ready-made`);
        expect(ok.fetchImpl.mock.calls[0][1]).toEqual(expect.objectContaining({ method: 'GET' }));
        expect(await apiWith(reply(403, { status: false })).api.readyMadeTeams()).toEqual({ outcome: 'refused', kinds: [] });
        expect(await apiWith(reply(404, { status: false })).api.readyMadeTeams()).toEqual({ outcome: 'gone', kinds: [] });
    });
});

describe('a new team as the window may send it', () => {
    it('carries each new agent\'s role only when it is one of AlianHub\'s role keys', () => {
        const saved = teamSaveOf({
            name: 'Engineering', description: '  Builds it. ', folderName: 'Eng', leadId: 'new:tech-lead', helperIds: ['new:qa-engineer', SAM, 'new:Bad Key', 'not-an-id'],
            newAgents: [
                { key: 'tech-lead', name: 'Tech Lead', role: 'it-company/tech-lead' },
                { key: 'qa-engineer', name: 'Q'.repeat(70), role: '../../etc/passwd' },
                { key: 'k'.repeat(50), name: 'Odd', role: 'it-company/A' },
                { key: 'writer', name: 'Writer', description: 'Writes.', role: `a/${'b'.repeat(130)}` },
                { key: 3, name: 'No key' }, null,
            ],
        });
        expect(saved).toEqual({
            name: 'Engineering', description: 'Builds it.', folderName: 'Eng', leadId: 'new:tech-lead', helperIds: ['new:qa-engineer', SAM],
            newAgents: [
                { key: 'tech-lead', name: 'Tech Lead', role: 'it-company/tech-lead' },
                { key: 'qa-engineer', name: 'Q'.repeat(60) },
                { key: 'k'.repeat(40), name: 'Odd' },
                { key: 'writer', name: 'Writer', description: 'Writes.' },
            ],
        });
        expect(teamSaveOf({ name: 'Mail', leadId: 'nobody', helperIds: 'x' })).toEqual({ name: 'Mail', leadId: '', helperIds: [] });
        expect(teamSaveOf(null)).toBeNull();
        expect(teamSaveOf('team')).toBeNull();
    });
});

describe('a ready-made team as a draft', () => {
    const ownLine = (r) => `yours: ${r.name}`;

    it('shows a card only for a team of two roles or more', () => {
        expect(ReadyTeams.cardsOf(CATALOGUE.kinds[0]).map((team) => team.key)).toEqual(['engineering', 'support']);
        expect(ReadyTeams.cardsOf(null)).toEqual([]);
    });

    it('makes the lead lead and the next five help, and keeps the rest to add', () => {
        const draft = ReadyTeams.draftOf(CATALOGUE.kinds[0], ENGINEERING, { ownLine });
        expect(draft.lead).toEqual({ ref: 'new:tech-lead', agentId: null, newKey: 'tech-lead', name: 'Tech Lead', description: 'Tech Lead does this part.', existing: false, role: 'it-company/tech-lead', roleName: 'Tech Lead', renaming: false });
        expect(draft.helpers.map((h) => h.name)).toEqual(['Release Manager', 'Change Checklist', 'Regression Watch', 'QA Engineer', 'Bug Triager']);
        expect(draft.ready).toEqual({ kind: 'it-company', team: 'engineering' });
        expect(ReadyTeams.leftovers(CATALOGUE, draft).map((r) => r.name)).toEqual(['Code Reviewer', 'Incident Scribe', 'Documentation Writer']);
        expect(ReadyTeams.isFull(draft)).toBe(true);
        expect(ReadyTeams.add(draft, ENGINEERING.roles[6])).toBeNull();
        draft.helpers.pop();
        expect(ReadyTeams.add(draft, ENGINEERING.roles[1])).toBeNull();
        expect(ReadyTeams.add(draft, CREATIVE.roles[1])).toEqual(expect.objectContaining({ ref: 'new:seo-specialist', role: 'agency/seo-specialist' }));
        expect(ReadyTeams.isFull(draft)).toBe(true);
        const left = ReadyTeams.addable(CATALOGUE, draft);
        expect(left.map((group) => group.kind.key)).toEqual(['it-company', 'agency']);
        expect(left.flatMap((group) => group.choices.map((choice) => choice.role.key))).not.toContain('agency/seo-specialist');
        expect(left.flatMap((group) => group.choices.map((choice) => choice.role.key))).toContain('it-company/bug-triager');
    });

    it('lists the team\'s own kind of company first among the roles to add', () => {
        const strategy = { key: 'strategy', roles: [role('agency/brand-strategist', 'Brand Strategist')] };
        const wider = { kinds: [CATALOGUE.kinds[0], { key: 'agency', teams: [CREATIVE, strategy] }] };
        const draft = ReadyTeams.draftOf(wider.kinds[1], CREATIVE, { ownLine });
        const groups = ReadyTeams.addable(wider, draft);
        expect(groups.map((group) => group.kind.key)).toEqual(['agency', 'it-company']);
        expect(groups[0].choices).toEqual([{ team: strategy, role: strategy.roles[0] }]);
    });

    it('offers a role the person\'s own agent already plays as that agent', () => {
        const draft = ReadyTeams.draftOf(CATALOGUE.kinds[0], SUPPORT, { ownLine });
        expect(draft.lead).toEqual(expect.objectContaining({ ref: SAM, agentId: SAM, newKey: null, name: 'Sam', existing: true, description: 'yours: Support Lead', role: 'it-company/support-lead' }));
        expect(ReadyTeams.findRole(CATALOGUE, 'agency/seo-specialist')).toEqual({ kind: CATALOGUE.kinds[1], team: CREATIVE, role: CREATIVE.roles[1] });
        expect(ReadyTeams.findRole(CATALOGUE, 'agency/nobody')).toBeNull();
    });

    it('names a kind or team the words don\'t know yet, and lists names in plain words', () => {
        expect(ReadyTeams.labelOf('sales-orders')).toBe('Sales orders');
        expect(ReadyTeams.listOf(['A', 'B', 'C'])).toBe('A, B, and C');
        expect(ReadyTeams.listOf(['A'])).toBe('A');
    });
});

const openApp = async (known = {}) => {
    const handlers = {};
    const calls = [];
    const answers = {
        state: async () => ({
            phase: 'connected', setupDone: true, setupStep: 'done', workspace: LOCAL, workspaceName: 'Acme', claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' },
            jobs: { phase: 'idle' }, questions: { phase: 'ok', list: [], count: 0 }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] },
        }),
        readyMadeTeams: async () => ({ outcome: 'ok', ...copy(CATALOGUE) }),
        saveTeam: async () => ({ outcome: 'ok', data: { team: { name: 'Engineering', waitingForAdmin: true } } }),
        ...known,
    };
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (name.startsWith('on')) { handlers[name] = args[0]; return undefined; }
                calls.push([name, ...args]);
                return answers[name] ? answers[name](...args) : Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    await ui.settle();
    const open = async () => { ui.goTo('newTeam'); await ui.settle(); };
    const cards = () => ui.byId('new-ready-cards').querySelectorAll('.ready-card');
    const card = (name) => cards().find((c) => c.querySelector('.ready-card__name').textContent === name);
    const pick = async (name) => { card(name).click(); await ui.settle(); };
    const members = () => ui.byId('new-members').querySelectorAll('.draft__member').map((m) => m.querySelector('.draft__name').textContent);
    const also = () => ui.byId('new-also').querySelectorAll('button');
    return { ui, calls, open, cards, card, pick, members, also };
};

describe('New team in the window', () => {
    it('asks AlianHub for its ready-made teams when it opens, and shows a card for each team of a kind of company, its lead first', async () => {
        const { ui, calls, open, cards } = await openApp();
        await open();
        expect(calls.filter(([name]) => name === 'readyMadeTeams')).toHaveLength(1);
        expect(ui.byId('new-ready-kind-part').hidden).toBe(false);
        expect(ui.byId('new-ready-kind').querySelectorAll('option').map((o) => [o.getAttribute('value'), o.textContent])).toEqual([['it-company', 'IT company'], ['agency', 'Agency']]);
        expect(cards().map((c) => c.querySelector('.ready-card__name').textContent)).toEqual(['Engineering', 'Support']);
        const engineering = cards()[0];
        expect(engineering.querySelector('.pill').textContent).toBe('9 roles');
        expect(engineering.querySelector('.ready-card__lead').textContent).toBe('Tech Lead leads');
        expect(engineering.querySelector('.ready-card__roles').textContent).toBe('Release Manager, Change Checklist, Regression Watch, QA Engineer, Bug Triager, Code Reviewer, Incident Scribe, and Documentation Writer');
        expect(engineering.getAttribute('aria-label')).toMatch(/^Start from Engineering: Tech Lead leads Release Manager/);
        ui.byId('new-ready-kind').value = 'agency';
        ui.byId('new-ready-kind').dispatchEvent({ type: 'change' });
        expect(cards().map((c) => c.querySelector('.ready-card__name').textContent)).toEqual(['Creative']);
        ui.goTo('agents');
        await open();
        expect(calls.filter(([name]) => name === 'readyMadeTeams')).toHaveLength(2);
        expect(cards().map((c) => c.querySelector('.ready-card__name').textContent)).toEqual(['Creative']);
    });

    it('fills in the team from a card: its name, what it is for, the lead and five helpers, with the rest to add', async () => {
        const { ui, open, pick, members, also } = await openApp();
        await open();
        await pick('Engineering');
        expect(ui.byId('new-draft').hidden).toBe(false);
        expect(ui.byId('new-name').value).toBe('Engineering');
        expect(ui.byId('new-description').value).toBe('Engineering (IT company). Tech Lead leads Release Manager, Change Checklist, Regression Watch, QA Engineer, and Bug Triager.');
        expect(members()).toEqual(['Tech Lead', 'Release Manager', 'Change Checklist', 'Regression Watch', 'QA Engineer', 'Bug Triager']);
        expect(ui.byId('new-members').querySelectorAll('.draft__body')[0].textContent).toBe('Tech Lead does this part.');
        expect(ui.byId('new-more').hidden).toBe(false);
        expect(also().map((b) => b.textContent)).toEqual(['Add Code Reviewer', 'Add Incident Scribe', 'Add Documentation Writer']);
        expect(also().every((b) => b.disabled)).toBe(true);
        expect(ui.byId('new-add-role').disabled).toBe(true);
        expect(ui.byId('new-add-role-button').disabled).toBe(true);
        expect(ui.byId('new-full').hidden).toBe(false);
    });

    it('lets you swap helpers and add any other role, and the description follows the roles until you write your own', async () => {
        const { ui, open, pick, members, also } = await openApp();
        await open();
        await pick('Engineering');
        const removeOf = (name) => ui.byId('new-members').querySelectorAll('.draft__member').find((m) => m.querySelector('.draft__name').textContent === name).querySelector('.draft__remove');
        removeOf('Change Checklist').click();
        await ui.settle();
        expect(ui.byId('new-full').hidden).toBe(true);
        expect(also().map((b) => [b.textContent, b.disabled])).toEqual([['Add Change Checklist', false], ['Add Code Reviewer', false], ['Add Incident Scribe', false], ['Add Documentation Writer', false]]);
        expect(ui.byId('new-description').value).toMatch(/Release Manager, Regression Watch, QA Engineer, and Bug Triager\.$/);
        also().find((b) => b.textContent === 'Add Code Reviewer').click();
        await ui.settle();
        expect(members()).toEqual(['Tech Lead', 'Release Manager', 'Regression Watch', 'QA Engineer', 'Bug Triager', 'Code Reviewer']);
        expect(ui.document.activeElement.getAttribute('data-focus')).toBe('rename-new:code-reviewer');
        expect(ui.byId('new-description').value).toMatch(/Bug Triager, and Code Reviewer\.$/);
        removeOf('Bug Triager').click();
        await ui.settle();
        ui.byId('new-description').value = 'Our own words.';
        const groups = ui.byId('new-add-role').querySelectorAll('optgroup');
        expect(groups.map((g) => g.getAttribute('label'))).toEqual(['IT company', 'Agency']);
        expect(groups[1].querySelectorAll('option').map((o) => [o.getAttribute('value'), o.textContent])).toEqual([['agency/agency-design-lead', 'Creative · Agency Design Lead'], ['agency/seo-specialist', 'Creative · SEO Specialist']]);
        expect(groups[0].querySelectorAll('option').map((o) => o.getAttribute('value'))).not.toContain('it-company/tech-lead');
        ui.byId('new-add-role').value = 'agency/seo-specialist';
        ui.byId('new-add-role-button').click();
        await ui.settle();
        expect(members()).toEqual(['Tech Lead', 'Release Manager', 'Regression Watch', 'QA Engineer', 'Code Reviewer', 'SEO Specialist']);
        expect(ui.byId('new-description').value).toBe('Our own words.');
    });

    it('saves each new agent with its role and leaves what it does to AlianHub, and puts an agent you have in the team as itself', async () => {
        const { ui, calls, open, pick } = await openApp();
        await open();
        await pick('Support');
        expect(ui.byId('new-members').querySelectorAll('.draft__body')[0].textContent).toBe('Your agent, already working as Support Lead');
        ui.submit('new-draft');
        await ui.settle();
        expect(calls.find(([name]) => name === 'saveTeam')[1]).toEqual({
            name: 'Support', description: 'Support (IT company). Support Lead leads Support Agent.', folderName: '', leadId: SAM, helperIds: ['new:support-agent'],
            newAgents: [{ key: 'support-agent', name: 'Support Agent', role: 'it-company/support-agent' }],
        });
        expect(ui.byId('new-draft').hidden).toBe(true);
    });

    it('says when AlianHub can\'t send them, and asks again when you try again', async () => {
        let answer = { outcome: 'offline', kinds: [] };
        const { ui, calls, open, cards } = await openApp({ readyMadeTeams: async () => answer });
        await open();
        expect(ui.byId('new-ready-status').textContent).toBe(strings.newTeam.readyMade.failed);
        expect(ui.byId('new-ready-status').hidden).toBe(false);
        expect(ui.byId('new-ready-retry').hidden).toBe(false);
        expect(ui.byId('new-ready-kind-part').hidden).toBe(true);
        expect(cards()).toHaveLength(0);
        answer = { outcome: 'ok', ...copy(CATALOGUE) };
        ui.byId('new-ready-retry').click();
        await ui.settle();
        expect(calls.filter(([name]) => name === 'readyMadeTeams')).toHaveLength(2);
        expect(ui.byId('new-ready-status').hidden).toBe(true);
        expect(ui.byId('new-ready-retry').hidden).toBe(true);
        expect(cards()).toHaveLength(2);
    });

    it('keeps the team picked from a card when a suggestion asked for before it comes late', async () => {
        let suggest;
        const { ui, open, pick, members } = await openApp({ draftTeam: () => new Promise((resolve) => { suggest = resolve; }) });
        await open();
        ui.byId('new-words').value = 'A team for client mail';
        ui.submit('new-form');
        await ui.settle();
        await pick('Support');
        ui.byId('new-name').value = 'Help desk';
        expect(ui.byId('new-build').disabled).toBe(false);
        suggest({ outcome: 'ok', data: { name: 'Client mail', folderName: '', lead: { ref: 'new:planner', newKey: 'planner', name: 'Planner', existing: false }, helpers: [], newAgents: [{ key: 'planner', name: 'Planner' }] } });
        await ui.settle();
        expect(ui.byId('new-name').value).toBe('Help desk');
        expect(members()).toEqual(['Sam', 'Support Agent']);
    });

    it('shows none of it for a team built from your own words', async () => {
        const words = { name: 'Client mail', description: 'Answers client mail.', folderName: '', lead: { ref: 'new:planner', newKey: 'planner', name: 'Planner', existing: false }, helpers: [{ ref: 'new:writer', newKey: 'writer', name: 'Writer', existing: false }], newAgents: [{ key: 'planner', name: 'Planner', description: 'Plans.' }, { key: 'writer', name: 'Writer', description: 'Writes.' }] };
        const { ui, calls, open, pick } = await openApp({ draftTeam: async () => ({ outcome: 'ok', data: words }) });
        await open();
        await pick('Engineering');
        ui.byId('new-words').value = 'A team for client mail';
        ui.submit('new-form');
        await ui.settle();
        expect(ui.byId('new-more').hidden).toBe(true);
        ui.submit('new-draft');
        await ui.settle();
        expect(calls.find(([name]) => name === 'saveTeam')[1].newAgents).toEqual([{ key: 'planner', name: 'Planner', description: 'Plans.' }, { key: 'writer', name: 'Writer', description: 'Writes.' }]);
    });
});
