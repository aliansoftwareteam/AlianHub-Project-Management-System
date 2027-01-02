/*
 * Runs the real main process of AlianHub Agents, main/background.js, with stand-ins for Electron, Claude Code, AlianHub, the
 * home folder and the clock: no program is started, nothing leaves this computer, and its files go to a temp folder.
 */
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HUB = 'https://hub.example.com';
const COMPANY = '6f00000000000000000000c1';
const PERSON = '6f0000000000000000000003';
const COMPUTER = '6f00000000000000000000e1';
const WRITER = '6f0000000000000000000a01';
const CHECKER = '6f0000000000000000000a02';
const JOB = '6f00000000000000000000aa';
const TALK = '6f00000000000000000000bb';
const CLAUDE = 'C:\\Tools\\claude.exe';
const START = new Date('2027-01-04T09:00:00Z');
const REAL_TIMERS = ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'];
const ACCESS_TOKEN = `x.${Buffer.from(JSON.stringify({ aud: COMPANY, uid: PERSON })).toString('base64url')}.y`;

/* The app is made for Windows only, so the tests see the same of it on every system. */
Object.defineProperty(process, 'platform', { value: 'win32' });

const nothing = () => {};
const methods = (names, answer) => Object.fromEntries(names.split(' ').map((name) => [name, () => answer]));
const ok = (data = {}) => ({ status: 200, body: { status: true, data } });
const waitingJob = (own = {}) => ({ _id: JOB, status: 'queued', computerId: null, trigger: 'manual', agentId: WRITER, agentName: 'Writer', note: 'Plan the week', ...own });

/* AlianHub as the app meets it. `before(request)` may answer in its place; null is a request that gets no answer at all. */
const createHub = ({ runs = [], agents = [], before = nothing } = {}) => {
    const hub = { requests: [], runs, agents, before };

    const aboutRun = (run, what, body) => {
        if (what === 'take') {
            const taken = ok({ run: Object.assign(run, { status: 'running', computerId: COMPUTER }) });
            if (hub.agents.some((agent) => agent._id === run.agentId && agent.on === false)) taken.body.code = 'agent_off';
            return taken;
        }
        if (what === 'passes') return ok({ passes: [{ role: 'lead', token: 'ahp_made_up', agentId: WRITER, name: 'Writer' }], mcpUrl: `${HUB}/mcp` });
        if (what === 'state' && ['done', 'failed'].includes(body.state)) hub.runs = hub.runs.filter((one) => one !== run);
        return ok();
    };

    const usual = ({ path: at, body }) => {
        const [, runId, what] = /\/agents\/runs\/([a-f0-9]{24})\/(\w+)$/.exec(at) || [];
        if (runId) return aboutRun(hub.runs.find((run) => run._id === runId), what, body);
        if (/\/talks$/.test(at)) return ok({ run: { _id: TALK, agentName: 'Checker' }, agent: { name: 'Checker' } });
        return {
            '/api/v2/tracker/handshake': ok({ app: 'alianhub', name: 'Acme', version: '15.5.0', agentsApp: { minAppVersion: '0.1.0' } }),
            '/api/v1/auth/loginAuthTracker': { status: 200, body: { accessToken: ACCESS_TOKEN, refreshToken: 'refresh-1', uid: PERSON } },
            '/api/v2/generateToken': { status: 200, body: { token: ACCESS_TOKEN, refreshToken: 'refresh-2' } },
            '/api/v2/agents/computers': ok({ computer: { _id: COMPUTER, name: 'PC' } }),
            '/api/v2/agents/runs/waiting': ok({ held: null, runs: hub.runs }),
            '/api/v2/agents/on-computer': ok({ agents: hub.agents }),
            '/api/v2/agents/teams': ok({ teams: [] }),
            '/api/v2/agents/questions': ok({ questions: [] }),
        }[at] || ok();
    };

    hub.fetch = async (address, { method = 'GET', headers = {}, body } = {}) => {
        const [, base, at] = /^([^?]*?)(\/api\/[^?]*)/.exec(address);
        const request = { method, base, path: at, headers, body: body ? JSON.parse(body) : null, at: Date.now() };
        hub.requests.push(request);
        const own = await hub.before(request);
        const answer = own === undefined ? usual(request) : own;
        if (!answer) throw new TypeError('fetch failed');
        return { status: answer.status, ok: answer.status < 300, url: answer.url || address, headers: new Map(Object.entries(answer.headers || {})), json: async () => answer.body };
    };
    hub.asked = (pattern) => hub.requests.filter((request) => pattern.test(`${request.method} ${request.path}`));
    return hub;
};

