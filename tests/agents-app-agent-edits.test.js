/* AlianHub Agents task 139: change an agent, and see what each agent and team can do. */
const strings = require('../agents-app/locales/en.json');
const { agentPatchOf, teamPatchOf } = require('../agents-app/main/helpers/agentEdits');
const { createApi } = require('../agents-app/main/helpers/api');
const { loadRenderer } = require('./support/agentsRenderer');

const LOCAL = 'http://localhost:4000';
const WRITER = '6f00000000000000000000a1';
const PLANNER = '6f00000000000000000000a2';
const SHARED = '6f00000000000000000000a3';
const GUIDE = '6f00000000000000000000a4';
const TEAM = '6f00000000000000000000b1';

describe('what the window may ask AlianHub to change', () => {
    it('takes a name, a description and skills, tidied as AlianHub stores them', () => {
        expect(agentPatchOf({ name: '  Writer   two ', description: ' Writes. ', skills: [{ key: 'brand-voice', name: 'Brand voice', enabled: true, actions: ['task.comment', 7] }, { key: 'old', name: '', enabled: false }] }))
            .toEqual({ name: 'Writer two', description: 'Writes.', skills: [{ key: 'brand-voice', name: 'Brand voice', enabled: true, actions: ['task.comment'] }, { key: 'old', name: 'old', enabled: false }] });
        expect(agentPatchOf({ description: '' })).toEqual({ description: '' });
    });

    it('refuses what AlianHub would refuse, and an empty change', () => {
        const skill = (key) => ({ key, name: key, enabled: true });
        [
            null, {}, { name: '' }, { name: 'x'.repeat(81) }, { name: 3 }, { description: 'x'.repeat(1001) }, { description: null },
            { skills: 'brand-voice' }, { skills: Array.from({ length: 21 }, (_, i) => skill(`s${i}`)) },
            { skills: [skill('a'), skill('a')] }, { skills: [{ key: '../a', name: 'a' }] }, { skills: [null] },
        ].forEach((body) => expect(agentPatchOf(body)).toBeNull());
        expect(agentPatchOf({ skills: Array.from({ length: 20 }, (_, i) => skill(`s${i}`)) }).skills).toHaveLength(20);
    });

    it('takes a team description of up to 500 characters', () => {
        expect(teamPatchOf({ description: ' For client mail. ', name: 'ignored' })).toEqual({ description: 'For client mail.' });
        expect(teamPatchOf({ description: '' })).toEqual({ description: '' });
        [null, {}, { description: 5 }, { description: 'x'.repeat(501) }].forEach((body) => expect(teamPatchOf(body)).toBeNull());
    });
});

