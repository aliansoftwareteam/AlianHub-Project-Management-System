/* AlianHub Agents: "Needs you" is AlianHub's Inbox, in AlianHub's own words, with a way to open it there. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { alianhubLink } = require('../agents-app/main/helpers/alianhubLinks');
const { loadRenderer } = require('./support/agentsRenderer');

const COMPANY = '6f00000000000000000000c1';
const WEB_WORDS = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'src', 'locales', 'en.js'), 'utf8');
const webWord = (key) => {
    const found = new RegExp(`^\\s*${key}: "([^"]*)"`, 'm').exec(WEB_WORDS);
    if (!found) throw new Error(`AlianHub has no word ${key}`);
    return found[1];
};

const allStrings = (node, at = '') => Object.entries(node).flatMap(([key, value]) => (value && typeof value === 'object' ? allStrings(value, at ? `${at}.${key}` : key) : [[at ? `${at}.${key}` : key, String(value)]]));

const question = (id, title) => ({ proposalId: id, runId: 'run-1', agentId: 'a1', agentName: 'Writer', title, text: title, where: { kind: 'task', name: 'Reply to Sam' }, yesKind: 'comment', undoable: true, createdAt: new Date(1800000000000).toISOString() });

const openInbox = async (list, { opened = { ok: true } } = {}) => {
    const openInAlianHub = jest.fn(async () => opened);
    const state = {
        phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme', claude: { phase: 'ready' },
        folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] }, jobs: { phase: 'idle' },
        questions: { phase: 'ok', list, count: list.length },
    };
    const known = { state: async () => state, talkState: async () => null, openInAlianHub };
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => (known[name] ? known[name](...args) : (name.startsWith('on') ? undefined : Promise.resolve(null)));
        },
    });
    const ui = loadRenderer({ agents });
    await ui.settle();
    ui.goTo('needs');
    await ui.settle();
    return { ui, openInAlianHub };
};

describe('the Inbox, named as in AlianHub', () => {
    it('leaves no "needs you" in the app\'s words', () => {
        const left = allStrings(strings).filter(([, text]) => /\bneeds? (you|me)\b/i.test(text));
        expect(left).toEqual([]);
    });

    it('uses AlianHub\'s own words for the Inbox, its tab and its empty list', () => {
        expect(strings.nav.inbox).toBe(webWord('inbox'));
        expect(strings.needs.title).toBe(webWord('inbox'));
        expect(strings.needs.heading).toBe(webWord('tab_approval'));
        expect(strings.small.needsNone).toBe(webWord('zero_approval'));
        expect(strings.needs.noneBody.startsWith(`${webWord('zero_approval')}.`)).toBe(true);
        const [one, many] = webWord('next_approvals').split(' | ').map((s) => s.replace(/\.$/, ''));
        expect(strings.small.needsOne).toBe(one);
        expect(strings.small.needsMany).toBe(many.replace('{n}', '{count}'));
        expect(strings.alerts.manyTitle).toBe(many.replace('{n}', '{count}'));
    });

    it('shows "Inbox" in the side bar and on the page, with the count beside "Needs your approval"', async () => {
        const { ui } = await openInbox([question('p1', 'Writer wants to comment'), question('p2', 'Writer wants to comment again')]);
        const words = (key) => ui.document.querySelectorAll(`[data-i18n="${key}"]`).map((node) => node.textContent);
        expect(words('nav.inbox')).toEqual(['Inbox']);
        expect(ui.byId('needs-badge').textContent).toBe('2');
        expect(ui.byId('nav-needs').getAttribute('aria-label')).toBe('Inbox, 2 need your approval');
        expect(ui.byId('needs-title').textContent).toBe('Inbox');
        expect(words('needs.heading')).toEqual(['Needs your approval']);
        expect(ui.byId('needs-count').textContent).toBe('2');
        expect(ui.byId('needs-count').hidden).toBe(false);
        expect(ui.byId('needs-list').children).toHaveLength(2);
    });

    it('names a single one that waits as one, not as many', async () => {
        const { ui } = await openInbox([question('p1', 'Writer wants to comment')]);
        expect(ui.byId('nav-needs').getAttribute('aria-label')).toBe('Inbox, 1 needs your approval');
    });

    it('says nothing waits for your approval when the list is empty', async () => {
        const { ui } = await openInbox([]);
        expect(ui.byId('needs-count').hidden).toBe(true);
        expect(ui.byId('needs-status').textContent).toBe(strings.needs.noneBody);
    });

    it('opens the same tab in AlianHub, and says so when it cannot', async () => {
        const { ui, openInAlianHub } = await openInbox([]);
        ui.byId('needs-alianhub').click();
        await ui.settle();
        expect(openInAlianHub).toHaveBeenCalledWith('inbox');
        expect(ui.byId('needs-status').textContent).toBe(strings.needs.noneBody);

        const failing = await openInbox([], { opened: { ok: false } });
        failing.ui.byId('needs-alianhub').click();
        await failing.ui.settle();
        expect(failing.ui.byId('needs-status').textContent).toBe(strings.needs.openFailed);
    });
});

describe('the address of a place in AlianHub', () => {
    it('leads to the Inbox tab of the company signed in to', () => {
        expect(alianhubLink('inbox', { workspace: 'http://localhost:4000', companyId: COMPANY })).toBe(`http://localhost:4000/#/${COMPANY}/inbox?tab=approval`);
        expect(alianhubLink('inbox', { workspace: 'https://pm.example.com/hub/', companyId: COMPANY })).toBe(`https://pm.example.com/hub/#/${COMPANY}/inbox?tab=approval`);
    });

    it('gives nothing for an unknown place, a bad company or a workspace that is not a web address', () => {
        expect(alianhubLink('settings', { workspace: 'http://localhost:4000', companyId: COMPANY })).toBeNull();
        expect(alianhubLink('toString', { workspace: 'http://localhost:4000', companyId: COMPANY })).toBeNull();
        expect(alianhubLink('inbox', { workspace: 'http://localhost:4000', companyId: '../x' })).toBeNull();
        ['javascript:alert(1)', 'file:///C:/x', '', 'not a url'].forEach((workspace) => expect(alianhubLink('inbox', { workspace, companyId: COMPANY })).toBeNull());
    });
});
