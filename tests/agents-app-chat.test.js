/* AlianHub Agents task 138: the talk panel reads like a chat, with whole, formatted replies. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const strings = require('../agents-app/locales/en.json');
const TeamView = require('../agents-app/renderer/teamView');
const { createParser, KIND } = require('../agents-app/main/claude/parser');
const { createDocument, loadRenderer } = require('./support/agentsRenderer');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');
const T0 = 1800000000000;
const ROSTER = [{ key: 'lead', agentId: 'a1', name: 'Planner', role: 'lead' }, { key: 'writer', agentId: 'a2', name: 'Writer', role: 'helper' }];
const TEAM = { runId: 'run-1', teamId: 'team-1', teamName: 'Blog team', note: '', roster: ROSTER, left: [], atOnce: 3 };
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] },
    jobs: { phase: 'working', runId: 'run-1', team: TEAM }, motion: true,
};
const INTRODUCE = "Hi, I'm Planner.\n\n**What I can do for you in AlianHub:**\n- Read tasks and docs\n- Create tasks\n\n**How I work:**\n- I only act for you.";
const ENTRIES = [
    { id: 'e1', at: T0 - 60000, from: 'person', to: { agentId: 'a1', name: 'Planner', lead: true }, text: 'introduce your self' },
    { id: 'e2', at: T0 - 50000, from: 'agent', agentKey: 'lead', agentName: 'Planner', text: INTRODUCE },
    { id: 'e3', at: T0 - 40000, from: 'agent', agentKey: 'lead', agentName: 'Planner', text: 'More in [the guide](https://docs.alianhub.com/agents).' },
    { id: 'e4', at: T0 - 30000, from: 'person', to: { agentId: 'a2', name: 'Writer', lead: false }, text: 'Write it in French.' },
    { id: 'e5', at: T0 - 20000, from: 'app', key: 'talk.app.passOn', params: { name: 'Writer' }, text: 'The lead will pass it on to Writer at the next step.' },
    { id: 'e6', at: T0 - 10000, from: 'agent', agentKey: 'writer', agentName: 'Writer', text: '- **Bonjour**\n- Merci' },
];

const all = (node) => [node, ...node.descendants()];
const withClass = (node, name) => all(node).filter((n) => n.className.split(/\s+/).includes(name));
const tags = (node, tag) => all(node).filter((n) => n.tagName === tag.toUpperCase());
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const openTeamScreen = async ({ talk = null, closeUp = null } = {}) => {
    const handlers = {};
    const openLink = jest.fn(async () => ({ ok: true }));
    const known = {
        state: async () => STATE,
        talkState: async (key) => (typeof talk === 'function' ? talk(key) : talk),
        jobSteps: async () => ({ runId: 'run-1', team: TEAM, steps: [{ type: 'step', agent: 'lead', kind: 'reading', file: 'brief.txt' }], lastStepAt: T0 }),
        closeUp: async () => closeUp,
        openLink,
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
    return { ui, handlers, openLink };
};

const chatRows = (ui) => withClass(ui.byId('talk-log'), 'chat')[0].children;

describe('the talk panel as a chat', () => {
    it('puts your messages on the right in a bubble, and each agent on the left with its face and name, once for messages in a row', async () => {
        const { ui } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: ENTRIES, awaitingReply: false } });
        const rows = chatRows(ui);
        expect(rows.map((row) => row.className)).toEqual(['say say--you', 'say', 'say say--more', 'say say--you', 'say-note', 'say']);

        const [you, first, again, toHelper, note, writer] = rows;
        expect(withClass(you, 'say__bubble')[0].textContent).toBe('introduce your self');
        expect(withClass(you, 'say__who')).toHaveLength(0);
        expect(withClass(you, 'sr-only')[0].textContent).toBe('You');

        expect(withClass(first, 'bot')).toHaveLength(1);
        expect(withClass(first, 'bot--blue')).toHaveLength(1);
        expect(withClass(first, 'say__who')[0].textContent).toBe('Planner');
        expect(withClass(again, 'bot')).toHaveLength(0);
        expect(withClass(again, 'say__gap')).toHaveLength(1);
        expect(withClass(again, 'say__who')).toHaveLength(0);
        expect(withClass(again, 'sr-only')[0].textContent).toBe('Planner');

        expect(withClass(toHelper, 'say__who')[0].textContent).toBe('To Writer');
        expect(note.textContent).toBe('The lead will pass it on to Writer at the next step.');
        expect(withClass(writer, 'say__who')[0].textContent).toBe('Writer');
        expect(withClass(writer, 'bot--blue')).toHaveLength(0);
    });

    it('shows each message\'s time', async () => {
        const { ui } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: ENTRIES, awaitingReply: false } });
        const times = withClass(withClass(ui.byId('talk-log'), 'chat')[0], 'say__time').map((n) => n.textContent);
        expect(times).toEqual([ENTRIES[0], ENTRIES[1], ENTRIES[2], ENTRIES[3], ENTRIES[5]].map((e) => clock(e.at)));
    });

    it('shows a reply\'s bold words and lists as formatting, whole', async () => {
        const { ui } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: ENTRIES, awaitingReply: false } });
        const bubble = withClass(chatRows(ui)[1], 'say__bubble')[0];
        expect(tags(bubble, 'strong').map((n) => n.textContent)).toEqual(['What I can do for you in AlianHub:', 'How I work:']);
        expect(tags(bubble, 'ul').map((ul) => ul.children.length)).toEqual([2, 1]);
        expect(bubble.textContent).not.toMatch(/\*\*/);
        expect(bubble.textContent).toContain('I only act for you.');
    });

    it('opens a link from a reply in the browser', async () => {
        const { ui, openLink } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: ENTRIES, awaitingReply: false } });
        const link = tags(chatRows(ui)[2], 'a')[0];
        expect(link.textContent).toBe('the guide');
        link.click();
        expect(openLink).toHaveBeenCalledWith('https://docs.alianhub.com/agents');
    });

    it('builds a reply once and keeps it while new messages arrive', async () => {
        const { ui, handlers } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: ENTRIES, awaitingReply: false } });
        const before = withClass(chatRows(ui)[1], 'md')[0];
        handlers.onTalk({ runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: [...ENTRIES, { id: 'e7', at: T0, from: 'agent', agentKey: 'lead', agentName: 'Planner', text: 'Done.' }], awaitingReply: false });
        expect(withClass(chatRows(ui)[1], 'md')[0]).toBe(before);
        expect(chatRows(ui)).toHaveLength(7);
    });
});

