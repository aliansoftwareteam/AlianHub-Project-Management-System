/* What a person has typed but not saved is still there when they come back to it, until they cancel, sign out or change workspace. */
const strings = require('../agents-app/locales/en.json');
const { openApp, signedIn } = require('./support/agentsRenderer');

const ANNA = '6f00000000000000000000a1';
const BELLA = '6f00000000000000000000a2';
const SUPPORT = '6f00000000000000000000b1';
const SALES = '6f00000000000000000000b2';
const agent = (id, name) => ({ _id: id, name, description: `${name} helps`, role: 'helper', on: true, mine: true, mayEdit: true, skills: [] });
const team = (id, name) => ({ _id: id, name, description: `${name} work`, openJobs: 0, agents: [{ _id: ANNA, name: 'Anna', role: 'lead' }, { _id: BELLA, name: 'Bella', role: 'helper' }] });
const STATE = signedIn({
    agents: { phase: 'ok', list: [agent(ANNA, 'Anna'), agent(BELLA, 'Bella')] },
    teams: { phase: 'ok', list: [team(SUPPORT, 'Support'), team(SALES, 'Sales')] },
});
const RULES = { words: 'Write in plain words.', limits: {}, mayChange: true, updatedAt: null };

const opened = async (answers = {}) => {
    const app = await openApp({
        state: STATE,
        answers: {
            masterRules: () => ({ outcome: 'ok', rules: RULES }),
            listSkills: () => ({ outcome: 'ok', skills: [{ key: 'plan-the-week', name: 'Plan the week', description: 'Plans.', instructions: 'List the tasks.', source: 'data', form: 'words', enabled: true, mayChange: true }], rights: { write: true, changeAny: true } }),
            choices: (id) => ({ outcome: 'ok', choices: { agentId: id, agentName: '', kinds: [] } }),
            result: (runId) => ({ outcome: 'ok', local: null, lessons: { list: [] }, job: { status: 'done', projectId: 'p1', result: `Answer ${runId}`, agents: [{ name: 'Anna', role: 'lead', actions: [] }] } }),
            recordings: () => ['run-a', 'run-b'].map((runId, n) => ({ runId, agentName: 'Anna', state: 'done', endedAt: 1800000000000 - n })),
            ...answers,
        },
    });
    const type = (id, text) => {
        app.byId(id).value = text;
        app.byId(id).dispatchEvent({ type: 'input' });
    };
    const page = async (name) => { app.goTo(name); await app.settle(); await app.settle(); };
    const openAgent = async (name) => {
        await page('agents');
        const n = name === 'Anna' ? 0 : 1;
        await app.press(app.byId('agents-grid').querySelectorAll('button').filter((button) => button.textContent === strings.agents.mayDo)[n]);
    };
    const openTeam = async (name) => {
        await page('agents');
        await app.press(app.byId('teams-grid').querySelectorAll('.team-card').find((card) => card.getAttribute('aria-label').startsWith(`${name}:`)));
    };
    const openJob = async (n) => {
        await page('today');
        await app.press(app.byId('today-here').querySelectorAll('button')[n]);
    };
    const value = (id) => app.byId(id).value;
    return { ...app, type, page, openAgent, openTeam, openJob, value };
};

describe('the master rules', () => {
    it('keep what is being written while the person looks at another page', async () => {
        const app = await opened();
        await app.page('settings');
        expect(app.value('rules-words')).toBe(RULES.words);
        app.type('rules-words', 'Write in plain words. Never use jokes.');
        await app.page('today');
        await app.page('settings');
        expect(app.value('rules-words')).toBe('Write in plain words. Never use jokes.');
        expect(app.byId('rules-save').disabled).toBe(false);
        app.type('rules-words', RULES.words);
        await app.page('today');
        await app.page('settings');
        expect(app.called('masterRules')).toHaveLength(2);
    });

    it('keep what is being written when they are changed in AlianHub at the same time', async () => {
        const app = await opened();
        await app.page('settings');
        app.type('rules-words', 'Never use jokes.');
        app.handlers.onMasterRulesChanged();
        await app.settle();
        expect(app.value('rules-words')).toBe('Never use jokes.');
    });

    it('keep what is typed while they are being saved', async () => {
        let arrive;
        const app = await opened({ saveMasterRules: () => new Promise((resolve) => { arrive = resolve; }) });
        await app.page('settings');
        app.type('rules-words', 'Never use jokes.');
        await app.press(app.byId('rules-save'));
        app.type('rules-words', 'Never use jokes. Be short.');
        arrive({ outcome: 'ok', rules: { ...RULES, words: 'Never use jokes.' } });
        await app.settle();
        expect(app.value('rules-words')).toBe('Never use jokes. Be short.');
        expect(app.byId('rules-save').disabled).toBe(false);
    });
});

