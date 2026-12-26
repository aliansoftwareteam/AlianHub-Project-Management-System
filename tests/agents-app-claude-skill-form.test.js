/* AlianHub Agents task 143: the skill form brings in a Claude Code SKILL.md, from Claude Code's folder or Windows' picker, for the person to check and save. */
const strings = require('../agents-app/locales/en.json');
const { loadRenderer, FakeElement } = require('./support/agentsRenderer');

afterEach(() => jest.restoreAllMocks());

const LOCAL = 'http://localhost:4000';
const WRITER = '6f00000000000000000000a1';
const FOLDER = 'C:\\Users\\sam\\.claude\\skills';
const S = strings.skills.claude;

const words = (key, name, more = {}) => ({ key, name, description: `${name}, in short.`, source: 'data', form: 'words', instructions: `Do ${name}.`, enabled: true, approval: null, mayChange: true, ...more });
const LIBRARY = () => [
    words('release-notes', 'Release notes'),
    words('plan-the-week', 'Plan the week', { description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week.' }),
    words('shared-notes', 'Shared notes', { mayChange: false }),
    words('old-way', 'Old way', { retiredAt: '2026-01-01' }),
];
const writer = { _id: WRITER, name: 'Writer', on: true, mine: true, mayEdit: true, editBlock: null, skills: [] };

const brought = (key, name, more = {}) => ({
    outcome: 'ok',
    skill: { name, description: `Use for ${name.toLowerCase()}.`, instructions: `Do ${name.toLowerCase()}, step by step.`, file: `${key}\\SKILL.md`, notes: [], ...more },
});
const LISTED = () => ({
    outcome: 'ok',
    folder: FOLDER,
    skills: [
        { key: 'meeting-notes', name: 'Meeting notes', description: 'Use after a meeting.' },
        { key: 'old-way', name: 'Old way', description: 'Retired in AlianHub.' },
        { key: 'release-notes', name: 'Release notes', description: 'Use when a sprint ends.' },
    ],
    leftOut: ['old-notes'],
    cantUse: [],
});

const stateWith = () => ({
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: LOCAL, workspaceName: 'Acme', claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' },
    jobs: { phase: 'idle' }, questions: { phase: 'ok', list: [], count: 0 }, teams: { phase: 'ok', list: [] }, agents: { phase: 'ok', list: [JSON.parse(JSON.stringify(writer))] },
});

const openApp = async ({ known = {} } = {}) => {
    const world = {
        library: LIBRARY(),
        listed: LISTED(),
        files: { 'meeting-notes': brought('meeting-notes', 'Meeting notes'), 'release-notes': brought('release-notes', 'Release notes', { notes: [{ code: 'manual' }] }) },
        picked: { outcome: 'cancelled' },
    };
    const calls = [];
    const answers = {
        state: async () => stateWith(),
        listSkills: async () => ({ outcome: 'ok', skills: world.library, rights: { write: true, changeAny: true } }),
        choices: async (id) => ({ outcome: 'ok', choices: { agentId: id, agentName: '', kinds: [] } }),
        claudeSkills: async () => world.listed,
        readClaudeSkill: async (key) => world.files[key] || { outcome: 'refused', reason: 'unreadable', file: key },
        pickClaudeSkill: async () => world.picked,
        createSkill: async (body) => ({ outcome: 'ok', skill: { key: 'meeting-notes', name: body.name }, waits: false, errors: [] }),
        ...known,
    };
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (name.startsWith('on')) return undefined;
                calls.push([name, ...args]);
                return answers[name] ? answers[name](...args) : Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    await ui.settle();
    const press = async (node) => { node.click(); await ui.settle(); await ui.settle(); };
    const called = (name) => calls.filter((call) => call[0] === name).map((call) => call.slice(1));
    return { ui, world, called, press };
};

const openSkills = async (options) => {
    const app = await openApp(options);
    app.ui.goTo('skills');
    await app.ui.settle();
    return app;
};

const openNew = async (options) => {
    const app = await openSkills(options);
    await app.press(app.ui.byId('skills-new'));
    return app;
};

const openEdit = async (options) => {
    const app = await openApp(options);
    const { ui, press } = app;
    const card = ui.byId('agents-grid').querySelectorAll('.agent').find((item) => item.querySelectorAll('.agent__name').some((n) => n.id === `agent-${WRITER}-name`));
    await press(card.querySelectorAll('button').find((b) => b.textContent === strings.agents.mayDo));
    await press(ui.byId('agent-edit'));
    await press(ui.byId('agent-edit-new-skill'));
    return app;
};

const detail = (ui) => ui.byId('skills-detail');
const inHost = (host, id) => host.querySelector(`#${id}`);
const chooserIn = (host) => inHost(host, 'skill-chooser');
const rowsIn = (host) => chooserIn(host).querySelectorAll('.cc-row');
const rowOf = (host, name) => rowsIn(host).find((row) => row.querySelector('.app-row__name').textContent === name);
const valuesOf = (ui) => ({ name: ui.byId('skill-form-name').value, description: ui.byId('skill-form-description').value, instructions: ui.byId('skill-form-instructions').value });
const typeIn = (ui, part, value) => {
    const field = ui.byId(`skill-form-${part}`);
    field.value = value;
    field.dispatchEvent({ type: 'input' });
};
const why = (ui, part) => (ui.byId(`skill-form-${part}-why`).hidden ? null : ui.byId(`skill-form-${part}-why`).textContent);
const focused = (ui) => (ui.document.activeElement ? ui.document.activeElement.id || ui.document.activeElement.getAttribute('data-focus') : null);
const notesIn = (host) => {
    const list = inHost(host, 'skill-form-claude-notes');
    return list ? list.querySelectorAll('li').map((item) => item.textContent) : [];
};
const submit = async (ui) => { ui.submit('skill-form'); await ui.settle(); await ui.settle(); };
const pressFocused = async ({ ui, press }, node) => { node.focus(); await press(node); return ui; };
const choose = async ({ ui, press }, name) => {
    await press(ui.byId('skill-form-claude-choose'));
    await press(rowOf(ui.byId('skill-form').parentNode, name));
};

describe('starting from Claude Code', () => {
    it('offers a SKILL.md at the top of the form, wherever the form opens', async () => {
        const fresh = await openNew();
        const box = inHost(detail(fresh.ui), 'skill-form-claude');
        expect(box.textContent).toBe(`${S.boxTitle}${S.boxText}${S.choose}`);
        expect(inHost(detail(fresh.ui), 'skill-form-claude-choose').textContent).toBe(S.choose);

        const changing = await openSkills();
        await changing.press(changing.ui.byId('skill-change'));
        expect(changing.ui.byId('skill-form-title').textContent).toBe('Change Plan the week');
        expect(inHost(detail(changing.ui), 'skill-form-claude-choose').textContent).toBe(S.choose);

        const fromEdit = await openEdit();
        expect(fromEdit.ui.byId('agent-skill-form').hidden).toBe(false);
        expect(inHost(fromEdit.ui.byId('agent-skill-form'), 'skill-form-claude-choose').textContent).toBe(S.choose);
    });

    it('lists the skills in Claude Code’s folder in place of the form, says which are in your library, and names a folder it left out', async () => {
        let release = null;
        const { ui, world, press, called } = await openNew({ known: { claudeSkills: () => new Promise((resolve) => { release = resolve; }) } });
        await press(ui.byId('skill-form-claude-choose'));
        const host = detail(ui);
        expect(ui.byId('skill-form').hidden).toBe(true);
        expect(chooserIn(host).textContent).toBe(`${S.title}${S.looking}`);
        expect(focused(ui)).toBe('skill-chooser-title');

        release(world.listed);
        await ui.settle();
        expect(called('claudeSkills')).toEqual([[]]);
        expect(inHost(host, 'skill-chooser-title').tagName).toBe('H2');
        expect(chooserIn(host).querySelector('.page__sub').textContent).toBe(`Your skills in Claude Code’s folder, ${FOLDER}`);
        expect(rowsIn(host).map((row) => [row.querySelector('.app-row__name').textContent, row.querySelector('.cc-row__folder').textContent, row.querySelector('.skill-pick__about').textContent, row.querySelector('.pill') ? row.querySelector('.pill').textContent : null])).toEqual([
            ['Meeting notes', 'meeting-notes', 'Use after a meeting.', null],
            ['Old way', 'old-way', 'Retired in AlianHub.', null],
            ['Release notes', 'release-notes', 'Use when a sprint ends.', S.inLibrary],
        ]);
        const notes = chooserIn(host).querySelectorAll('.card__note').map((node) => node.textContent);
        expect(notes).toEqual(['Left out: old-notes has no SKILL.md.', S.elsewhere]);
        expect(chooserIn(host).querySelectorAll('.cc-code').map((node) => node.textContent)).toEqual(['old-notes']);
        expect(focused(ui)).toBe('skill-chooser-title');
    });

    it('says when Claude Code’s folder has no skills, and still offers the picker', async () => {
        const { ui, world, press } = await openNew();
        world.listed = { outcome: 'ok', folder: FOLDER, skills: [], leftOut: [], cantUse: ['broken', 'half-done'] };
        await press(ui.byId('skill-form-claude-choose'));
        const host = detail(ui);
        expect(inHost(host, 'skill-chooser-empty').textContent).toBe(`${S.emptyTitle}${S.emptyText}`);
        expect(inHost(host, 'skill-chooser-list')).toBe(null);
        expect(chooserIn(host).querySelectorAll('.card__note').map((node) => node.textContent)).toEqual([
            'Left out: broken and half-done have a SKILL.md that can’t be used. Pick one with “Pick a SKILL.md somewhere else…” to see why.',
        ]);
        expect(inHost(host, 'skill-chooser-pick').textContent).toBe(S.pickOther);
    });
});

describe('the form, filled in', () => {
    it('fills the three parts from the chosen skill and says where they came from', async () => {
        const app = await openNew();
        const { ui, called } = app;
        await choose(app, 'Meeting notes');
        const host = detail(ui);
        expect(called('readClaudeSkill')).toEqual([['meeting-notes']]);
        expect(chooserIn(host)).toBe(null);
        expect(ui.byId('skill-form').hidden).toBe(false);
        expect(valuesOf(ui)).toEqual({ name: 'Meeting notes', description: 'Use for meeting notes.', instructions: 'Do meeting notes, step by step.' });
        expect(inHost(host, 'skill-form-claude-file').textContent).toBe('From Claude Code: meeting-notes\\SKILL.md');
        expect(inHost(host, 'skill-form-claude').querySelector('.cc-note__sub').textContent).toBe(S.check);
        expect(inHost(host, 'skill-form-claude-undo')).toBe(null);
        expect(inHost(host, 'skill-form-claude-again').textContent).toBe(S.chooseAnother);
        expect(notesIn(host)).toEqual([]);
        expect(focused(ui)).toBe('skill-form-title');
    });

    it('notes what only Claude Code did with the file, and a skill of the same name', async () => {
        const app = await openNew();
        const { ui, world, press } = app;
        world.picked = brought('release-notes', 'Release notes', {
            notes: [
                { code: 'no_header', name: 'folder' },
                { code: 'settings', keys: ['allowed-tools', 'model'] },
                { code: 'files', count: 5, names: ['forms.md', 'reference.md', 'scripts\\fill_form.py'] },
                { code: 'fill_ins', words: ['$ARGUMENTS'], more: 0 },
                { code: 'commands', words: ['!`git log`'], more: 0 },
                { code: 'manual' },
                { code: 'something_new' },
            ],
        });
        await press(ui.byId('skill-form-claude-choose'));
        await press(ui.byId('skill-chooser-pick'));
        const host = detail(ui);
        expect(notesIn(host)).toEqual([
            'You already have a skill called “Release notes”. Saving makes a second one. To change that one instead, open it, choose Change and bring this file in there.',
            S.note.noHeaderFolder,
            'Left out: allowed-tools and model. They only work in Claude Code. Here, an agent’s own settings decide what it may do.',
            'Its folder has 5 more files: forms.md, reference.md, scripts\\fill_form.py, and 2 more. Only SKILL.md’s words come in, so agents won’t have them.',
            'It uses $ARGUMENTS, which Claude Code fills in when you start the skill. An agent sees it as written.',
            'It has a !`git log` line, which Claude Code runs as a command. Here nothing runs, and an agent sees the line as written.',
            S.note.manual,
        ]);
        expect(inHost(host, 'skill-form-claude-notes').querySelectorAll('.cc-code').map((node) => node.textContent)).toEqual(['allowed-tools', 'model', 'forms.md', 'reference.md', 'scripts\\fill_form.py', '$ARGUMENTS', '!`git log`']);
    });

    it('words each note for one thing or several', async () => {
        const app = await openNew();
        const { ui, world, press } = app;
        world.picked = brought('shared', 'Shared notes', {
            file: 'notes.md',
            notes: [
                { code: 'no_header', name: 'file' },
                { code: 'settings', keys: ['model'] },
                { code: 'files', count: 1, names: ['forms.md'] },
                { code: 'fill_ins', words: ['$1', '$issue', '${CLAUDE_SKILL_DIR}'], more: 2 },
                { code: 'commands', words: ['!`date`', '!`git status`'], more: 0 },
            ],
        });
        await press(ui.byId('skill-form-claude-choose'));
        await press(ui.byId('skill-chooser-pick'));
        expect(notesIn(detail(ui))).toEqual([
            'There’s already a skill called “Shared notes” in your library. Saving makes a second one.',
            S.note.noHeaderFile,
            'Left out: model. It only works in Claude Code. Here, an agent’s own settings decide what it may do.',
            'Its folder has 1 more file: forms.md. Only SKILL.md’s words come in, so agents won’t have it.',
            'It uses $1, $issue, ${CLAUDE_SKILL_DIR}, and 2 more, which Claude Code fills in when you start the skill. An agent sees them as written.',
            'It has lines Claude Code runs as commands: !`date` and !`git status`. Here nothing runs, and an agent sees them as written.',
        ]);
        expect(inHost(detail(ui), 'skill-form-claude-file').textContent).toBe('From Claude Code: notes.md');

        world.picked = brought('pdf', 'PDF processing guide', { notes: [{ code: 'no_description' }] });
        await press(ui.byId('skill-form-claude-again'));
        await press(ui.byId('skill-chooser-pick'));
        expect(notesIn(detail(ui))).toEqual([S.note.noDescription]);
    });

    it('offers Undo when the file replaced words, and Choose another for a different file', async () => {
        const app = await openNew();
        const { ui, press } = app;
        typeIn(ui, 'name', 'My draft');
        await choose(app, 'Meeting notes');
        const host = detail(ui);
        expect(inHost(host, 'skill-form-claude').querySelector('.cc-note__sub').textContent).toBe(S.replaced);
        expect(inHost(host, 'skill-form-claude-undo').textContent).toBe(S.undo);

        await press(ui.byId('skill-form-claude-undo'));
        expect(valuesOf(ui)).toEqual({ name: 'My draft', description: '', instructions: '' });
        expect(inHost(host, 'skill-form-claude-choose').textContent).toBe(S.choose);
        expect(focused(ui)).toBe('skill-form-claude-choose');

        await choose(app, 'Meeting notes');
        await press(ui.byId('skill-form-claude-again'));
        expect(ui.byId('skill-form').hidden).toBe(true);
        await press(rowOf(host, 'Release notes'));
        expect(valuesOf(ui).name).toBe('Release notes');
        expect(inHost(host, 'skill-form-claude-file').textContent).toBe('From Claude Code: release-notes\\SKILL.md');

        await press(ui.byId('skill-form-claude-undo'));
        expect(valuesOf(ui)).toEqual({ name: 'Meeting notes', description: 'Use for meeting notes.', instructions: 'Do meeting notes, step by step.' });
        expect(inHost(host, 'skill-form-claude-file').textContent).toBe('From Claude Code: meeting-notes\\SKILL.md');
        await press(ui.byId('skill-form-claude-undo'));
        expect(valuesOf(ui)).toEqual({ name: 'My draft', description: '', instructions: '' });
        expect(inHost(host, 'skill-form-claude-undo')).toBe(null);
    });

    it('brings a file in over a skill being changed, without calling it a second one', async () => {
        const { ui, world, press } = await openSkills();
        const plan = ui.byId('skills-list').querySelectorAll('.skill-pick').find((row) => row.querySelector('.app-row__name').textContent === 'Plan the week');
        await press(plan);
        await press(ui.byId('skill-change'));
        world.picked = brought('plan-the-week', 'Plan the week', { description: 'Use when someone asks how the week looks.' });
        await press(ui.byId('skill-form-claude-choose'));
        await press(ui.byId('skill-chooser-pick'));
        expect(valuesOf(ui).description).toBe('Use when someone asks how the week looks.');
        expect(notesIn(detail(ui))).toEqual([]);
        expect(inHost(detail(ui), 'skill-form-claude').querySelector('.cc-note__sub').textContent).toBe(S.replaced);
        await press(ui.byId('skill-form-claude-undo'));
        expect(valuesOf(ui)).toEqual({ name: 'Plan the week', description: 'Use when someone asks what to do this week.', instructions: 'List the tasks due this week.' });
    });

    it('Back and Cancel leave the skill as it was', async () => {
        const app = await openNew();
        const { ui, press, called } = app;
        typeIn(ui, 'name', 'My draft');
        typeIn(ui, 'instructions', 'Step one.');
        await press(ui.byId('skill-form-claude-choose'));
        await press(ui.byId('skill-chooser-back'));
        expect(chooserIn(detail(ui))).toBe(null);
        expect(ui.byId('skill-form').hidden).toBe(false);
        expect(valuesOf(ui)).toEqual({ name: 'My draft', description: '', instructions: 'Step one.' });
        expect(focused(ui)).toBe('skill-form-claude-choose');

        await choose(app, 'Meeting notes');
        await press(ui.byId('skill-form-cancel'));
        expect(inHost(detail(ui), 'skill-form')).toBe(null);
        expect(called('createSkill')).toEqual([]);
    });

    it('says why a file can’t be used, in view, and leaves the form as it was', async () => {
        const scrolled = [];
        jest.spyOn(FakeElement.prototype, 'scrollIntoView').mockImplementation(function seen(options) { scrolled.push([this.id, options]); });
        const { ui, world, press } = await openNew();
        typeIn(ui, 'name', 'My draft');
        world.files['meeting-notes'] = { outcome: 'refused', reason: 'header_open', file: 'meeting-notes\\SKILL.md' };
        await press(ui.byId('skill-form-claude-choose'));
        const host = detail(ui);
        await pressFocused({ ui, press }, rowOf(host, 'Meeting notes'));
        const error = inHost(host, 'skill-chooser-error');
        expect(error.getAttribute('role')).toBe('alert');
        expect(error.textContent).toBe('“meeting-notes\\SKILL.md” can’t be used: its header has no closing --- line.');
        expect(error.querySelectorAll('.cc-code').map((node) => node.textContent)).toEqual(['---']);
        expect(focused(ui)).toBe('cc-meeting-notes');
        expect(scrolled).toContainEqual(['skill-chooser-error', { block: 'nearest' }]);

        world.picked = { outcome: 'refused', reason: 'too_big', file: 'notes.md' };
        await pressFocused({ ui, press }, ui.byId('skill-chooser-pick'));
        expect(inHost(host, 'skill-chooser-error').textContent).toBe('“notes.md” can’t be used: it’s over 256 KB.');
        expect(focused(ui)).toBe('skill-chooser-pick');
        world.picked = { outcome: 'refused', reason: 'not_text', file: 'logo.png' };
        await press(ui.byId('skill-chooser-pick'));
        expect(inHost(host, 'skill-chooser-error').textContent).toBe('“logo.png” can’t be used: it isn’t text.');
        world.picked = { outcome: 'refused', reason: 'something else', file: 'odd.md' };
        await press(ui.byId('skill-chooser-pick'));
        expect(inHost(host, 'skill-chooser-error').textContent).toBe('“odd.md” can’t be used: it can’t be opened.');

        world.picked = { outcome: 'cancelled' };
        await press(ui.byId('skill-chooser-pick'));
        expect(inHost(host, 'skill-chooser-error')).toBe(null);
        expect(chooserIn(host)).not.toBe(null);

        await press(ui.byId('skill-chooser-back'));
        expect(valuesOf(ui)).toEqual({ name: 'My draft', description: '', instructions: '' });
        expect(inHost(host, 'skill-form-claude-choose')).not.toBe(null);
    });

    it('uses no answer that comes after Back', async () => {
        let release = null;
        const { ui, world, press } = await openNew({ known: { readClaudeSkill: () => new Promise((resolve) => { release = resolve; }) } });
        await press(ui.byId('skill-form-claude-choose'));
        await press(rowOf(detail(ui), 'Meeting notes'));
        await press(rowOf(detail(ui), 'Release notes'));
        await press(ui.byId('skill-chooser-back'));
        release(world.files['meeting-notes']);
        await ui.settle();
        expect(valuesOf(ui)).toEqual({ name: '', description: '', instructions: '' });
        expect(inHost(detail(ui), 'skill-form-claude-file')).toBe(null);
    });

    it('opens the list in place of the form in an agent’s Edit too', async () => {
        const app = await openEdit();
        const { ui, press } = app;
        const host = ui.byId('agent-skill-form');
        await press(ui.byId('skill-form-claude-choose'));
        expect(inHost(host, 'skill-chooser-title').tagName).toBe('H1');
        await press(rowOf(host, 'Meeting notes'));
        expect(valuesOf(ui).name).toBe('Meeting notes');
        await press(ui.byId('skill-form-cancel'));
        expect(ui.byId('agent-edit-form').hidden).toBe(false);
        expect(chooserIn(host)).toBe(null);
    });
});

describe('a part longer than its limit', () => {
    const LONG = 'Check every row of every table. '.repeat(196).trim();

    it('is kept whole, says how long it is, counts how far over, and Save stays refused until it fits', async () => {
        const { ui, world, press, called } = await openNew();
        expect(LONG.length).toBe(6271);
        world.picked = brought('pdf', 'PDF processing guide', { instructions: LONG });
        await press(ui.byId('skill-form-claude-choose'));
        await press(ui.byId('skill-chooser-pick'));
        expect(ui.byId('skill-form-instructions').value).toBe(LONG);
        expect(why(ui, 'instructions')).toBe('This is 6,271 characters. Shorten it to 4,000.');
        expect(ui.byId('skill-form-instructions-count').textContent).toBe('2,271 over');
        expect(ui.byId('skill-form-instructions-count').classList.contains('field-count--over')).toBe(true);
        expect(ui.byId('skill-form-instructions').getAttribute('aria-invalid')).toBe('true');

        await submit(ui);
        expect(called('createSkill')).toEqual([]);
        expect(focused(ui)).toBe('skill-form-instructions');
        expect(why(ui, 'instructions')).toBe('This is 6,271 characters. Shorten it to 4,000.');

        typeIn(ui, 'instructions', LONG.slice(0, 5000));
        expect(why(ui, 'instructions')).toBe('This is 5,000 characters. Shorten it to 4,000.');
        expect(ui.byId('skill-form-instructions-count').textContent).toBe('1,000 over');
        typeIn(ui, 'instructions', LONG.slice(0, 4000));
        expect(why(ui, 'instructions')).toBe(null);
        expect(ui.byId('skill-form-instructions-count').textContent).toBe('0 characters left');
        expect(ui.byId('skill-form-instructions-count').classList.contains('field-count--over')).toBe(false);
    });

    it('flags a long name the same way', async () => {
        const { ui, world, press } = await openNew();
        world.picked = brought('long', 'N'.repeat(95));
        await press(ui.byId('skill-form-claude-choose'));
        await press(ui.byId('skill-chooser-pick'));
        expect(why(ui, 'name')).toBe('This is 95 characters. Shorten it to 80.');
        expect(ui.byId('skill-form-name-count').textContent).toBe('15 over');
        expect(why(ui, 'description')).toBe(null);
    });
});

describe('saving', () => {
    it('saves a skill brought in like one written here', async () => {
        const app = await openNew();
        const { ui, called } = app;
        await choose(app, 'Meeting notes');
        await submit(ui);
        expect(called('createSkill')).toEqual([[{ name: 'Meeting notes', description: 'Use for meeting notes.', instructions: 'Do meeting notes, step by step.' }]]);
        expect(inHost(detail(ui), 'skill-form')).toBe(null);
        expect(ui.byId('skill-note').textContent).toBe(strings.skills.savedOn.replace('{skill}', 'Meeting notes'));
    });
});