describe('one conversation per team on screen', () => {
    it('asks for the team\'s own conversation when the window does not have it yet', async () => {
        const asked = [];
        const talk = (key) => {
            asked.push(key === undefined ? null : key);
            if (key === 'team-1') return { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries: ENTRIES.slice(0, 2), awaitingReply: false };
            return { runId: 'run-1', jobKey: 'team-1', key: 'team-2', entries: [{ id: 'x', at: T0, from: 'person', to: { name: 'Lead', lead: true }, text: 'For the other team' }], awaitingReply: false };
        };
        const { ui } = await openTeamScreen({ talk });
        expect(asked).toEqual([null, 'team-1']);
        expect(chatRows(ui).map((row) => row.className)).toEqual(['say say--you', 'say']);
        expect(ui.byId('talk-log').textContent).not.toContain('For the other team');
    });

    it('draws a thin line where each job starts, naming the task when the job came from one', async () => {
        const entries = [
            { id: 'j1', at: T0 - 120000, from: 'job', runId: 'run-0', what: 'Write the spring post' },
            { id: 'a1', at: T0 - 110000, from: 'agent', agentKey: 'lead', agentName: 'Planner', text: 'Done.' },
            { id: 'j2', at: T0 - 60000, from: 'job', runId: 'run-1', what: '' },
            { id: 'p1', at: T0 - 60000, from: 'person', to: { name: 'Planner', lead: true }, text: 'Hi' },
            { id: 'a2', at: T0 - 50000, from: 'agent', agentKey: 'lead', agentName: 'Planner', text: 'Hello!' },
        ];
        const { ui } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries, awaitingReply: false } });
        const rows = chatRows(ui);
        expect(rows.map((row) => row.className)).toEqual(['say-job', 'say', 'say-job', 'say say--you', 'say']);
        expect(rows[0].textContent).toBe(`New job · ${clock(T0 - 120000)} · Write the spring post`);
        expect(rows[2].textContent).toBe(`New job · ${clock(T0 - 60000)}`);
        expect(withClass(rows[4], 'bot')).toHaveLength(1);
    });

    it('shows the day with the time for messages from another day', async () => {
        const before = T0 - 3 * 24 * 60 * 60 * 1000;
        const entries = [{ id: 'old', at: before, from: 'person', to: { name: 'Planner', lead: true }, text: 'Last week' }, ENTRIES[0]];
        const { ui } = await openTeamScreen({ talk: { runId: 'run-1', jobKey: 'team-1', key: 'team-1', entries, awaitingReply: false } });
        const [old, today] = withClass(withClass(ui.byId('talk-log'), 'chat')[0], 'say__time').map((n) => n.textContent);
        expect(old).toBe(`${new Date(before).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${clock(before)}`);
        expect(today).toBe(clock(ENTRIES[0].at));
    });
});

