/* AlianHub Agents: finding Claude Code, its own install and sign-in, and the plan check. */
const { EventEmitter } = require('events');
const path = require('path').win32;
const { LOWEST_VERSION, findClaude, isTooOld, parseVersion, nativeInstallPath } = require('../agents-app/main/claude/find');
const { readStatus, signInStatus, openSignIn } = require('../agents-app/main/claude/account');
const { createInstaller, installCommand } = require('../agents-app/main/claude/install');
const { createClaude, PHASE } = require('../agents-app/main/claude');
const { systemTool } = require('../agents-app/main/helpers/systemTool');

const HOME = 'C:\\Users\\sam';
const fakeFs = (existing) => ({ existsSync: (p) => existing.includes(p) });
const fakeExecFile = (answers) => jest.fn((file, args, options, cb) => {
    const key = `${path.basename(file)} ${args.join(' ')}`;
    const answer = answers[key];
    if (!answer) return cb(Object.assign(new Error('not found'), { code: 1 }), '');
    return cb(answer.error || null, answer.stdout || '');
});

describe('finding Claude Code', () => {
    it('finds Anthropic\'s own install, then the exe behind the npm shim', async () => {
        const native = nativeInstallPath(HOME);
        const execFileImpl = fakeExecFile({ 'claude.exe --version': { stdout: '2.1.400 (Claude Code)' } });
        expect((await findClaude({ platform: 'win32', fs: fakeFs([native]), execFileImpl, home: HOME })).path).toBe(native);

        const shimExe = path.join('C:\\nodejs', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
        const where = fakeExecFile({ 'where.exe $PATH:claude': { stdout: 'C:\\nodejs\\claude\r\nC:\\nodejs\\claude.cmd\r\n' }, 'claude.exe --version': { stdout: '2.1.353' } });
        expect(await findClaude({ platform: 'win32', fs: fakeFs([shimExe]), execFileImpl: where, home: HOME })).toEqual({ found: true, path: shimExe, version: '2.1.353' });
    });

    it('asks Windows\' own where, and only along PATH, so a program in the current folder is never taken for Claude', async () => {
        const execFileImpl = fakeExecFile({});
        await findClaude({ platform: 'win32', fs: fakeFs([]), execFileImpl, home: HOME });
        expect(execFileImpl.mock.calls.map(([file, args]) => [file, args])).toEqual([[systemTool('where.exe'), ['$PATH:claude']]]);
        expect(path.isAbsolute(systemTool('where.exe'))).toBe(true);
    });

    it('says when it is not there', async () => {
        expect(await findClaude({ platform: 'win32', fs: fakeFs([]), execFileImpl: fakeExecFile({}), home: HOME })).toEqual({ found: false, path: null, version: null });
    });

    it('reads the version', () => {
        expect(parseVersion('2.1.353 (Claude Code)')).toBe('2.1.353');
        expect(parseVersion('nothing')).toBeNull();
    });

    it('knows one that is older than the folder fence was tried with, and holds none back that names no version', () => {
        const old = (version) => isTooOld(version, '2.1.353');
        expect(['2.1.352', '2.1.99', '2.0.999', '1.99.400', '2.1.352-beta.1'].filter((version) => !old(version))).toEqual([]);
        expect(['2.1.353', '2.1.354', '2.1.1000', '2.2.0', '3.0.0', '2.1.400-beta.1', null].filter(old)).toEqual([]);
        expect(isTooOld(LOWEST_VERSION)).toBe(false);
    });
});

describe('the sign-in and plan check', () => {
    const status = { loggedIn: true, authMethod: 'claude.ai', email: 'sam@example.com', orgName: 'Acme', subscriptionType: 'max', configDirectory: 'C:\\Users\\sam\\.claude' };

    it('asks Claude Code itself and keeps nothing personal', async () => {
        const execFileImpl = fakeExecFile({ 'claude.exe auth status --json': { stdout: JSON.stringify(status) } });
        const read = await signInStatus('C:\\claude.exe', { execFileImpl });
        expect(read).toEqual({ known: true, signedIn: true, method: 'claude.ai', plan: 'max', paidBy: 'plan', planOk: true });
        expect(JSON.stringify(read)).not.toMatch(/sam|Acme|\.claude/);
        expect(execFileImpl.mock.calls[0][1]).toEqual(['auth', 'status', '--json']);
    });

    it('reads a signed-out answer even when the program exits with an error', async () => {
        const execFileImpl = fakeExecFile({ 'claude.exe auth status --json': { error: Object.assign(new Error('exit 1'), { code: 1 }), stdout: '{"loggedIn":false}' } });
        expect((await signInStatus('C:\\claude.exe', { execFileImpl })).signedIn).toBe(false);
    });

    it('turns a free plan away, and lets an API key or a paid plan through', () => {
        expect(readStatus(JSON.stringify({ ...status, subscriptionType: 'free' })).planOk).toBe(false);
        expect(readStatus(JSON.stringify({ loggedIn: true, authMethod: 'api_key' })).planOk).toBe(true);
        expect(readStatus(JSON.stringify({ ...status, subscriptionType: 'pro' })).planOk).toBe(true);
        expect(readStatus('not json')).toEqual(expect.objectContaining({ known: false, signedIn: false }));
    });

    it('says whether a plan or an API key pays for the work, and nothing when Claude does not say', () => {
        const paidBy = (answer) => readStatus(JSON.stringify(answer)).paidBy;
        expect(paidBy(status)).toBe('plan');
        expect(paidBy({ ...status, apiKeySource: 'none' })).toBe('plan');
        expect(paidBy({ loggedIn: true, authMethod: 'claude.ai' })).toBe('plan');
        expect(paidBy({ loggedIn: true, authMethod: 'api_key' })).toBe('key');
        expect(paidBy({ loggedIn: true, authMethod: 'api_key_helper' })).toBe('key');
        expect(paidBy({ ...status, apiKeySource: 'ANTHROPIC_API_KEY' })).toBe('key');
        expect(paidBy({ loggedIn: true, authMethod: 'third_party' })).toBeNull();
        expect(paidBy({ ...status, loggedIn: false })).toBeNull();
        expect(readStatus('not json').paidBy).toBeNull();
    });

    it('opens Claude\'s own sign-in in its own window, in every way it offers', async () => {
        const calls = [];
        const spawnImpl = (file, args, options) => {
            calls.push({ file, args, options });
            const child = new EventEmitter();
            setImmediate(() => child.emit('exit', 0));
            return child;
        };
        expect(await openSignIn('C:\\claude.exe', { spawnImpl })).toEqual({ ok: true, code: 0 });
        await openSignIn('C:\\claude.exe', { way: 'console', spawnImpl });
        await openSignIn('C:\\claude.exe', { way: 'sso', spawnImpl });
        expect(calls.map((c) => c.args)).toEqual([['auth', 'login'], ['auth', 'login', '--console'], ['auth', 'login', '--sso']]);
        expect(calls[0].options).toEqual(expect.objectContaining({ detached: true, windowsHide: false, shell: false }));
    });
});

describe('the installer', () => {
    const child = (code) => {
        const c = new EventEmitter();
        c.kill = jest.fn();
        if (code !== null) setImmediate(() => c.emit('exit', code));
        return c;
    };

    it('is Anthropic\'s own published one', () => {
        expect(installCommand()).toEqual({ file: systemTool('WindowsPowerShell\\v1.0\\powershell.exe'), args: expect.arrayContaining(['-NoProfile', 'irm https://claude.ai/install.ps1 | iex']) });
    });

    it('never runs without the person agreeing', async () => {
        const spawnImpl = jest.fn();
        expect(await createInstaller({ spawnImpl }).install()).toEqual({ ok: false, reason: 'notAgreed' });
        expect(await createInstaller({ spawnImpl }).install({ agreed: 'yes' })).toEqual({ ok: false, reason: 'notAgreed' });
        expect(spawnImpl).not.toHaveBeenCalled();
    });

    it('runs once at a time and reports how it went', async () => {
        const spawnImpl = jest.fn(() => child(0));
        const installer = createInstaller({ spawnImpl });
        const [a, b] = [installer.install({ agreed: true }), installer.install({ agreed: true })];
        expect(await a).toEqual({ ok: true });
        expect(await b).toEqual({ ok: true });
        expect(spawnImpl).toHaveBeenCalledTimes(1);
        expect(await createInstaller({ spawnImpl: () => child(5) }).install({ agreed: true })).toEqual({ ok: false, reason: 'failed', code: 5 });
    });

    it('gives up on an installer that hangs', async () => {
        const hung = child(null);
        const installer = createInstaller({ spawnImpl: () => hung, timeoutMs: 5 });
        expect(await installer.install({ agreed: true })).toEqual({ ok: false, reason: 'tooSlow' });
        expect(hung.kill).toHaveBeenCalled();
    });
});

describe('Claude on this PC', () => {
    const make = ({ found = true, version = LOWEST_VERSION, account = { signedIn: true, planOk: true, method: 'claude.ai', paidBy: 'plan' }, installOk = true } = {}) => {
        let installed = false;
        const claude = createClaude({
            find: async () => (found || installed ? { found: true, path: 'C:\\claude.exe', version: installed ? LOWEST_VERSION : version } : { found: false }),
            status: async () => account,
            signIn: jest.fn(async () => ({ ok: true })),
            installer: { busy: () => false, install: jest.fn(async () => { installed = installOk; return { ok: installOk }; }) },
        });
        return claude;
    };

    it('is ready when found, signed in and on a plan that works', async () => {
        const claude = make();
        expect(await claude.ready()).toEqual({ ok: true, bin: 'C:\\claude.exe' });
        expect(claude.state()).toEqual(expect.objectContaining({ phase: PHASE.READY, version: LOWEST_VERSION }));
    });

    it('tells the window whether a plan or an API key pays', async () => {
        expect((await make().refresh()).paidBy).toBe('plan');
        expect((await make({ account: { signedIn: true, planOk: true, method: 'claude.ai', paidBy: 'key' } }).refresh()).paidBy).toBe('key');
        expect((await make({ found: false }).refresh()).paidBy).toBeNull();
    });

    it('says what is missing', async () => {
        expect((await make({ found: false }).refresh()).phase).toBe(PHASE.NOT_FOUND);
        expect((await make({ account: { signedIn: false, planOk: true } }).refresh()).phase).toBe(PHASE.SIGNED_OUT);
        expect((await make({ account: { signedIn: true, planOk: false } }).refresh()).phase).toBe(PHASE.NO_PLAN);
        expect((await make({ found: false }).ready()).ok).toBe(false);
    });

    it('does no job with a Claude Code that is too old until it is updated', async () => {
        const old = make({ version: '2.1.200' });
        expect((await old.ready()).ok).toBe(false);
        expect(old.state()).toEqual(expect.objectContaining({ phase: PHASE.TOO_OLD, version: '2.1.200', paidBy: null }));
        expect((await old.install()).phase).toBe(PHASE.TOO_OLD);
        expect(await old.install({ agreed: true })).toEqual(expect.objectContaining({ phase: PHASE.READY, version: LOWEST_VERSION }));
        expect((await old.ready()).ok).toBe(true);

        const stuck = make({ version: '2.1.200', installOk: false });
        expect(await stuck.install({ agreed: true })).toEqual(expect.objectContaining({ phase: PHASE.TOO_OLD, installFailed: true }));
    });

    it('installs only after the person agrees, and says when it did not work', async () => {
        const claude = make({ found: false });
        await claude.refresh();
        expect((await claude.install()).phase).toBe(PHASE.NOT_FOUND);
        expect((await claude.install({ agreed: true })).phase).toBe(PHASE.READY);
        const broken = make({ found: false, installOk: false });
        expect(await broken.install({ agreed: true })).toEqual(expect.objectContaining({ phase: PHASE.NOT_FOUND, installFailed: true }));
    });
});
