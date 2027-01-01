/* AlianHub Agents: the Claude row in Settings always says where you stand and what to press. */
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { planName, signOutClaude } = require('../agents-app/main/claude/account');
const { createClaude, PHASE } = require('../agents-app/main/claude');
const { loadRenderer, openApp, signedIn: signedInTo } = require('./support/agentsRenderer');

const BIN = 'C:\\claude.exe';

const fakeExecFile = (answers) => jest.fn((file, args, options, cb) => {
    const answer = answers[`${path.win32.basename(file)} ${args.join(' ')}`];
    if (!answer) return cb(Object.assign(new Error('not found'), { code: 1 }), '');
    return cb(answer.error || null, answer.stdout || '');
});

describe('the plan\'s name and Claude Code\'s own sign-out', () => {
    it('names the plan as Claude writes it, and nothing when it does not say', () => {
        expect(['max', 'pro', 'team', 'enterprise'].map(planName)).toEqual(['Max', 'Pro', 'Team', 'Enterprise']);
        expect(['claude_max', 'Max', 'max_20x', 'team_premium'].map(planName)).toEqual(['Max', 'Max', 'Max', 'Team']);
        expect([null, undefined, '', 'free', 'promax', 'maximum', 'api'].map(planName)).toEqual(Array(7).fill(null));
    });

    it('signs out through Claude Code itself', async () => {
        const execFileImpl = fakeExecFile({ 'claude.exe auth logout': { stdout: 'Successfully logged out' } });
        expect(await signOutClaude(BIN, { execFileImpl })).toEqual({ ok: true });
        expect(execFileImpl.mock.calls[0][1]).toEqual(['auth', 'logout']);
        expect(await signOutClaude(BIN, { execFileImpl: fakeExecFile({}) })).toEqual({ ok: false });
    });

    const claudeWith = (accounts, signOut) => {
        const answers = accounts.slice();
        return createClaude({
            find: async () => ({ found: true, path: BIN, version: '2.1.400' }),
            status: async () => answers.length > 1 ? answers.shift() : answers[0],
            signOut,
            installer: { busy: () => false, install: async () => ({ ok: true }) },
        });
    };
    const signedIn = { signedIn: true, method: 'claude.ai', plan: 'max', planOk: true };
    const signedOut = { signedIn: false, method: null, plan: null, planOk: true };

    it('keeps the plan\'s name while signed in, and drops it when signed out', async () => {
        expect(await claudeWith([signedIn]).refresh()).toEqual(expect.objectContaining({ phase: PHASE.READY, plan: 'Max' }));
        expect(await claudeWith([{ ...signedIn, plan: null }]).refresh()).toEqual(expect.objectContaining({ phase: PHASE.READY, plan: null }));
        expect(await claudeWith([signedOut]).refresh()).toEqual(expect.objectContaining({ phase: PHASE.SIGNED_OUT, plan: null }));
    });

    it('checks again after signing out, and says so when Claude Code would not', async () => {
        const signOut = jest.fn(async () => ({ ok: true }));
        const claude = claudeWith([signedIn, signedOut], signOut);
        await claude.refresh();
        expect(await claude.signOut()).toEqual(expect.objectContaining({ phase: PHASE.SIGNED_OUT, plan: null, signOutFailed: false }));
        expect(signOut).toHaveBeenCalledWith(BIN);

        const stuck = claudeWith([signedIn], async () => ({ ok: false }));
        await stuck.refresh();
        expect(await stuck.signOut()).toEqual(expect.objectContaining({ phase: PHASE.READY, signOutFailed: true }));
        expect(await stuck.refresh()).toEqual(expect.objectContaining({ signOutFailed: false }));
    });
});

const appState = (claude) => ({
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] }, jobs: { phase: 'idle' },
    questions: { phase: 'ok', list: [], count: 0 }, claude: { version: '2.1.400', installFailed: false, signOutFailed: false, plan: null, ...claude },
});

const openSettings = async (claude) => {
    const handlers = {};
    const calls = [];
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (name === 'state') return Promise.resolve(appState(claude));
                if (name.startsWith('on')) { handlers[name] = args[0]; return undefined; }
                calls.push([name, ...args]);
                return Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    await ui.settle();
    ui.goTo('settings');
    await ui.settle();
    const row = () => ({
        body: ui.byId('settings-claude').textContent,
        button: ui.byId('settings-claude-action').hidden ? null : ui.byId('settings-claude-action').textContent,
        main: ui.byId('settings-claude-action').className.includes('btn--primary'),
        asking: ui.byId('claude-ask').hidden ? null : ui.byId('claude-ask-text').textContent,
        error: ui.byId('settings-claude-error').hidden ? null : ui.byId('settings-claude-error').textContent,
    });
    const push = async (next) => { handlers.onState(appState(next)); await ui.settle(); };
    return { ui, calls, row, push, press: async (id) => { ui.byId(id).click(); await ui.settle(); } };
};

describe('jobs that wait for Claude Code', () => {
    it('say whether it needs a sign-in or an update', async () => {
        const waitFor = async (claude) => (await openApp({ state: signedInTo({ claude, jobs: { phase: 'notReady' } }) })).byId('jobs-status').textContent;
        expect(await waitFor({ phase: 'signedOut' })).toBe(strings.jobs.notReady);
        expect(await waitFor({ phase: 'tooOld', version: '2.1.200' })).toBe(strings.jobs.notReadyOld);
    });
});