let lastPid = 90000;

class ClaudeProgram extends EventEmitter {
    constructor(args) {
        super();
        lastPid += 1;
        Object.assign(this, { pid: lastPid, args, running: true, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
    }

    end() {
        if (!this.running) return;
        this.running = false;
        setImmediate(() => this.emit('close', 0, null));
    }

    answer(text) {
        this.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: 's1' })}\n`);
        this.end();
    }
}

const standInsFor = (app, { packaged, loginItem }) => {
    const appData = path.join(app.folder, 'AppData');
    const places = { appData, documents: path.join(app.folder, 'Documents'), userData: appData };

    const electronApp = Object.assign(new EventEmitter(), methods('setName setAppUserModelId setAsDefaultProtocolClient'), {
        isPackaged: packaged,
        commandLine: methods('appendSwitch'),
        requestSingleInstanceLock: () => true,
        getVersion: () => '0.1.0',
        setPath: (name, folder) => { places[name] = folder; },
        getPath: (name) => places[name],
        whenReady: () => Promise.resolve(),
        getLoginItemSettings: () => loginItem,
        setLoginItemSettings: (item) => { app.loginWrites.push(item); },
        quit: () => {
            let held = false;
            electronApp.emit('before-quit', { preventDefault: () => { held = true; } });
            if (held) return;
            app.quitAt = Date.now();
            electronApp.emit('will-quit');
        },
    });

    class BrowserWindow extends EventEmitter {
        constructor() {
            super();
            this.webContents = Object.assign(new EventEmitter(), methods('send setWindowOpenHandler'), methods('isDestroyed isLoading isDevToolsOpened', false));
            app.windows.push(this);
        }
    }
    Object.assign(BrowserWindow.prototype, methods('show hide focus restore close setPosition'), methods('isDestroyed isVisible isMinimized', false), methods('loadFile', Promise.resolve()));

    class Tray extends EventEmitter {}
    Object.assign(Tray.prototype, methods('setToolTip setContextMenu'));

    class Notification extends EventEmitter {}
    Object.assign(Notification, methods('isSupported', false));

    const electron = {
        app: electronApp, BrowserWindow, Tray, Notification, dialog: {},
        Menu: methods('buildFromTemplate setApplicationMenu'),
        globalShortcut: { ...methods('register isRegistered', true), ...methods('unregisterAll') },
        ipcMain: { handle: (channel, handler) => app.handlers.set(channel, handler) },
        nativeImage: methods('createFromPath', {}),
        nativeTheme: new EventEmitter(),
        net: methods('isOnline', true),
        powerMonitor: new EventEmitter(),
        powerSaveBlocker: methods('start stop', 1),
        safeStorage: { isEncryptionAvailable: () => true, encryptString: (text) => Buffer.from(text), decryptString: String },
        screen: {},
        session: { defaultSession: { setPermissionRequestHandler: (handler) => { app.onPermission = handler; }, setPermissionCheckHandler: (handler) => { app.hasPermission = handler; } } },
        shell: {
            openExternal: async (address) => { app.opened.push(address); },
            openPath: async (file) => { app.opened.push(file); return ''; },
            showItemInFolder: (file) => { app.shown.push(file); },
        },
        systemPreferences: methods('getAnimationSettings', {}),
    };

    const autoUpdater = Object.assign(new EventEmitter(), methods('setFeedURL'), methods('checkForUpdates', Promise.resolve()), {
        quitAndInstall: () => { app.installs += 1; electronApp.quit(); },
    });

    const io = () => {
        const socket = Object.assign(new EventEmitter(), methods('connect disconnect'), { id: 's1', connected: false, active: true });
        app.sockets.push(socket);
        return socket;
    };

    const execFile = (file, args, options, done) => {
        const name = path.win32.basename(file).replace(/\.exe$/, '');
        if (file !== CLAUDE) app.tools.push(file);
        if (name === 'taskkill') app.programs.find((program) => String(program.pid) === args[1]).end();
        const printed = { where: CLAUDE, powershell: 'Valid', claude: args[0] === 'auth' ? JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max' }) : '2.1.353 (Claude Code)' }[name] || '';
        setImmediate(() => done(null, printed, ''));
    };

    const spawn = (file, args) => {
        const program = new ClaudeProgram(args);
        app.programs.push(program);
        return program;
    };

    return { electron, autoUpdater, io, execFile, spawn };
};

/* Lets time pass for the app, and lets what it asked meanwhile be answered. */
const later = async (ms = 0) => {
    await jest.advanceTimersByTimeAsync(ms);
    for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => { setImmediate(resolve); });
};

const folders = [];

/* `files` are put in the app's data folder first. `folder` is the one of an app that ran before. */
const startApp = async ({ settings = {}, signedIn = true, packaged = false, hub = createHub(), files = {}, folder = null, loginItem = { openAtLogin: true, executableWillLaunchAtLogin: true } } = {}) => {
    const app = {
        hub, folder: folder || fs.mkdtempSync(path.join(os.tmpdir(), 'alianhub-agents-main-')),
        handlers: new Map(), windows: [], sockets: [], programs: [], tools: [], opened: [], shown: [], loginWrites: [], installs: 0, quitAt: null,
    };
    const data = path.join(app.folder, 'AppData', packaged ? 'AlianHub Agents' : 'AlianHub Agents (development)');
    const kept = folder ? files : {
        'settings.json': JSON.stringify({ workspace: HUB, computerId: COMPUTER, installId: 'i'.repeat(32), setupDone: true, ...settings }),
        ...(signedIn ? { 'session.bin': JSON.stringify({ refreshToken: 'refresh-1', userId: PERSON }) } : {}),
        ...files,
    };
    fs.mkdirSync(data, { recursive: true });
    Object.entries(kept).forEach(([name, text]) => fs.writeFileSync(path.join(data, name), text));
    if (!folder) {
        folders.push(app.folder);
        jest.useFakeTimers({ now: START, doNotFake: REAL_TIMERS });
    }
    jest.spyOn(os, 'homedir').mockReturnValue(app.folder);
    jest.spyOn(global, 'fetch').mockImplementation(hub.fetch);
    const { electron, autoUpdater, io, execFile, spawn } = standInsFor(app, { packaged, loginItem });
    jest.resetModules();
    jest.doMock('electron', () => electron, { virtual: true });
    jest.doMock('electron-updater', () => ({ autoUpdater }), { virtual: true });
    jest.doMock('socket.io-client', () => ({ io }), { virtual: true });
    jest.doMock('child_process', () => ({ ...jest.requireActual('child_process'), execFile, spawn }));
    require('../../agents-app/main/background');

    app.call = (channel, ...args) => app.handlers.get(channel)({ sender: app.windows[0].webContents }, ...args);
    app.state = () => app.call('agents:state');
    app.note = (kind, payload = {}) => app.sockets[app.sockets.length - 1].emit(kind, payload);
    app.openLink = (link) => electron.app.emit('second-instance', {}, [link]);
    app.updateArrives = () => autoUpdater.emit('update-downloaded', { version: '0.2.0' });
    app.quit = () => electron.app.quit();
    app.crash = () => jest.clearAllTimers();
    app.running = () => app.programs.filter((program) => program.running);
    app.file = (name) => path.join(data, name);
    app.saved = (name) => (fs.existsSync(app.file(name)) ? JSON.parse(fs.readFileSync(app.file(name), 'utf8')) : null);
    await later();
    return app;
};

const closeApps = () => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    folders.splice(0).forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
};

module.exports = { HUB, COMPUTER, WRITER, CHECKER, JOB, TALK, START, ok, waitingJob, createHub, startApp, later, closeApps };