describe('the calls to AlianHub', () => {
    const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
    const apiWith = (answer) => {
        const fetchImpl = jest.fn(async () => answer);
        const secrets = { accessToken: () => 'a.b.c', refreshToken: () => null, userId: () => 'u1', setSession: () => ({ persisted: true }) };
        return { api: createApi({ fetchImpl, secrets, workspace: () => LOCAL }), fetchImpl };
    };

    it('changes an agent with AlianHub\'s own edit and says when the change waits for an owner or admin', async () => {
        const { api, fetchImpl } = apiWith(reply(200, { status: true, data: { _id: WRITER }, pendingRevision: 4 }));
        expect(await api.updateAgent(WRITER, { name: 'Writer' })).toEqual({ outcome: 'ok', status: 200, code: null, pendingRevision: 4, waitsForApproval: false, refusedSkills: [], skillsCantRun: false });
        expect(fetchImpl.mock.calls[0][0]).toBe(`${LOCAL}/api/v2/agents/${WRITER}`);
        expect(fetchImpl.mock.calls[0][1]).toEqual(expect.objectContaining({ method: 'PUT', body: JSON.stringify({ name: 'Writer' }) }));

        const waits = apiWith(reply(200, { status: true, data: { _id: WRITER, approval: { state: 'pending' } } }));
        expect(await waits.api.updateAgent(WRITER, { name: 'Writer' })).toEqual(expect.objectContaining({ outcome: 'ok', pendingRevision: null, waitsForApproval: true }));
    });

    it('names the skills a role may not give, and says when a skill doesn\'t work', async () => {
        const risky = apiWith(reply(400, { status: false, code: 'skill_risk', data: { skills: [{ key: 'send', name: 'Send mail', risk: 'high' }] } }));
        expect(await risky.api.updateAgent(WRITER, { skills: [] })).toEqual(expect.objectContaining({ outcome: 'refused', code: 'skill_risk', refusedSkills: ['Send mail'], skillsCantRun: false }));
        const broken = apiWith(reply(400, { status: false, data: { errors: [{ code: 'skill_disabled' }] } }));
        expect(await broken.api.updateAgent(WRITER, { skills: [] })).toEqual(expect.objectContaining({ outcome: 'refused', skillsCantRun: true, refusedSkills: [] }));
        const notMine = apiWith(reply(403, { status: false }));
        expect(await notMine.api.updateAgent(WRITER, { name: 'x' })).toEqual(expect.objectContaining({ outcome: 'refused', status: 403 }));
    });

    it('reads the skill library and changes a team', async () => {
        const library = apiWith(reply(200, { status: true, data: [{ key: 'brand-voice', name: 'Brand voice' }] }));
        expect(await library.api.listSkills()).toEqual({ outcome: 'ok', skills: [{ key: 'brand-voice', name: 'Brand voice' }], rights: { write: false, changeAny: false } });
        expect(library.fetchImpl.mock.calls[0][0]).toBe(`${LOCAL}/api/v2/agents/skills`);
        const team = apiWith(reply(200, { status: true, data: { team: { _id: TEAM } } }));
        expect(await team.api.updateTeam(TEAM, { description: 'Mail' })).toEqual(expect.objectContaining({ outcome: 'ok' }));
        expect(team.fetchImpl.mock.calls[0]).toEqual([`${LOCAL}/api/v2/agents/teams/${TEAM}`, expect.objectContaining({ method: 'PUT', body: JSON.stringify({ description: 'Mail' }) })]);
    });
});

const brandVoice = { key: 'brand-voice', name: 'Brand voice', description: 'Writes in the brand’s voice.', enabled: true };
const writer = {
    _id: WRITER, name: 'Writer', description: 'Writes replies.', role: 'agency/agency-brand-guardian', roleName: 'Agency Brand Guardian', on: true, mine: true, mayEdit: true, editBlock: null,
    skills: [brandVoice, { key: 'old-notes', name: 'Old notes', description: '', enabled: false, actions: ['task.comment'] }, { key: 'retired-one', name: 'Retired one', description: '', enabled: false }],
};
const planner = { _id: PLANNER, name: 'Planner', description: '', role: null, roleName: null, on: true, mine: true, mayEdit: false, editBlock: 'role', skills: [] };
const shared = { _id: SHARED, name: 'Mia’s helper', description: '', on: false, mine: true, mayEdit: false, editBlock: 'maker', skills: [{ key: 'a', name: 'A', enabled: true }, { key: 'b', name: 'B', enabled: true }] };
const guide = { _id: GUIDE, name: 'Workspace Guide', description: '', on: true, mine: true, mayEdit: false, editBlock: 'builtIn', skills: [] };

const LIBRARY = [
    { ...brandVoice, approval: null },
    { key: 'old-notes', name: 'Old notes', description: 'Keeps notes.', enabled: true },
    { key: 'retired-one', name: 'Retired one', enabled: false, retiredAt: '2026-01-01' },
    { key: 'summaries', name: 'Summaries', description: 'Sums up a thread.', enabled: true },
    { key: 'switched-off', name: 'Switched off', description: '', enabled: false },
    { key: 'waiting', name: 'Waiting', description: '', enabled: false, approval: { state: 'pending' } },
    { key: 'outside', name: 'Outside reads', description: '', enabled: true, unavailable: { code: 'not_available' } },
];

