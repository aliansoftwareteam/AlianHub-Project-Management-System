/* AlianHub Agents task 141: the Skills page lists AlianHub's skill library with a switch per agent, and a skill in plain words is written,
 * changed or retired from the app, under AlianHub's own rules. */
const strings = require('../agents-app/locales/en.json');
const Skills = require('../agents-app/renderer/skills');
const { wordsSkillOf, isSkillKey } = require('../agents-app/main/helpers/agentEdits');
const { alianhubLink } = require('../agents-app/main/helpers/alianhubLinks');
const { NOTES } = require('../agents-app/main/helpers/liveNotes');
const { createApi } = require('../agents-app/main/helpers/api');
const { loadRenderer } = require('./support/agentsRenderer');

const LOCAL = 'http://localhost:4000';
const COMPANY = '6f00000000000000000000f1';
const WRITER = '6f00000000000000000000a1';
const PLANNER = '6f00000000000000000000a2';
const SHARED = '6f00000000000000000000a3';
const BUSY = '6f00000000000000000000a4';
const OTHERS = '6f00000000000000000000a5';

const words = (key, name, more = {}) => ({ key, name, description: `${name}, in short.`, source: 'data', form: 'words', instructions: `Do ${name}.`, enabled: true, approval: null, mayChange: true, ...more });
const planWeek = words('plan-the-week', 'Plan the week', { description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week.\nSay which ones are late.' });
const LIBRARY = () => [
    planWeek,
    { key: 'brand-voice', name: 'Brand voice', description: 'Writes in the brand’s voice.', source: 'data', form: 'full', enabled: true, approval: { state: 'approved' }, mayChange: true },
    words('qa-review', 'QA review', { enabled: false, approval: { state: 'pending' } }),
    words('old-way', 'Old way', { enabled: false, approval: { state: 'declined', reason: 'Too vague' } }),
    words('retired-one', 'Retired one', { retiredAt: '2026-01-01' }),
    words('someone-elses', 'Someone else’s', { mayChange: false }),
    words('edited', 'Edited words', { approval: { state: 'approved' }, pendingChange: { requestedBy: 'u2', requestedAt: '2026-12-24' } }),
    { key: 'triage', name: 'Triage', description: 'Sorts new tasks.', source: 'code', form: 'full', aliases: ['task.triage'], enabled: true },
    { key: 'summaries', name: 'Summaries', description: 'Sums up a thread.', source: 'code', form: 'full', enabled: true },
];

const writer = {
    _id: WRITER, name: 'Writer', on: true, mine: true, mayEdit: true, editBlock: null,
    skills: [{ key: 'plan-the-week', name: 'Plan the week', enabled: true }, { key: 'task.triage', name: 'Triage', enabled: true }, { key: 'brand-voice', name: 'Brand voice', enabled: false, actions: ['task.comment'] }],
};
const planner = { _id: PLANNER, name: 'Planner', on: true, mine: true, mayEdit: true, editBlock: null, skills: [{ key: 'plan-the-week', name: 'Plan the week', enabled: true }] };
const shared = { _id: SHARED, name: 'Mia’s helper', on: true, mine: true, mayEdit: false, editBlock: 'maker', skills: [] };
const busy = { _id: BUSY, name: 'Busy', on: true, mine: true, mayEdit: true, editBlock: null, skills: Array.from({ length: 20 }, (_, i) => ({ key: `s${i}`, name: `S${i}`, enabled: true })) };
const others = { _id: OTHERS, name: 'Not mine', on: true, mine: false, mayEdit: false, skills: [{ key: 'plan-the-week', name: 'Plan the week', enabled: true }] };

const OWNER = { write: true, changeAny: true };
const MEMBER = { write: true, changeAny: false };
const READER = { write: false, changeAny: false };

const stateWith = () => ({
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: LOCAL, workspaceName: 'Acme', claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' },
    jobs: { phase: 'idle' }, questions: { phase: 'ok', list: [], count: 0 }, teams: { phase: 'ok', list: [] },
    agents: { phase: 'ok', list: [writer, planner, shared, busy, others].map((agent) => JSON.parse(JSON.stringify(agent))) },
});

const openApp = async ({ rights = OWNER, library = LIBRARY(), known = {} } = {}) => {
    const world = { library, rights };
    const handlers = {};
    const calls = [];
    const answers = {
        state: async () => stateWith(),
        listSkills: async () => ({ outcome: 'ok', skills: world.library, rights: world.rights }),
        choices: async (id) => ({ outcome: 'ok', choices: { agentId: id, agentName: '', kinds: [] } }),
        updateAgent: async () => ({ outcome: 'ok', pendingRevision: null, waitsForApproval: false }),
        openInAlianHub: async () => ({ ok: true }),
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
    const called = (name) => calls.filter((call) => call[0] === name).map((call) => call.slice(1));
    return { ui, world, handlers, calls, called, press };
};

const openSkills = async (options) => {
    const app = await openApp(options);
    app.ui.goTo('skills');
    await app.ui.settle();
    return app;
};

const group = (ui, key) => ui.byId('skills-list').querySelectorAll('.app-group').find((section) => section.getAttribute('aria-labelledby') === `skills-group-${key}`) || null;
const groupTitle = (ui, key) => group(ui, key).querySelector('.app-group__title').textContent;
const namesIn = (ui, key) => (group(ui, key) ? group(ui, key).querySelectorAll('.app-row__name').map((node) => node.textContent) : []);
const rowOf = (ui, name) => ui.byId('skills-list').querySelectorAll('.skill-pick').find((row) => row.querySelector('.app-row__name').textContent === name);
const detail = (ui) => ui.byId('skills-detail');
const detailText = (ui) => detail(ui).textContent;
const switchOf = (ui, agentId) => detail(ui).querySelector(`[data-agent="${agentId}"]`);
const subOf = (ui, agentId) => ui.byId(`skill-who-${agentId}-sub`).textContent;
const note = (ui) => ui.byId('skill-note').textContent;
const typeIn = (ui, part, value) => {
    const field = ui.byId(`skill-form-${part}`);
    field.value = value;
    field.dispatchEvent({ type: 'input' });
};
const fill = (ui, values) => Object.entries(values).forEach(([part, value]) => typeIn(ui, part, value));
const why = (ui, part) => (ui.byId(`skill-form-${part}-why`).hidden ? null : ui.byId(`skill-form-${part}-why`).textContent);
const focused = (ui) => (ui.document.activeElement ? ui.document.activeElement.id : null);
const submit = async (ui, id = 'skill-form') => { ui.submit(id); await ui.settle(); await ui.settle(); };
const NEW_SKILL = { name: '  Weekly   recap ', description: ' Use on Fridays. ', instructions: ' Sum up the week in five lines. ' };

describe('the Skills page\'s rules', () => {
    it('groups the library as AlianHub keeps it, leaving out retired skills', () => {
        const groups = Skills.groupsOf(LIBRARY());
        expect(groups.workspace.map((s) => s.name)).toEqual(['Brand voice', 'Edited words', 'Plan the week', 'Someone else’s']);
        expect(groups.waiting.map((s) => s.name)).toEqual(['Old way', 'QA review']);
        expect(groups.builtIn.map((s) => s.name)).toEqual(['Summaries', 'Triage']);
    });

    it('counts the agents that have a skill on, by an earlier key too', () => {
        const [plan, brand, , , , , , triage] = LIBRARY();
        expect(Skills.countOf(plan, [writer, planner])).toBe(2);
        expect(Skills.countOf(triage, [writer, planner])).toBe(1);
        expect(Skills.countOf(brand, [writer, planner])).toBe(0);
    });

    it('says why a skill can\'t be switched on, as Edit does', () => {
        const library = [...LIBRARY(), { key: 'outside', name: 'Outside', source: 'data', enabled: true, unavailable: { code: 'not_available' } }];
        expect(['plan-the-week', 'qa-review', 'old-way', 'retired-one', 'missing', 'outside'].map((key) => Skills.blockOf(library, key)))
            .toEqual([null, 'pending', 'off', 'off', 'cantRun', 'cantRun']);
        expect(LIBRARY().map((skill) => Skills.statusOf(skill))).toEqual([null, null, 'pending', 'declined', null, null, 'change', null, null]);
    });

    it('sends an agent\'s skills with one switched, leaving out what AlianHub would refuse unless it is on', () => {
        const library = LIBRARY();
        const summaries = library.find((s) => s.key === 'summaries');
        expect(Skills.skillsToSend(writer.skills, Skills.switchedOn(writer, summaries, true), library)).toEqual([
            { key: 'plan-the-week', name: 'Plan the week', enabled: true },
            { key: 'task.triage', name: 'Triage', enabled: true },
            { key: 'brand-voice', name: 'Brand voice', enabled: false, actions: ['task.comment'] },
            { key: 'summaries', name: 'Summaries', enabled: true },
        ]);
        const triage = library.find((s) => s.key === 'triage');
        expect(Skills.skillsToSend(writer.skills, Skills.switchedOn(writer, triage, false), library).map((s) => s.key)).toEqual(['plan-the-week', 'brand-voice']);
        const waiting = [{ key: 'qa-review', name: 'QA review', enabled: false }, { key: 'plan-the-week', name: 'Plan the week', enabled: true }];
        expect(Skills.skillsToSend(waiting, new Set(['plan-the-week']), library)).toEqual([{ key: 'plan-the-week', name: 'Plan the week', enabled: true }]);
        expect(Skills.skillsToSend(waiting, new Set(['plan-the-week']), null)).toHaveLength(2);
    });

    it('checks the three parts as AlianHub does, and reads AlianHub\'s reasons by part', () => {
        expect(Skills.partsOf(NEW_SKILL)).toEqual({ name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week in five lines.' });
        expect(Skills.formErrors({ name: ' ', description: 'x'.repeat(1001), instructions: 'ok' })).toEqual({ name: 'required', description: 'too_long' });
        expect(Skills.reasonsOf([{ field: 'instructions', code: 'secret_in_body' }, { field: 'instructions', code: 'required' }, { field: 'name', code: 'odd' }, { field: 'form', code: 'invalid' }]))
            .toEqual({ instructions: 'secret_in_body', name: 'invalid', other: 'invalid' });
        expect(Skills.leftOf('instructions', 'abc')).toBe(3997);
        expect(Skills.mayChange(planWeek)).toBe(true);
        expect(Skills.mayChange(LIBRARY()[1])).toBe(false);
    });
});

describe('what the window may send for a skill', () => {
    it('takes three parts of text, tidied, and leaves an empty one for AlianHub to name', () => {
        expect(wordsSkillOf(NEW_SKILL)).toEqual({ name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week in five lines.' });
        expect(wordsSkillOf({ name: '', description: '', instructions: '' })).toEqual({ name: '', description: '', instructions: '' });
        [null, {}, { name: 'a', description: 'b' }, { name: 'a', description: 'b', instructions: 3 }, { name: 'x'.repeat(81), description: 'b', instructions: 'c' },
            { name: 'a', description: 'b', instructions: 'x'.repeat(4001) }].forEach((body) => expect(wordsSkillOf(body)).toBeNull());
        expect(['plan-the-week', 'task.triage'].every(isSkillKey)).toBe(true);
        expect(['', '../x', 'a b', 7].some(isSkillKey)).toBe(false);
    });

    it('opens one skill in AlianHub\'s library, and passes on AlianHub\'s note that the library changed', () => {
        expect(alianhubLink('skill', { workspace: LOCAL, companyId: COMPANY, id: 'plan-the-week' })).toBe(`${LOCAL}/#/${COMPANY}/ai/skills?skill=plan-the-week`);
        expect(alianhubLink('skill', { workspace: LOCAL, companyId: COMPANY, id: '../x' })).toBeNull();
        expect(NOTES).toContain('skills');
    });
});

describe('the calls to AlianHub', () => {
    const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
    const apiWith = (answer) => {
        const fetchImpl = jest.fn(async () => answer);
        const secrets = { accessToken: () => 'a.b.c', refreshToken: () => null, userId: () => 'u1', setSession: () => ({ persisted: true }) };
        return { api: createApi({ fetchImpl, secrets, workspace: () => LOCAL }), fetchImpl };
    };
    const body = { name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week.' };

    it('writes a skill in words with AlianHub\'s own route, and says when it waits for an owner or admin', async () => {
        const owner = apiWith(reply(201, { status: true, data: { key: 'weekly-recap', name: 'Weekly recap', approval: null } }));
        expect(await owner.api.createSkill(body)).toEqual({ outcome: 'ok', status: 201, code: null, skill: { key: 'weekly-recap', name: 'Weekly recap' }, waits: false, errors: [] });
        expect(owner.fetchImpl.mock.calls[0]).toEqual([`${LOCAL}/api/v2/agents/skills`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ form: 'words', ...body }) })]);
        const member = apiWith(reply(201, { status: true, data: { key: 'weekly-recap', name: 'Weekly recap', approval: { state: 'pending' } } }));
        expect(await member.api.createSkill(body)).toEqual(expect.objectContaining({ outcome: 'ok', waits: true }));
    });

    it('names the part AlianHub refused, and its rights to write', async () => {
        const refused = apiWith(reply(400, { status: false, data: { errors: [{ field: 'instructions', code: 'secret_in_body', message: 'looks like a key' }, { field: 'name', code: 'too_long', max: 80 }, null] } }));
        expect(await refused.api.createSkill(body)).toEqual(expect.objectContaining({
            outcome: 'refused', status: 400, skill: null, waits: false, errors: [{ field: 'instructions', code: 'secret_in_body' }, { field: 'name', code: 'too_long', max: 80 }],
        }));
        const library = apiWith(reply(200, { status: true, data: [planWeek], rights: { write: true, changeAny: false } }));
        expect(await library.api.listSkills()).toEqual({ outcome: 'ok', skills: [planWeek], rights: { write: true, changeAny: false } });
    });

    it('changes and retires a skill by its key', async () => {
        const change = apiWith(reply(200, { status: true, data: { key: 'plan-the-week', name: 'Plan the week', pendingChange: { requestedBy: 'u1' } } }));
        expect(await change.api.updateSkill('plan-the-week', body)).toEqual(expect.objectContaining({ outcome: 'ok', waits: true }));
        expect(change.fetchImpl.mock.calls[0]).toEqual([`${LOCAL}/api/v2/agents/skills/plan-the-week`, expect.objectContaining({ method: 'PUT', body: JSON.stringify(body) })]);
        const retire = apiWith(reply(200, { status: true, data: { key: 'plan-the-week', name: 'Plan the week', pendingChange: { requestedBy: 'u1' }, retiredAt: '2026-12-25' } }));
        expect(await retire.api.retireSkill('plan-the-week')).toEqual(expect.objectContaining({ outcome: 'ok', waits: false, skill: { key: 'plan-the-week', name: 'Plan the week' } }));
        expect(retire.fetchImpl.mock.calls[0]).toEqual([`${LOCAL}/api/v2/agents/skills/plan-the-week`, expect.objectContaining({ method: 'DELETE', body: undefined })]);
        const notYours = apiWith(reply(403, { status: false, message: 'Only your own skills.' }));
        expect(await notYours.api.retireSkill('someone-elses')).toEqual(expect.objectContaining({ outcome: 'refused', status: 403 }));
    });
});

describe('the Skills page', () => {
    it('lists the library in three groups, with how many of your agents have each skill', async () => {
        const { ui } = await openSkills();
        expect(ui.byId('skills-title').textContent).toBe(strings.skills.title);
        expect([groupTitle(ui, 'workspace'), groupTitle(ui, 'waiting'), groupTitle(ui, 'builtIn')]).toEqual(['Your workspace’s skills · 4', 'Waiting for approval · 2', 'Built into AlianHub · 2']);
        expect(namesIn(ui, 'waiting')).toEqual(['Old way', 'QA review']);
        const count = (name) => rowOf(ui, name).querySelector('.skill-pick__count').textContent;
        expect([count('Plan the week'), count('Triage'), count('Brand voice')]).toEqual(['2 agents', '1 agent', 'No agents']);
        expect(rowOf(ui, 'QA review').querySelector('.skill-pick__state').textContent).toBe('Waits for approval');
        expect(rowOf(ui, 'Edited words').querySelector('.skill-pick__state').textContent).toBe('Change waits for approval');
        expect(rowOf(ui, 'Plan the week').getAttribute('aria-label')).toBe('Show Plan the week, 2 agents');
        expect(Boolean(rowOf(ui, 'Retired one'))).toBe(false);
    });

    it('shows a words skill\'s words, with Change and Retire only on a words skill you may change', async () => {
        const { ui, press, called } = await openSkills();
        await press(rowOf(ui, 'Plan the week'));
        expect(ui.byId('skill-title').textContent).toBe('Plan the week');
        expect(detailText(ui)).toContain(strings.skills.kind.words);
        expect(detail(ui).querySelectorAll('.skill-words').map((node) => node.textContent)).toEqual(['Use when someone asks what to do this week.', 'List the tasks due this week.\nSay which ones are late.']);
        expect(ui.byId('skill-change').hidden).toBe(false);
        expect(ui.byId('skill-change').getAttribute('aria-label')).toBe('Change Plan the week');

        await press(rowOf(ui, 'Someone else’s'));
        expect(Boolean(detail(ui).querySelector('#skill-change'))).toBe(false);
        await press(rowOf(ui, 'Brand voice'));
        expect(Boolean(detail(ui).querySelector('#skill-change'))).toBe(false);
        expect(detailText(ui)).toContain(strings.skills.fullNote);
        await press(detail(ui).querySelectorAll('button').find((b) => b.textContent === strings.skills.openInAlianHub));
        expect(called('openInAlianHub')).toEqual([['skill', 'brand-voice']]);
        await press(rowOf(ui, 'Triage'));
        expect(detailText(ui)).toContain(strings.skills.builtInNote);
        expect(detail(ui).querySelectorAll('button').some((b) => b.textContent === strings.skills.openInAlianHub)).toBe(false);
    });

    it('shows why a declined skill was declined, so its writer can fix it', async () => {
        const { ui, press } = await openSkills();
        await press(rowOf(ui, 'Old way'));
        expect(detail(ui).querySelector('.skill-state').textContent).toBe('An owner or admin declined it in AlianHub: “Too vague” Change it and save to ask again.');
        await press(rowOf(ui, 'Edited words'));
        expect(detail(ui).querySelector('.skill-state').textContent).toBe(strings.skills.state.change);
    });

    it('offers no New skill when your role can\'t write skills, and says who can', async () => {
        const reader = await openSkills({ rights: READER });
        expect(reader.ui.byId('skills-new').hidden).toBe(true);
        expect(reader.ui.byId('skills-who').hidden).toBe(false);
        expect(reader.ui.byId('skills-who').textContent).toBe(strings.skills.whoCan);
        const writerApp = await openSkills({ rights: MEMBER });
        expect(writerApp.ui.byId('skills-new').hidden).toBe(false);
        expect(writerApp.ui.byId('skills-who').hidden).toBe(true);
    });

    it('switches a skill on and off for each agent, with Edit\'s rules', async () => {
        const { ui, press, called } = await openSkills();
        await press(rowOf(ui, 'Summaries'));
        expect(switchOf(ui, WRITER).getAttribute('aria-checked')).toBe('false');
        expect(switchOf(ui, WRITER).getAttribute('aria-label')).toBe('Writer has Summaries');
        expect(Boolean(switchOf(ui, OTHERS))).toBe(false);
        expect(switchOf(ui, SHARED).disabled).toBe(true);
        expect(subOf(ui, SHARED)).toBe(strings.skills.agentWhy.maker);
        expect(switchOf(ui, BUSY).disabled).toBe(true);
        expect(subOf(ui, BUSY)).toBe(strings.skills.agentWhy.full);

        switchOf(ui, WRITER).focus();
        await press(switchOf(ui, WRITER));
        expect(called('updateAgent')).toEqual([[WRITER, { skills: [
            { key: 'plan-the-week', name: 'Plan the week', enabled: true },
            { key: 'task.triage', name: 'Triage', enabled: true },
            { key: 'brand-voice', name: 'Brand voice', enabled: false, actions: ['task.comment'] },
            { key: 'summaries', name: 'Summaries', enabled: true },
        ] }]]);
        expect(note(ui)).toBe('Writer has Summaries now. It’s in AlianHub too.');
        expect(switchOf(ui, WRITER).getAttribute('aria-checked')).toBe('true');
        expect(ui.document.activeElement.getAttribute('data-agent')).toBe(WRITER);
        expect(rowOf(ui, 'Summaries').querySelector('.skill-pick__count').textContent).toBe('1 agent');

        await press(rowOf(ui, 'QA review'));
        expect(switchOf(ui, PLANNER).disabled).toBe(true);
        expect(ui.byId('skills-blocked').textContent).toBe(strings.skills.whyOff.pending);
        expect(switchOf(ui, PLANNER).getAttribute('aria-describedby')).toBe(`skill-who-${PLANNER}-sub skills-blocked`);
    });

    it('says when AlianHub holds or refuses a switch', async () => {
        const answers = [{ outcome: 'ok', pendingRevision: 3 }, { outcome: 'refused', code: 'skill_risk', refusedSkills: ['Summaries'] }, { outcome: 'failed' }];
        const { ui, press } = await openSkills({ known: { updateAgent: async () => answers.shift() } });
        await press(rowOf(ui, 'Summaries'));
        await press(switchOf(ui, PLANNER));
        expect(note(ui)).toBe('Saved. An owner or admin approves the change to Planner in AlianHub before it’s used.');
        expect(switchOf(ui, PLANNER).getAttribute('aria-checked')).toBe('false');
        await press(switchOf(ui, PLANNER));
        expect(note(ui)).toBe('Your role doesn’t let an agent use Summaries. Ask an owner or admin.');
        await press(switchOf(ui, PLANNER));
        expect(note(ui)).toBe(strings.skills.switchFailed);
    });
});

describe('writing a skill on the Skills page', () => {
    it('saves an owner\'s skill on at once, and shows it with a switch for each agent', async () => {
        const { ui, world, press, called } = await openSkills({
            known: { createSkill: async () => { world.library = [...world.library, words('weekly-recap', 'Weekly recap')]; return { outcome: 'ok', skill: { key: 'weekly-recap', name: 'Weekly recap' }, waits: false, errors: [] }; } },
        });
        await press(ui.byId('skills-new'));
        expect(ui.byId('skill-form-title').textContent).toBe(strings.skills.form.newTitle);
        expect(focused(ui)).toBe('skill-form-title');
        fill(ui, NEW_SKILL);
        expect(ui.byId('skill-form-name-count').textContent).toBe('63 characters left');
        await submit(ui);
        expect(called('createSkill')).toEqual([[{ name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week in five lines.' }]]);
        expect(ui.byId('skill-title').textContent).toBe('Weekly recap');
        expect(focused(ui)).toBe('skill-title');
        expect(note(ui)).toBe(strings.skills.savedOn);
        expect(switchOf(ui, WRITER).disabled).toBe(false);
        expect(namesIn(ui, 'workspace')).toContain('Weekly recap');
    });

    it('tells anyone else that an owner or admin approves it first, and keeps its switches off', async () => {
        const { ui, world, press } = await openSkills({
            rights: MEMBER,
            known: { createSkill: async () => { world.library = [...world.library, words('weekly-recap', 'Weekly recap', { enabled: false, approval: { state: 'pending' } })]; return { outcome: 'ok', skill: { key: 'weekly-recap', name: 'Weekly recap' }, waits: true, errors: [] }; } },
        });
        await press(ui.byId('skills-new'));
        fill(ui, NEW_SKILL);
        await submit(ui);
        expect(note(ui)).toBe('Saved. An owner or admin approves it in AlianHub before an agent can use it.');
        expect(namesIn(ui, 'waiting')).toContain('Weekly recap');
        expect(switchOf(ui, WRITER).disabled).toBe(true);
    });

    it('checks each part before sending, and shows AlianHub\'s reason next to the part it is about', async () => {
        const { ui, press, called } = await openSkills({
            known: { createSkill: async () => ({ outcome: 'refused', status: 400, skill: null, waits: false, errors: [{ field: 'instructions', code: 'secret_in_body' }] }) },
        });
        await press(ui.byId('skills-new'));
        fill(ui, { name: ' ', description: 'Use on Fridays.', instructions: 'Sum up the week.' });
        await submit(ui);
        expect(called('createSkill')).toEqual([]);
        expect(why(ui, 'name')).toBe(strings.skills.form.why.required.name);
        expect(ui.byId('skill-form-name').getAttribute('aria-invalid')).toBe('true');
        expect(ui.byId('skill-form-name').getAttribute('aria-describedby')).toBe('skill-form-name-hint skill-form-name-why skill-form-name-count');
        expect(focused(ui)).toBe('skill-form-name');

        typeIn(ui, 'name', 'Weekly recap');
        expect(why(ui, 'name')).toBeNull();
        await submit(ui);
        expect(called('createSkill')).toHaveLength(1);
        expect(why(ui, 'instructions')).toBe(strings.skills.form.why.secret);
        expect(why(ui, 'name')).toBeNull();
        expect(ui.byId('skill-form-message').textContent).toBe(strings.skills.form.fix);
        expect(focused(ui)).toBe('skill-form-instructions');
    });

    it('says when your role may not write skills, and Cancel goes back to New skill', async () => {
        const { ui, press } = await openSkills({ rights: MEMBER, known: { createSkill: async () => ({ outcome: 'refused', status: 403, errors: [] }) } });
        await press(ui.byId('skills-new'));
        fill(ui, NEW_SKILL);
        await submit(ui);
        expect(ui.byId('skill-form-message').textContent).toBe(strings.skills.form.refused);
        await press(ui.byId('skill-form-cancel'));
        expect(Boolean(detail(ui).querySelector('#skill-form'))).toBe(false);
        expect(focused(ui)).toBe('skills-new');
    });
});

describe('changing and retiring a skill', () => {
    it('changes a skill through AlianHub; a member\'s change to a live skill waits, and agents keep the old words', async () => {
        const { ui, press, called } = await openSkills({
            rights: MEMBER,
            known: { updateSkill: async () => ({ outcome: 'ok', skill: { key: 'plan-the-week', name: 'Plan the week' }, waits: true, errors: [] }) },
        });
        await press(rowOf(ui, 'Plan the week'));
        await press(ui.byId('skill-change'));
        expect(ui.byId('skill-form-title').textContent).toBe('Change Plan the week');
        expect(ui.byId('skill-form-instructions').value).toBe('List the tasks due this week.\nSay which ones are late.');
        await submit(ui);
        expect(ui.byId('skill-form-message').textContent).toBe(strings.skills.form.nothingChanged);
        expect(called('updateSkill')).toEqual([]);

        typeIn(ui, 'instructions', 'List the tasks due this week, the oldest first.');
        await submit(ui);
        expect(called('updateSkill')).toEqual([['plan-the-week', { name: 'Plan the week', description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week, the oldest first.' }]]);
        expect(note(ui)).toBe(strings.skills.savedChangeWaits);
    });

    it('stays on Saving until it has read the library again, so the old words never show', async () => {
        const hold = { next: false, release: null, library: LIBRARY() };
        const listed = () => ({ outcome: 'ok', skills: hold.library, rights: OWNER });
        const { ui, press } = await openSkills({
            known: {
                listSkills: () => (hold.next ? new Promise((resolve) => { hold.release = () => resolve(listed()); }) : Promise.resolve(listed())),
                updateSkill: async (key, body) => {
                    hold.library = hold.library.map((skill) => (skill.key === key ? { ...skill, ...body } : skill));
                    hold.next = true;
                    return { outcome: 'ok', skill: { key, name: body.name }, waits: false, errors: [] };
                },
            },
        });
        await press(rowOf(ui, 'Plan the week'));
        await press(ui.byId('skill-change'));
        typeIn(ui, 'instructions', 'List the tasks due this week, the oldest first.');
        await submit(ui);
        expect(Boolean(detail(ui).querySelector('#skill-form'))).toBe(true);
        expect(ui.byId('skill-form-message').textContent).toBe(strings.skills.form.saving);
        expect(ui.byId('skill-form-save').disabled).toBe(true);

        hold.next = false;
        hold.release();
        await ui.settle();
        expect(Boolean(detail(ui).querySelector('#skill-form'))).toBe(false);
        expect(detailText(ui)).toContain('List the tasks due this week, the oldest first.');
        expect(detailText(ui)).not.toContain('Say which ones are late.');
        expect(note(ui)).toBe(strings.skills.savedChange);
    });

    it('asks before it retires a skill, then retires it in AlianHub', async () => {
        const { ui, world, press, called } = await openSkills({
            known: { retireSkill: async () => { world.library = world.library.filter((s) => s.key !== 'plan-the-week'); return { outcome: 'ok', skill: { key: 'plan-the-week', name: 'Plan the week' }, waits: false, errors: [] }; } },
        });
        await press(rowOf(ui, 'Plan the week'));
        await press(ui.byId('skill-retire'));
        expect(ui.byId('skill-retire-text').textContent).toBe('Retire Plan the week? Agents that have it stop using it. It stays in AlianHub’s records.');
        expect(focused(ui)).toBe('skill-retire-no');
        await press(ui.byId('skill-retire-no'));
        expect(Boolean(detail(ui).querySelector('#skill-retire-text'))).toBe(false);
        expect(called('retireSkill')).toEqual([]);

        await press(ui.byId('skill-retire'));
        await press(ui.byId('skill-retire-yes'));
        expect(called('retireSkill')).toEqual([['plan-the-week']]);
        expect(ui.byId('skills-message').textContent).toBe('Plan the week is retired. Agents that had it no longer use it.');
        expect(Boolean(rowOf(ui, 'Plan the week'))).toBe(false);
    });

    it('keeps the skill on screen while it retires, until the library is read again', async () => {
        const hold = { next: false, release: null, library: LIBRARY() };
        const listed = () => ({ outcome: 'ok', skills: hold.library, rights: OWNER });
        const { ui, press, called } = await openSkills({
            known: {
                listSkills: () => (hold.next ? new Promise((resolve) => { hold.release = () => resolve(listed()); }) : Promise.resolve(listed())),
                retireSkill: async (key) => {
                    hold.library = hold.library.filter((skill) => skill.key !== key);
                    hold.next = true;
                    return { outcome: 'ok', skill: { key, name: 'Plan the week' }, waits: false, errors: [] };
                },
            },
        });
        await press(rowOf(ui, 'Plan the week'));
        await press(ui.byId('skill-retire'));
        await press(ui.byId('skill-retire-yes'));
        expect(called('retireSkill')).toEqual([['plan-the-week']]);
        expect(ui.byId('skill-title').textContent).toBe('Plan the week');
        expect(ui.byId('skill-retire-yes').disabled).toBe(true);
        expect(ui.byId('skill-retire-no').disabled).toBe(true);

        hold.next = false;
        hold.release();
        await ui.settle();
        expect(Boolean(rowOf(ui, 'Plan the week'))).toBe(false);
        expect(ui.byId('skill-title').textContent).not.toBe('Plan the week');
        expect(ui.byId('skills-message').textContent).toBe('Plan the week is retired. Agents that had it no longer use it.');
    });

    it('reads the library again when AlianHub says it changed', async () => {
        const { ui, world, handlers, called } = await openSkills();
        world.library = [...world.library, words('weekly-recap', 'Weekly recap')];
        handlers.onSkillsChanged();
        await ui.settle();
        expect(called('listSkills')).toHaveLength(2);
        expect(namesIn(ui, 'workspace')).toContain('Weekly recap');
    });
});

describe('a new skill from Edit', () => {
    const openEdit = async (options) => {
        const app = await openApp(options);
        const { ui, press } = app;
        const card = ui.byId('agents-grid').querySelectorAll('.agent').find((item) => item.querySelectorAll('.agent__name').some((n) => n.id === `agent-${WRITER}-name`));
        await press(card.querySelectorAll('button').find((b) => b.textContent === strings.agents.mayDo));
        await press(ui.byId('agent-edit'));
        return app;
    };
    const editSwitch = (ui, key) => ui.byId('agent-edit-skills').querySelector(`[data-skill="${key}"]`);

    it('comes back switched on for the agent, and is saved with it', async () => {
        const { ui, world, press, called } = await openEdit({
            known: { createSkill: async () => { world.library = [...world.library, words('weekly-recap', 'Weekly recap')]; return { outcome: 'ok', skill: { key: 'weekly-recap', name: 'Weekly recap' }, waits: false, errors: [] }; } },
        });
        expect(ui.byId('agent-edit-new-skill').hidden).toBe(false);
        await press(ui.byId('agent-edit-new-skill'));
        expect(ui.byId('agent-edit-form').hidden).toBe(true);
        expect(ui.byId('agent-skill-form').hidden).toBe(false);
        expect(ui.byId('skill-form-title').tagName).toBe('H1');
        fill(ui, NEW_SKILL);
        await submit(ui);
        expect(ui.byId('agent-skill-form').hidden).toBe(true);
        expect(ui.byId('agent-edit-form').hidden).toBe(false);
        expect(editSwitch(ui, 'weekly-recap').getAttribute('aria-checked')).toBe('true');
        expect(ui.document.activeElement.getAttribute('data-skill')).toBe('weekly-recap');
        expect(ui.byId('agent-edit-message').textContent).toBe('Weekly recap is saved in AlianHub and switched on here. Save to give it to Writer.');

        await submit(ui, 'agent-edit-form');
        const [[id, body]] = called('updateAgent');
        expect(id).toBe(WRITER);
        expect(body.skills).toContainEqual({ key: 'weekly-recap', name: 'Weekly recap', enabled: true });
    });

    it('stays off while it waits for an owner or admin', async () => {
        const { ui, world, press } = await openEdit({
            rights: MEMBER,
            known: { createSkill: async () => { world.library = [...world.library, words('weekly-recap', 'Weekly recap', { enabled: false, approval: { state: 'pending' } })]; return { outcome: 'ok', skill: { key: 'weekly-recap', name: 'Weekly recap' }, waits: true, errors: [] }; } },
        });
        await press(ui.byId('agent-edit-new-skill'));
        fill(ui, NEW_SKILL);
        await submit(ui);
        expect(editSwitch(ui, 'weekly-recap').getAttribute('aria-checked')).toBe('false');
        expect(editSwitch(ui, 'weekly-recap').disabled).toBe(true);
        expect(ui.byId('agent-edit-message').textContent).toBe(strings.skills.savedWaits);
        expect(focused(ui)).toBe('agent-edit-new-skill');
    });

    it('is not offered when your role can\'t write skills, and Cancel goes back to Edit', async () => {
        const reader = await openEdit({ rights: READER });
        expect(reader.ui.byId('agent-edit-new-skill').hidden).toBe(true);
        const { ui, press } = await openEdit();
        await press(ui.byId('agent-edit-new-skill'));
        await press(ui.byId('skill-form-cancel'));
        expect(ui.byId('agent-edit-form').hidden).toBe(false);
        expect(ui.byId('agent-skill-form').hidden).toBe(true);
        expect(focused(ui)).toBe('agent-edit-new-skill');
    });
});