describe('the Claude row in Settings', () => {
    it('says where you stand and offers the one button for it', async () => {
        const words = strings.settings;
        const expected = [
            [{ phase: 'ready', plan: 'Max' }, 'Signed in with your Claude Max plan.', words.claudeSignOut, false],
            [{ phase: 'ready', plan: null }, words.claudeReady, words.claudeSignOut, false],
            [{ phase: 'ready', plan: null, paidBy: 'key' }, 'Uses your API key.', words.claudeSignOut, false],
            [{ phase: 'ready', plan: 'Max', paidBy: 'key' }, 'Uses your API key.', words.claudeSignOut, false],
            [{ phase: 'signedOut' }, 'Not signed in. Your agents can’t work until you sign in.', 'Sign in to Claude', true],
            [{ phase: 'noPlan' }, 'This Claude account’s plan doesn’t include Claude Code.', 'Use another account', false],
            [{ phase: 'signingIn' }, 'Finish signing in in Claude’s own window.', 'Check again', false],
            [{ phase: 'notFound' }, 'Claude Code isn’t installed on this computer.', 'Install Claude Code', false],
            [{ phase: 'notFound', installFailed: true }, strings.connect.claude.installFailed, 'Install Claude Code', false],
            [{ phase: 'tooOld', version: '2.1.200' }, 'Claude Code 2.1.200 is too old for your agents. They can’t work until you update it.', 'Update Claude Code', false],
            [{ phase: 'tooOld', version: '2.1.200', installFailed: true }, strings.connect.claude.installFailed, 'Update Claude Code', false],
            [{ phase: 'installing' }, strings.connect.claude.installing, null, false],
            [{ phase: 'checking' }, strings.connect.claude.checking, null, false],
        ];
        expect(words.claudeReady).toBe('Signed in with your own plan.');
        const { row, push } = await openSettings({ phase: 'checking' });
        for (const [claude, body, button, main] of expected) {
            await push(claude);
            expect(row()).toEqual({ body, button, main: Boolean(button) && main, asking: null, error: null });
        }
    });

    it('asks before signing out, and says a terminal is signed out too', async () => {
        const { row, press, calls } = await openSettings({ phase: 'ready', plan: 'Pro' });
        await press('settings-claude-action');
        expect(row().button).toBeNull();
        expect(row().asking).toBe(strings.settings.claudeSignOutAsk);
        expect(row().asking).toMatch(/terminal/);
        expect(calls.some(([name]) => name === 'claudeSignOut')).toBe(false);

        await press('claude-ask-no');
        expect(row()).toEqual(expect.objectContaining({ button: strings.settings.claudeSignOut, asking: null }));

        await press('settings-claude-action');
        await press('claude-ask-yes');
        expect(calls.filter(([name]) => name === 'claudeSignOut')).toEqual([['claudeSignOut']]);
        expect(row().asking).toBeNull();
    });

    it('says so when Claude Code would not sign out', async () => {
        const { row, push } = await openSettings({ phase: 'ready', plan: 'Max' });
        await push({ phase: 'ready', plan: 'Max', signOutFailed: true });
        expect(row().error).toBe(strings.settings.claudeSignOutFailed);
        await push({ phase: 'signedOut' });
        expect(row().error).toBeNull();
    });

    it('signs in, checks again, or installs after asking', async () => {
        const signedOut = await openSettings({ phase: 'signedOut' });
        await signedOut.press('settings-claude-action');
        expect(signedOut.calls).toContainEqual(['claudeSignIn', 'claude']);

        const noPlan = await openSettings({ phase: 'noPlan' });
        await noPlan.press('settings-claude-action');
        expect(noPlan.calls).toContainEqual(['claudeSignIn', 'claude']);

        const signingIn = await openSettings({ phase: 'signingIn' });
        await signingIn.press('settings-claude-action');
        expect(signingIn.calls).toContainEqual(['claudeCheck']);

        const missing = await openSettings({ phase: 'notFound' });
        await missing.press('settings-claude-action');
        expect(missing.row().asking).toBe(strings.connect.claude.installAsk);
        expect(missing.calls.some(([name]) => name === 'claudeInstall')).toBe(false);
        await missing.press('claude-ask-yes');
        expect(missing.calls).toContainEqual(['claudeInstall', true]);

        const old = await openSettings({ phase: 'tooOld', version: '2.1.200' });
        await old.press('settings-claude-action');
        expect(old.row().asking).toBe(strings.connect.claude.installAsk);
        await old.press('claude-ask-yes');
        expect(old.calls).toContainEqual(['claudeInstall', true]);
    });

    it('drops a question that no longer fits when Claude changes', async () => {
        const { row, press, push } = await openSettings({ phase: 'ready', plan: 'Max' });
        await press('settings-claude-action');
        expect(row().asking).not.toBeNull();
        await push({ phase: 'signedOut' });
        expect(row()).toEqual(expect.objectContaining({ asking: null, button: 'Sign in to Claude' }));
    });
});