const team = {
    _id: TEAM, name: 'Client mail', description: 'Answers client mail.', leadId: PLANNER, helperIds: [WRITER], openJobs: 0, waitingForAdmin: false,
    agents: [
        { _id: PLANNER, name: 'Planner', role: 'lead', roleName: null, skills: [{ key: 'summaries', name: 'Summaries' }] },
        { _id: WRITER, name: 'Writer', role: 'helper', roleName: 'Agency Brand Guardian', skills: [{ key: 'brand-voice', name: 'Brand voice' }, { key: 'summaries', name: 'Summaries' }] },
    ],
};

const stateWith = (more = {}) => ({
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: LOCAL, workspaceName: 'Acme', claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' },
    jobs: { phase: 'idle' }, questions: { phase: 'ok', list: [], count: 0 },
    agents: { phase: 'ok', list: [writer, planner, shared, guide] }, teams: { phase: 'ok', list: [team] }, ...more,
});

const openApp = async (known = {}) => {
    const handlers = {};
    const calls = [];
    const answers = {
        state: async () => stateWith(),
        choices: async (id) => ({ outcome: 'ok', choices: { agentId: id, agentName: '', kinds: [] } }),
        listSkills: async () => ({ outcome: 'ok', skills: LIBRARY }),
        updateAgent: async () => ({ outcome: 'ok', pendingRevision: null, waitsForApproval: false }),
        updateTeam: async () => ({ outcome: 'ok' }),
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
    const press = async (node) => { node.click(); await ui.settle(); };
    const row = (id) => ui.byId('agents-grid').querySelectorAll('.agent').find((item) => item.querySelectorAll('.agent__name').some((n) => n.id === `agent-${id}-name`));
    const openAgent = async (id) => press(row(id).querySelectorAll('button').find((b) => b.textContent === strings.agents.mayDo));
    const skillRows = () => ui.byId('agent-edit-skills').querySelectorAll('.skill-row').map((item) => ({
        name: item.querySelector('.skill-row__name').textContent,
        on: item.querySelector('.switch').getAttribute('aria-checked') === 'true',
        locked: item.querySelector('.switch').disabled,
        why: (item.querySelector('.skill-row__why') || { textContent: null }).textContent,
    }));
    const switchOf = (name) => ui.byId('agent-edit-skills').querySelectorAll('.skill-row').find((item) => item.querySelector('.skill-row__name').textContent === name).querySelector('.switch');
    const save = async () => { ui.submit('agent-edit-form'); await ui.settle(); };
    return { ui, calls, handlers, press, row, openAgent, skillRows, switchOf, save };
};

const shown = (node) => (node.hidden ? null : node.textContent);

describe('what each agent can do', () => {
    it('names each agent\'s role and its skills that are on in Your agents', async () => {
        const { row } = await openApp();
        const line = (id) => row(id).querySelector('.agent__skills').textContent;
        expect(line(WRITER)).toBe('Agency Brand Guardian · 1 skill: Brand voice');
        expect(line(PLANNER)).toBe(strings.agents.skillsNone);
        expect(line(SHARED)).toBe('2 skills: A, B');
    });

    it('lists the skills on the agent\'s page, and offers Edit only to who may change it', async () => {
        const { ui, openAgent } = await openApp();
        await openAgent(WRITER);
        expect(shown(ui.byId('agent-role'))).toBe('Agency Brand Guardian');
        expect(shown(ui.byId('agent-about'))).toBe('Writes replies.');
        expect(ui.byId('agent-skills-list').querySelectorAll('.agent-skill').map((item) => item.textContent)).toEqual(['Brand voiceWrites in the brand’s voice.']);
        expect(shown(ui.byId('agent-skills-count'))).toBe('1');
        expect(ui.byId('agent-edit').hidden).toBe(false);
        expect(ui.byId('agent-edit').getAttribute('aria-label')).toBe('Edit Writer');
        expect(ui.byId('agent-edit-who').hidden).toBe(true);

        const said = {};
        for (const id of [PLANNER, SHARED, GUIDE]) {
            await openAgent(id);
            expect(ui.byId('agent-edit').hidden).toBe(true);
            said[id] = shown(ui.byId('agent-edit-who'));
        }
        expect(said).toEqual({
            [PLANNER]: strings.agent.whoEdits.role,
            [SHARED]: 'Only the person who made Mia’s helper, or an owner or admin, can change it.',
            [GUIDE]: 'Workspace Guide is built into AlianHub and keeps its own settings.',
        });
        expect(shown(ui.byId('agent-skills-none'))).toBe(strings.agent.noSkills);
    });
});

describe('changing an agent', () => {
    it('opens the name, the description and every skill, its own first, and says why one can\'t be switched on', async () => {
        const { ui, press, openAgent, skillRows } = await openApp();
        await openAgent(WRITER);
        await press(ui.byId('agent-edit'));
        expect(ui.byId('choices-part').hidden).toBe(true);
        expect(ui.byId('agent-edit-form').hidden).toBe(false);
        expect(ui.byId('agent-edit-title').textContent).toBe('Change Writer');
        expect([ui.byId('agent-edit-name').value, ui.byId('agent-edit-description').value]).toEqual(['Writer', 'Writes replies.']);
        expect(ui.byId('agent-edit-description-count').textContent).toBe('15 of 1,000 characters');
        expect(ui.byId('agent-edit-skills-count').textContent).toBe('1 on');
        expect(skillRows()).toEqual([
            { name: 'Brand voice', on: true, locked: false, why: null },
            { name: 'Old notes', on: false, locked: false, why: null },
            { name: 'Retired one', on: false, locked: true, why: strings.agent.skillWhy.off },
            { name: 'Summaries', on: false, locked: false, why: null },
            { name: 'Switched off', on: false, locked: true, why: strings.agent.skillWhy.off },
            { name: 'Waiting', on: false, locked: true, why: strings.agent.skillWhy.pending },
            { name: 'Outside reads', on: false, locked: true, why: strings.agent.skillWhy.cantRun },
        ]);
        expect(ui.byId('agent-edit').hidden).toBe(true);
    });

    it('sends only what changed, keeps a switched-off skill named as AlianHub does, and drops one AlianHub would refuse', async () => {
        const { ui, calls, press, openAgent, switchOf, save } = await openApp();
        await openAgent(WRITER);
        await press(ui.byId('agent-edit'));
        await save();
        expect(shown(ui.byId('agent-edit-message'))).toBe(strings.agent.nothingChanged);
        expect(calls.some(([name]) => name === 'updateAgent')).toBe(false);

        await press(switchOf('Summaries'));
        await press(switchOf('Brand voice'));
        await press(switchOf('Old notes'));
        await press(switchOf('Switched off'));
        expect(ui.byId('agent-edit-skills-count').textContent).toBe('2 on');
        ui.byId('agent-edit-description').value = 'Writes replies and notes.';
        await save();
        expect(calls.filter(([name]) => name === 'updateAgent')).toEqual([['updateAgent', WRITER, {
            description: 'Writes replies and notes.',
            skills: [
                { key: 'brand-voice', name: 'Brand voice', enabled: false },
                { key: 'old-notes', name: 'Old notes', enabled: true, actions: ['task.comment'] },
                { key: 'summaries', name: 'Summaries', enabled: true },
            ],
        }]]);
        expect(ui.byId('agent-edit-form').hidden).toBe(true);
        expect(ui.byId('choices-part').hidden).toBe(false);
        expect(shown(ui.byId('agent-message'))).toBe(strings.agent.saved);
    });

    it('says when an owner or admin approves the change first, or the agent still waits', async () => {
        const said = [];
        for (const answer of [{ outcome: 'ok', pendingRevision: 3 }, { outcome: 'ok', pendingRevision: null, waitsForApproval: true }]) {
            const { ui, press, openAgent, save } = await openApp({ updateAgent: async () => answer });
            await openAgent(WRITER);
            await press(ui.byId('agent-edit'));
            ui.byId('agent-edit-name').value = 'Writer 2';
            await save();
            said.push(shown(ui.byId('agent-message')));
        }
        expect(said).toEqual([strings.agent.savedWaits, strings.agent.savedNotApproved]);
    });

    it('keeps the form open and says why when AlianHub says no', async () => {
        const answers = [
            [{ outcome: 'refused', status: 400, code: 'skill_risk', refusedSkills: ['Send mail', 'Pay'] }, 'Your role doesn’t let an agent use Send mail, Pay. Ask an owner or admin.'],
            [{ outcome: 'refused', status: 400, skillsCantRun: true }, strings.agent.skillsBroken],
            [{ outcome: 'refused', status: 403 }, strings.agent.saveRefused],
            [{ outcome: 'failed', status: 0 }, strings.agent.saveFailed],
        ];
        for (const [answer, words] of answers) {
            const { ui, press, openAgent, save } = await openApp({ updateAgent: async () => answer });
            await openAgent(WRITER);
            await press(ui.byId('agent-edit'));
            ui.byId('agent-edit-name').value = 'Writer 2';
            await save();
            expect(shown(ui.byId('agent-edit-message'))).toBe(words);
            expect(ui.byId('agent-edit-form').hidden).toBe(false);
        }
    });

    it('checks the name and description before asking AlianHub', async () => {
        const { ui, calls, press, openAgent, save } = await openApp();
        await openAgent(WRITER);
        await press(ui.byId('agent-edit'));
        ui.byId('agent-edit-name').value = '   ';
        await save();
        expect(shown(ui.byId('agent-edit-message'))).toBe(strings.agent.nameEmpty);
        ui.byId('agent-edit-name').value = 'Writer';
        ui.byId('agent-edit-description').value = 'x'.repeat(1001);
        await save();
        expect(shown(ui.byId('agent-edit-message'))).toBe(strings.agent.descriptionLong);
        expect(calls.some(([name]) => name === 'updateAgent')).toBe(false);
    });

    it('stops at 20 skills, and still lets the agent\'s own skills be switched off and on', async () => {
        const many = Array.from({ length: 19 }, (_, i) => ({ key: `s${i}`, name: `Skill ${i}`, enabled: true }));
        const full = { ...writer, skills: [brandVoice, ...many] };
        const { ui, press, openAgent, skillRows, switchOf } = await openApp({
            state: async () => stateWith({ agents: { phase: 'ok', list: [full] } }),
            listSkills: async () => ({ outcome: 'ok', skills: [...LIBRARY, ...many] }),
        });
        await openAgent(WRITER);
        await press(ui.byId('agent-edit'));
        expect(skillRows().find((item) => item.name === 'Summaries')).toEqual({ name: 'Summaries', on: false, locked: true, why: strings.agent.skillWhy.full });
        await press(switchOf('Skill 3'));
        await press(switchOf('Skill 3'));
        expect(skillRows().find((item) => item.name === 'Skill 3').on).toBe(true);
    });

    it('still lets the agent\'s own skills be changed when the library can\'t be loaded', async () => {
        const { ui, press, openAgent, skillRows } = await openApp({ listSkills: async () => ({ outcome: 'failed', skills: [] }) });
        await openAgent(WRITER);
        await press(ui.byId('agent-edit'));
        expect(ui.byId('agent-edit-status').textContent).toBe(strings.agent.skillsFailed);
        expect(skillRows().map((item) => [item.name, item.locked])).toEqual([['Brand voice', false], ['Old notes', false], ['Retired one', false]]);
    });

    it('closes the form on Cancel or on another agent, and changes nothing', async () => {
        const { ui, calls, press, openAgent } = await openApp();
        await openAgent(WRITER);
        await press(ui.byId('agent-edit'));
        await press(ui.byId('agent-edit-cancel'));
        expect(ui.byId('agent-edit-form').hidden).toBe(true);
        expect(ui.document.activeElement).toBe(ui.byId('agent-edit'));
        await press(ui.byId('agent-edit'));
        await openAgent(PLANNER);
        expect(ui.byId('agent-edit-form').hidden).toBe(true);
        expect(ui.byId('choices-part').hidden).toBe(false);
        expect(calls.some(([name]) => name === 'updateAgent')).toBe(false);
    });
});

describe('what a team can do', () => {
    const openTeam = async (app) => {
        await app.press(app.ui.byId('teams-grid').querySelectorAll('.team-card')[0]);
        return app;
    };

    it('counts each team\'s agents and their skills, each skill once, on its card', async () => {
        const { ui } = await openApp();
        const card = ui.byId('teams-grid').querySelectorAll('.team-card')[0];
        expect(card.querySelector('.team-card__count').textContent).toBe('2 agents · 2 skills');
        expect(card.getAttribute('aria-label')).toMatch(/Client mail: .*\. 2 agents · 2 skills$/);
    });

    it('shows the description, the agents with their places and roles, and the skills on the team screen', async () => {
        const { ui } = await openTeam(await openApp());
        expect(ui.byId('team-about').hidden).toBe(false);
        expect(ui.byId('team-about-count').textContent).toBe('2 agents · 2 skills');
        expect(shown(ui.byId('team-about-text'))).toBe('Answers client mail.');
        expect(ui.byId('team-about-members').querySelectorAll('.team-about__who').map((who) => who.textContent)).toEqual(['PlannerLead', 'WriterHelper · Agency Brand Guardian']);
        expect(ui.byId('team-about-skills').querySelectorAll('.skill-chip').map((chip) => chip.textContent)).toEqual(['Summaries', 'Brand voice']);
    });

    it('changes the team\'s description in AlianHub', async () => {
        const app = await openTeam(await openApp());
        const { ui, calls, press } = app;
        await press(ui.byId('team-about-edit'));
        expect(ui.byId('team-about-form').hidden).toBe(false);
        expect(ui.byId('team-about-field').value).toBe('Answers client mail.');
        ui.byId('team-about-field').value = 'x'.repeat(501);
        ui.submit('team-about-form');
        await ui.settle();
        expect(shown(ui.byId('team-about-message'))).toBe(strings.team.about.long);
        ui.byId('team-about-field').value = ' Answers client mail in a day. ';
        ui.submit('team-about-form');
        await ui.settle();
        expect(calls.filter(([name]) => name === 'updateTeam')).toEqual([['updateTeam', TEAM, { description: 'Answers client mail in a day.' }]]);
        expect(ui.byId('team-about-form').hidden).toBe(true);
        expect(shown(ui.byId('team-about-text'))).toBe('Answers client mail in a day.');
        expect(shown(ui.byId('team-about-message'))).toBe(strings.team.about.saved);
    });

    it('says so when the description couldn\'t be saved, and asks the team to say what it is for when it has none', async () => {
        const app = await openTeam(await openApp({
            updateTeam: async () => ({ outcome: 'failed' }),
            state: async () => stateWith({ teams: { phase: 'ok', list: [{ ...team, description: '' }] } }),
        }));
        const { ui, press } = app;
        expect(shown(ui.byId('team-about-text'))).toBe(strings.team.about.noDescription);
        await press(ui.byId('team-about-edit'));
        ui.byId('team-about-field').value = 'Mail';
        ui.submit('team-about-form');
        await ui.settle();
        expect(shown(ui.byId('team-about-message'))).toBe(strings.team.about.failed);
        expect(ui.byId('team-about-form').hidden).toBe(false);
    });
});

describe('a new team says what it is for', () => {
    it('fills the description from the suggestion and saves it with the team', async () => {
        const draft = { name: 'Client mail', description: 'Answers client mail.', folderName: 'Client mail', lead: { ref: PLANNER, name: 'Planner', existing: true }, helpers: [{ ref: WRITER, name: 'Writer', existing: true }], newAgents: [] };
        const { ui, calls } = await openApp({
            draftTeam: async () => ({ outcome: 'ok', data: draft }),
            saveTeam: async () => ({ outcome: 'ok', data: { team: { name: 'Client mail' } } }),
        });
        ui.byId('new-words').value = 'A team for client mail';
        ui.submit('new-form');
        await ui.settle();
        expect(ui.byId('new-description').value).toBe('Answers client mail.');
        ui.byId('new-description').value = ' Answers client mail fast. ';
        ui.submit('new-draft');
        await ui.settle();
        expect(calls.find(([name]) => name === 'saveTeam')[1]).toEqual(expect.objectContaining({ name: 'Client mail', description: 'Answers client mail fast.' }));
        expect(ui.byId('new-description').value).toBe('');
    });
});
