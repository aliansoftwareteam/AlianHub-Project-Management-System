/* The clean look draws its icons inline, so a row that lost its icon still reads right in words: these check the icons themselves. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { loadRenderer } = require('./support/agentsRenderer');
const { PATHS } = require('../agents-app/renderer/icons');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');
const AGENT = '6f00000000000000000000c1';
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, teams: { phase: 'ok', list: [] }, jobs: { phase: 'idle' },
    agents: { phase: 'ok', list: [{ _id: AGENT, name: 'Planner', role: 'lead', on: true, mine: true }] },
};
const CHOICES = {
    agentId: AGENT,
    agentName: 'Planner',
    kinds: [
        { kind: 'comment', choice: 'ask', locked: false },
        { kind: 'send', choice: 'never', locked: true, lockedReason: 'only_you_send' },
        { kind: 'delete', choice: 'never', locked: true, lockedReason: 'never_delete' },
    ],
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

const iconsIn = (node) => node.descendants().filter((n) => n.dataset && n.dataset.icon).map((n) => n.dataset.icon);

const namesUsed = () => {
    const names = new Set();
    const add = (text) => (text.match(/'([a-z-]+)'/g) || []).forEach((quoted) => names.add(quoted.slice(1, -1)));
    fs.readdirSync(RENDERER).filter((file) => file.endsWith('.js') && file !== 'icons.js').forEach((file) => {
        const code = fs.readFileSync(path.join(RENDERER, file), 'utf8');
        [/icon:\s*('[a-z-]+')/g, /Icons\.(?:icon|draw)\(([^)]*)\)/g, /STEP_ICONS = \{([^}]*)\}/g, /const icon = ([^;]*);/g]
            .forEach((pattern) => [...code.matchAll(pattern)].forEach((match) => add(match[1])));
    });
    ['index.html', 'small.html'].forEach((file) => {
        const html = fs.readFileSync(path.join(RENDERER, file), 'utf8');
        [...html.matchAll(/data-icon="([a-z-]+)"/g)].forEach((match) => names.add(match[1]));
    });
    return [...names];
};

describe('the clean look keeps its icons', () => {
    it('shows a lock beside every choice that is always off', async () => {
        const ui = await openApp({ state: async () => STATE, choices: async () => ({ outcome: 'ok', choices: CHOICES }) });
        const more = ui.byId('agents-grid').querySelectorAll('button').find((button) => button.textContent === strings.agents.mayDo);
        more.click();
        await ui.settle();
        const locked = ui.byId('choices-rows').querySelectorAll('.choice__locked');
        expect(locked).toHaveLength(2);
        locked.forEach((row) => {
            expect(iconsIn(row)).toEqual(['lock']);
            expect(row.textContent).toBe(strings.choices.alwaysOff);
        });
    });

    it('has every icon the screens name in its set', () => {
        const used = namesUsed();
        expect(used).toEqual(expect.arrayContaining(['lock', 'arrow-back-up', 'alert-triangle', 'world', 'zzz']));
        expect(used.filter((name) => !PATHS[name])).toEqual([]);
    });
});