describe('whole replies and one-line faces', () => {
    it('reads what an agent says whole, however long', () => {
        const long = Array.from({ length: 400 }, (_, n) => `Line ${n + 1} of the answer.`).join('\n');
        const parser = createParser();
        const events = parser.push(JSON.stringify({ type: 'assistant', message: { model: 'claude-x', content: [{ type: 'text', text: `  ${long}\n` }] }, parent_tool_use_id: null }));
        expect(events).toEqual([{ type: 'step', agent: 'lead', kind: KIND.TALKING, text: long }]);
        expect(long.length).toBeGreaterThan(8000);
    });

    it('keeps the line under a face to one short line, without formatting marks', () => {
        const team = TeamView.createTeam([{ key: 'lead', name: 'Maya', role: 'lead' }, { key: 'ravi', name: 'Ravi', role: 'helper' }]);
        TeamView.applyStep(team, { type: 'step', agent: 'lead', kind: 'talking', text: INTRODUCE.replace('Planner', 'Maya') });
        TeamView.applyStep(team, { type: 'step', agent: 'ravi', kind: 'talking', text: '- **File tools:** Read, Glob and Grep only look at files.\n- **AlianHub:** person_me and projects_list' });
        expect(team.agents.get('lead').line.params.text).toBe("Hi, I'm Maya.");
        const ravi = team.agents.get('ravi').line.params.text;
        expect(ravi).toBe('File tools: Read, Glob and Grep only look at files.');
        expect(ravi).not.toMatch(/\*|\n|^- /);
    });
});

describe('the other places agents talk', () => {
    it('shows what an agent writes up close as formatting', async () => {
        const closeUp = { texts: [{ text: 'First I read the brief.', at: T0 }, { text: '**Plan:**\n1. Draft\n2. Check', at: T0 }], opened: [], steps: [], canStop: false, stopped: false };
        const { ui } = await openTeamScreen({ closeUp });
        ui.byId('team-faces').querySelectorAll('.member__open').find((button) => button.textContent === 'Writer').click();
        await ui.settle();
        const paper = ui.byId('closeup-text');
        expect(paper.children.map((n) => n.className)).toEqual(['md', 'md']);
        expect(tags(paper, 'strong')[0].textContent).toBe('Plan:');
        expect(tags(paper, 'ol')[0].children.map((li) => li.textContent)).toEqual(['Draft', 'Check']);
    });

    it('shows the answer in the ask window as formatting', async () => {
        const document = createDocument(fs.readFileSync(path.join(RENDERER, 'small.html'), 'utf8'));
        const handlers = {};
        const state = { phase: 'connected', paused: false, jobPhase: 'idle', members: [], teams: [], questions: [], shortcut: { ok: false }, motion: true };
        const known = { strings: async () => strings, state: async () => state, ask: async () => ({ outcome: 'given' }) };
        const small = new Proxy({}, {
            get: (target, name) => {
                if (typeof name !== 'string' || name === 'then') return undefined;
                if (known[name]) return known[name];
                if (name.startsWith('on')) return (handler) => { handlers[name] = handler; };
                return () => Promise.resolve(null);
            },
        });
        const context = { document, console, setTimeout, clearTimeout, URLSearchParams, Intl, navigator: { language: 'en' }, location: { search: '?kind=ask' }, small };
        context.window = context;
        vm.createContext(context);
        ['icons.js', 'chatText.js', 'teamView.js', 'faces.js', 'small.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(RENDERER, file), 'utf8'), context, { filename: file }));
        for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
        document.getElementById('ask-text').value = 'what can you do';
        document.getElementById('ask-form').dispatchEvent({ type: 'submit' });
        await new Promise((resolve) => setImmediate(resolve));
        handlers.onTalk({ entries: [{ id: 'x', at: Date.now() + 1000, from: 'agent', agentKey: 'lead', agentName: 'Planner', text: '**Two things:**\n- plan\n- write' }] });
        const reply = document.getElementById('ask-reply');
        expect(tags(reply, 'strong')[0].textContent).toBe('Two things:');
        expect(tags(reply, 'li').map((li) => li.textContent)).toEqual(['plan', 'write']);
    });
});