describe('a skill', () => {
    const fill = (app) => ['name', 'description', 'instructions'].forEach((part) => app.type(`skill-form-${part}`, `My ${part}`));
    const filled = (app) => ['name', 'description', 'instructions'].map((part) => app.value(`skill-form-${part}`));

    it('being written stays while another page is open, also when a Windows message opened it', async () => {
        const app = await opened();
        await app.page('skills');
        await app.press(app.byId('skills-new'));
        fill(app);
        await app.page('today');
        await app.page('skills');
        expect(filled(app)).toEqual(['My name', 'My description', 'My instructions']);
        app.handlers.onGo('needs');
        await app.settle();
        await app.page('skills');
        expect(filled(app)).toEqual(['My name', 'My description', 'My instructions']);
    });

    it('being written comes back after a look at another skill, until it is cancelled', async () => {
        const app = await opened();
        await app.page('skills');
        await app.press(app.byId('skills-new'));
        fill(app);
        await app.press(app.byId('skills-list').querySelectorAll('.skill-pick')[0]);
        expect(app.byId('skills-detail').textContent).toContain('List the tasks.');
        await app.press(app.byId('skills-new'));
        expect(filled(app)).toEqual(['My name', 'My description', 'My instructions']);
        await app.press(app.byId('skill-form-cancel'));
        await app.press(app.byId('skills-new'));
        expect(filled(app)).toEqual(['', '', '']);
    });
});

describe('an agent', () => {
    it('being edited keeps the new words while another agent is open, until they are saved or cancelled', async () => {
        const app = await opened({ updateAgent: () => ({ outcome: 'ok' }) });
        await app.openAgent('Anna');
        await app.press(app.byId('agent-edit'));
        app.type('agent-edit-description', 'Answers support questions');
        await app.openAgent('Bella');
        expect(app.byId('agent-edit-form').hidden).toBe(true);
        await app.press(app.byId('agent-edit'));
        expect(app.value('agent-edit-description')).toBe('Bella helps');
        await app.openAgent('Anna');
        await app.press(app.byId('agent-edit'));
        expect([app.value('agent-edit-name'), app.value('agent-edit-description')]).toEqual(['Anna', 'Answers support questions']);
        await app.press(app.byId('agent-edit-cancel'));
        await app.press(app.byId('agent-edit'));
        expect(app.value('agent-edit-description')).toBe('Anna helps');
    });
});

describe('a new team', () => {
    const suggestion = {
        outcome: 'ok',
        data: {
            name: 'Email helpers', lead: { ref: 'new:lead', newKey: 'lead', name: 'Lead' }, helpers: [{ ref: 'new:one', newKey: 'one', name: 'Helper' }],
            newAgents: [{ key: 'lead', description: 'Leads' }, { key: 'one', description: 'Helps' }],
        },
    };
    const inMembers = (app, tag) => app.byId('new-members').querySelectorAll(tag);
    const rename = (app) => app.press(inMembers(app, 'button').find((button) => button.textContent === strings.newTeam.rename));
    const typeName = (app, n, text) => { inMembers(app, 'input')[n].value = text; inMembers(app, 'input')[n].dispatchEvent({ type: 'input' }); };

    it('keeps one new name while another is being typed, and saves both', async () => {
        const app = await opened({ draftTeam: () => suggestion, saveTeam: () => ({ outcome: 'ok', data: { team: { name: 'Email helpers' } } }) });
        await app.page('newTeam');
        app.byId('new-words').value = 'Answer emails';
        app.submit('new-form');
        await app.settle();
        await rename(app);
        typeName(app, 0, 'Anna');
        await rename(app);
        expect(inMembers(app, 'input').map((field) => field.value)).toEqual(['Anna', 'Helper']);
        typeName(app, 1, 'Bella');
        app.submit('new-draft');
        await app.settle();
        expect(app.called('saveTeam')[0][0].newAgents.map((member) => member.name)).toEqual(['Anna', 'Bella']);
    });
});

describe('what a team is for', () => {
    it('keeps the new words while another team is open', async () => {
        const app = await opened();
        await app.openTeam('Support');
        await app.press(app.byId('team-about-edit'));
        app.byId('team-about-field').value = 'Answers every customer within a day';
        await app.openTeam('Sales');
        await app.press(app.byId('team-about-edit'));
        expect(app.value('team-about-field')).toBe('Sales work');
        await app.openTeam('Support');
        await app.press(app.byId('team-about-edit'));
        expect(app.value('team-about-field')).toBe('Answers every customer within a day');
        await app.press(app.byId('team-about-cancel'));
        await app.press(app.byId('team-about-edit'));
        expect(app.value('team-about-field')).toBe('Support work');
    });
});

describe('a lesson for a finished job', () => {
    it('stays with its job while another job is open', async () => {
        const app = await opened();
        await app.openJob(0);
        app.byId('teach-text').value = 'Use shorter sentences';
        await app.openJob(1);
        expect(app.value('teach-text')).toBe('');
        await app.openJob(0);
        expect(app.value('teach-text')).toBe('Use shorter sentences');
    });

    it('is saved for the job it was typed for, and words typed since stay', async () => {
        let arrive;
        const app = await opened({ addLesson: () => new Promise((resolve) => { arrive = resolve; }) });
        await app.openJob(0);
        app.byId('teach-text').value = 'Use shorter sentences';
        app.submit('teach-form');
        await app.openJob(1);
        app.byId('teach-text').value = 'Ask before you guess';
        arrive({ outcome: 'ok', lesson: { _id: 'l1', text: 'Use shorter sentences', canDelete: true } });
        await app.settle();
        expect(app.called('addLesson')[0].slice(0, 2)).toEqual(['run-a', 'Use shorter sentences']);
        expect(app.value('teach-text')).toBe('Ask before you guess');
        expect(app.byId('lessons-list').textContent).toBe(strings.result.lessonsNone);
        await app.openJob(0);
        expect(app.value('teach-text')).toBe('');
    });
});

describe('words typed in one workspace', () => {
    /* The button that opens a form is hidden while the form is still open. */
    const pressIfShown = async (app, id) => { if (!app.byId(id).hidden) await app.press(app.byId(id)); };

    const typeEverywhere = async (app) => {
        await app.openJob(0);
        app.byId('teach-text').value = 'Use shorter sentences';
        await app.openAgent('Anna');
        await app.press(app.byId('agent-edit'));
        app.type('agent-edit-description', 'Answers support questions');
        await app.openTeam('Support');
        app.byId('talk-text').value = 'Write three ideas';
        await app.press(app.byId('team-about-edit'));
        app.byId('team-about-field').value = 'Answers every customer';
        await app.page('agents');
        app.byId('give-text').value = 'Plan my week';
        await app.page('newTeam');
        app.byId('new-words').value = 'Answer emails';
        await app.page('skills');
        await app.press(app.byId('skills-new'));
        app.type('skill-form-name', 'My skill');
        await app.page('settings');
        app.type('rules-words', 'Never use jokes.');
    };

    const readEverywhere = async (app) => {
        const found = {};
        await app.page('settings');
        found.rules = app.value('rules-words');
        await app.openJob(0);
        found.lesson = app.value('teach-text');
        await app.openAgent('Anna');
        await pressIfShown(app, 'agent-edit');
        found.agent = app.value('agent-edit-description');
        await app.openTeam('Support');
        found.talk = app.value('talk-text');
        await pressIfShown(app, 'team-about-edit');
        found.team = app.value('team-about-field');
        await app.page('agents');
        found.job = app.value('give-text');
        await app.page('newTeam');
        found.newTeam = app.value('new-words');
        await app.page('skills');
        await app.press(app.byId('skills-new'));
        found.skill = app.value('skill-form-name');
        return found;
    };

    const NOTHING = { rules: RULES.words, lesson: '', agent: 'Anna helps', talk: '', team: 'Support work', job: '', newTeam: '', skill: '' };

    it('are all still there as long as the person stays in it', async () => {
        const app = await opened();
        await typeEverywhere(app);
        await app.push({ ...STATE, jobs: { phase: 'resting' } });
        expect(await readEverywhere(app)).toEqual({
            rules: 'Never use jokes.', lesson: 'Use shorter sentences', agent: 'Answers support questions', talk: 'Write three ideas', team: 'Answers every customer', job: 'Plan my week', newTeam: 'Answer emails', skill: 'My skill',
        });
    });

    it('never show up in another one', async () => {
        const app = await opened();
        await typeEverywhere(app);
        await app.push({ ...STATE, phase: 'signedOut' });
        await app.push({ ...STATE, workspaceName: 'Another company' });
        expect(await readEverywhere(app)).toEqual(NOTHING);
    });

    it('are gone after signing out', async () => {
        const app = await opened();
        await typeEverywhere(app);
        await app.press(app.byId('sign-out'));
        await app.press(app.byId('sign-out-yes'));
        await app.push({ ...STATE, phase: 'signedOut' });
        await app.push(STATE);
        expect(await readEverywhere(app)).toEqual(NOTHING);
    });
});
