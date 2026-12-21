const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, nativeTheme, net, powerMonitor, safeStorage, shell, systemPreferences } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../locales/en.json');
const deepLinks = require('./helpers/deepLink');
const updates = require('./helpers/updates');
const { createSignInStore } = require('./helpers/signInStore');
const { normaliseWorkspaceAddress } = require('./helpers/workspaceAddress');
const { runHandshake } = require('./helpers/handshake');
const { createSettings } = require('./helpers/settings');
const { createSecretStore } = require('./helpers/secretStore');
const { createHeartbeat } = require('./helpers/heartbeat');
const { createApi } = require('./helpers/api');
const { createLog } = require('./helpers/log');
const { createLiveNotes } = require('./helpers/liveNotes');
const { createClaude } = require('./claude');
const { startJob } = require('./claude/runner');
const { createJobStore } = require('./jobs/jobStore');
const { createJobLoop } = require('./jobs/jobLoop');
const { createCloseUp } = require('./jobs/closeUp');
const { createTalk } = require('./jobs/talk');
const { createFreeTalk } = require('./jobs/freeTalk');
const { createQuestions } = require('./jobs/questions');
const { clampAtOnce } = require('./claude/team');
const { startFpsProbe } = require('./jobs/fpsProbe');
const folders = require('./helpers/folder');
const copies = require('./helpers/copies');
const { createRecords } = require('./helpers/records');
const support = require('./helpers/support');

const PRODUCT_NAME = strings.app.name;
const HIDDEN_ARG = '--hidden';
const DAY_MS = 24 * 60 * 60 * 1000;
const AGENTS_DEBOUNCE_MS = 500;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const NEW_REF = /^new:[a-z0-9_-]{1,40}$/;
const FPS_PROBE = process.env.AH_FPS_PROBE === '1';
const PROBE_START_MS = 1500;
const KINDS = ['read', 'files', 'read_apps', 'comment', 'draft', 'tasks', 'send', 'delete'];
const CHOICES = ['self', 'ask', 'never'];

app.setName(PRODUCT_NAME);
// Windows reports a covered window as hidden and Chromium then holds back frames and timers;
// live steps must still paint behind other windows (step 1, test 1).
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
// The frame-rate probe never touches a real sign-in: it gets a throwaway data folder of its own.
app.setPath('userData', FPS_PROBE
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'alianhub-agents-fps-'))
  : path.join(app.getPath('appData'), app.isPackaged ? PRODUCT_NAME : `${PRODUCT_NAME} (development)`));

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

if (!FPS_PROBE && process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(deepLinks.SCHEME, process.execPath, [path.resolve(process.argv[1])]);
} else if (!FPS_PROBE) {
  app.setAsDefaultProtocolClient(deepLinks.SCHEME);
}

const log = createLog({ dir: path.join(app.getPath('userData'), 'logs') });
const settings = createSettings({ file: path.join(app.getPath('userData'), 'settings.json') });
const secrets = createSecretStore({ safeStorage, file: path.join(app.getPath('userData'), 'session.bin') });
const signIns = createSignInStore();
const api = createApi({ secrets, workspace: () => settings.get('workspace') });
const heartbeat = createHeartbeat({ beat: () => sendAlive() });
const jobStore = createJobStore({ file: path.join(app.getPath('userData'), 'job.json') });
const defaultFolder = () => path.join(app.getPath('documents'), PRODUCT_NAME);
const agentsFolder = () => settings.get('folder') || defaultFolder();
const records = createRecords({ logsDir: path.dirname(log.file), jobsDir: path.join(app.getPath('userData'), 'jobs') });

let mainWindow = null;
let tray = null;
let quitting = false;
let jobBusy = false;
let installGate = null;
let agentsTimer = null;
let supportText = null;
let state = {
  phase: 'signedOut',
  workspace: null,
  error: null,
  notice: null,
  computerName: os.hostname(),
  startWithWindows: true,
  startWithWindowsApplies: app.isPackaged,
  signing: app.isPackaged ? 'checking' : 'development',
  version: app.getVersion(),
  claude: { phase: 'checking', version: null, method: null, installFailed: false },
  jobs: { phase: 'off', restingUntil: null, restReason: null, paused: false, runId: null, agentName: null, lastStop: null, team: null, waiting: [], trouble: null, wokeAt: null, lastEnd: null },
  folder: { path: null, short: '', isDefault: true, ok: false, reason: null, cloud: null },
  agents: { phase: 'idle', list: [] },
  teams: { phase: 'idle', list: [] },
  questions: { phase: 'idle', list: [], count: 0 },
  helpersAtOnce: 3,
  motion: true,
  probe: FPS_PROBE,
  setupDone: false,
  renameError: null,
};

/* A step goes to the window on its own channel, at once, without the whole state or the tray menu. */
const sendToWindow = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

const setState = (patch) => {
  state = { ...state, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('agents:state', state);
  if (tray) tray.setContextMenu(trayMenu());
};

const showWindow = () => {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};

const applyStartWithWindows = (enabled) => {
  settings.set({ startWithWindows: Boolean(enabled) });
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: Boolean(enabled), args: [HIDDEN_ARG] });
  setState({ startWithWindows: Boolean(enabled) });
};

const trayMenu = () => Menu.buildFromTemplate([
  { label: PRODUCT_NAME, enabled: false },
  { type: 'separator' },
  { label: strings.tray.show, click: showWindow },
  state.jobs.paused
    ? { label: strings.tray.carryOn, click: () => carryOn() }
    : { label: strings.tray.pauseEveryone, enabled: state.phase === 'connected', click: () => pauseEveryone() },
  { label: strings.tray.startWithWindows, type: 'checkbox', checked: state.startWithWindows, click: (item) => applyStartWithWindows(item.checked) },
  { type: 'separator' },
  { label: strings.tray.quit, click: () => { quitting = true; app.quit(); } },
]);

const claude = createClaude({
  onChange: (next) => setState({ claude: next }),
  log: (message) => log.info(message),
});

const jobLoop = createJobLoop({
  api,
  computerId: () => settings.get('computerId'),
  ready: () => claude.ready(),
  rootFolder: agentsFolder,
  checkFolder: (folder) => folders.checkFolder(folder),
  records,
  paused: settings.get('paused') === true,
  onPaused: (paused) => settings.set({ paused }),
  store: jobStore,
  startJob: (options) => startJob({ ...options, log: (message) => log.info(`job: ${message}`) }),
  helpersAtOnce: () => clampAtOnce(settings.get('helpersAtOnce')),
  isOnline: async () => net.isOnline(),
  onStep: (step, runId) => {
    closeUp.step(step, runId);
    sendToWindow('agents:step', { runId, step });
    talk.step(step, runId);
  },
  onLine: (line, runId) => closeUp.line(line, runId),
  mcpUrlFallback: () => {
    const { companyId } = api.identity();
    return companyId ? `${settings.get('workspace')}/mcp?companyId=${companyId}` : null;
  },
  log: (message) => log.info(message),
  onBusy: (busy) => {
    jobBusy = busy;
    if (installGate) installGate.setJobBusy(busy);
  },
  onChange: (next) => {
    const before = state.jobs;
    setState({
      jobs: {
        phase: next.phase, restingUntil: next.restingUntil, restReason: next.restReason, paused: next.paused, runId: next.runId, agentName: next.agentName,
        lastStop: next.lastStop, team: next.team, waiting: next.waiting, trouble: next.trouble, wokeAt: next.wokeAt, lastEnd: next.lastEnd,
      },
    });
    if (next.restReason === 'folder_missing') refreshFolder();
    if (before.phase !== next.phase || before.runId !== next.runId || before.waiting.length !== next.waiting.length) teamsSoon();
  },
});

const rosterName = (key) => {
  const team = jobLoop.status().team;
  const member = team && Array.isArray(team.roster) ? team.roster.find((m) => m.key === key) : null;
  return (member && member.name) || key;
};

const closeUp = createCloseUp({ nameOf: rosterName });

const freeTalk = createFreeTalk({
  api,
  computerId: () => settings.get('computerId'),
  ready: () => claude.ready(),
  rootFolder: agentsFolder,
  startJob: (options) => startJob({ ...options, log: (message) => log.info(`talk: ${message}`) }),
  model: () => jobLoop.model(),
  mcpUrlFallback: () => {
    const { companyId } = api.identity();
    return companyId ? `${settings.get('workspace')}/mcp?companyId=${companyId}` : null;
  },
  log: (message) => log.info(message),
});

const talk = createTalk({
  jobs: jobLoop,
  api,
  computerId: () => settings.get('computerId'),
  closeUp,
  freeTalk,
  giveTeamJob: async (teamId, text) => {
    const given = await api.giveTeamJob(teamId, text);
    if (given.outcome === 'ok') {
      teamsSoon();
      jobLoop.check().catch(() => null);
    }
    return given;
  },
  onChange: (snapshot) => sendToWindow('agents:talk', snapshot),
  log: (message) => log.info(message),
});

const questions = createQuestions({
  api,
  computerId: () => settings.get('computerId'),
  relay: (ask) => talk.relay(ask),
  onChange: (snapshot) => setState({ questions: snapshot }),
  log: (message) => log.info(message),
});

const refreshQuestions = () => questions.refresh().catch((error) => log.warn(`listing questions failed: ${error.message}`));

const refreshFolder = () => {
  const chosen = agentsFolder();
  const isDefault = !settings.get('folder');
  if (isDefault) folders.ensureDefault(chosen);
  const check = folders.checkFolder(chosen);
  setState({ folder: { path: chosen, short: folders.shortName(chosen), isDefault, ok: check.ok, reason: check.reason, cloud: check.cloud } });
  return check;
};

const housekeeping = () => {
  const removed = records.prune();
  const removedDays = copies.pruneCopies(agentsFolder());
  if (removed || removedDays) log.info(`old records removed: ${removed} files, ${removedDays} days of copies`);
};

const loadAgents = async () => {
  const computerId = settings.get('computerId');
  if (!computerId || state.phase !== 'connected') return;
  if (!state.agents.list.length) setState({ agents: { ...state.agents, phase: 'loading' } });
  const listed = await api.agentsOnComputer(computerId);
  if (listed.outcome === 'ok') setState({ agents: { phase: 'ok', list: listed.agents } });
  else {
    log.warn(`listing agents failed (${listed.outcome})`);
    setState({ agents: { ...state.agents, phase: 'failed' } });
  }
};

let teamsTimer = null;

const loadTeams = async () => {
  if (state.phase !== 'connected') return;
  if (!state.teams.list.length) setState({ teams: { ...state.teams, phase: 'loading' } });
  const listed = await api.listTeams();
  if (listed.outcome === 'ok') setState({ teams: { phase: 'ok', list: listed.teams } });
  else {
    log.warn(`listing teams failed (${listed.outcome})`);
    setState({ teams: { ...state.teams, phase: 'failed' } });
  }
};

const teamsSoon = () => {
  if (teamsTimer) clearTimeout(teamsTimer);
  teamsTimer = setTimeout(() => {
    teamsTimer = null;
    loadTeams().catch((error) => log.warn(`listing teams failed: ${error.message}`));
  }, AGENTS_DEBOUNCE_MS);
};

/* Windows' "Animation effects" switch and the reduced-motion wish both mean: nothing moves. */
const motionAllowed = () => {
  try {
    const settingsNow = systemPreferences.getAnimationSettings();
    return settingsNow.shouldRenderRichAnimations !== false && settingsNow.prefersReducedMotion !== true;
  } catch {
    return true;
  }
};

const refreshMotion = () => {
  const motion = motionAllowed();
  if (motion !== state.motion) setState({ motion });
};

const agentsSoon = () => {
  if (agentsTimer) clearTimeout(agentsTimer);
  agentsTimer = setTimeout(() => {
    agentsTimer = null;
    loadAgents().catch((error) => log.warn(`listing agents failed: ${error.message}`));
  }, AGENTS_DEBOUNCE_MS);
};

const pauseEveryone = () => {
  freeTalk.stop().catch((error) => log.warn(`ending a talk failed: ${error.message}`));
  return jobLoop.pause().catch((error) => log.error(`pausing failed: ${error.message}`));
};
const carryOn = () => jobLoop.carryOn().catch((error) => log.error(`carrying on failed: ${error.message}`));

const liveNotes = createLiveNotes({
  io: (...args) => require('socket.io-client').io(...args),
  workspace: () => settings.get('workspace'),
  identity: () => api.identity(),
  token: () => secrets.accessToken(),
  refresh: () => api.refresh(),
  log: (message) => log.info(message),
  onNote: (kind, payload) => handleNote(kind, payload),
});

const startWork = () => {
  liveNotes.connect();
  jobLoop.start();
};

const stopWork = async () => {
  liveNotes.disconnect();
  await freeTalk.stop().catch(() => null);
  freeTalk.forget();
  await jobLoop.halt();
};

const signOut = async ({ reason = null, callServer = true, deleteRecords = false } = {}) => {
  heartbeat.stop();
  await stopWork().catch((error) => log.warn(`stopping the job failed: ${error.message}`));
  signIns.cancel();
  if (callServer && secrets.refreshToken()) await api.logout();
  secrets.clear();
  settings.set({ computerId: null });
  questions.clear();
  talk.clear();
  setState({ phase: 'signedOut', error: reason ? { key: `errors.${reason}` } : null, notice: null, agents: { phase: 'idle', list: [] }, teams: { phase: 'idle', list: [] } });
  if (deleteRecords) records.deleteAll();
  else log.info(`signed out${reason ? ` (${reason})` : ''}`);
};

const handleRemoved = async () => {
  settings.resetInstallId();
  await signOut({ reason: 'removed', callServer: false });
};

const handleNote = (kind, payload) => {
  const ours = settings.get('computerId');
  const aboutThisPc = !payload.computerId || String(payload.computerId) === ours;
  if (kind === 'computer.removed' && aboutThisPc && ours) {
    handleRemoved().catch((error) => log.error(`signing out after removal failed: ${error.message}`));
  } else if (kind === 'computer' && aboutThisPc && ours) {
    sendAlive().catch(() => null);
  } else if (kind === 'connected') {
    jobLoop.check().catch((error) => log.warn(`job check failed: ${error.message}`));
    agentsSoon();
    teamsSoon();
    refreshQuestions();
  } else if (kind === 'proposal.changed' || kind === 'proposal.change') {
    Promise.resolve(questions.note(kind, payload)).catch((error) => log.warn(`question note failed: ${error.message}`));
  } else if (kind === 'agents.changed') {
    agentsSoon();
    teamsSoon();
  } else if (kind === 'teams.changed') {
    teamsSoon();
  } else if (kind === 'run.waiting' || kind === 'run.stop') {
    jobLoop.notice(kind, payload).catch((error) => log.warn(`job note failed: ${error.message}`));
    teamsSoon();
  }
};

const sendAlive = async () => {
  const computerId = settings.get('computerId');
  if (!computerId) return;
  const { outcome } = await api.sendAlive(computerId, app.getVersion());
  if (outcome === 'removed') await handleRemoved();
  else if (outcome === 'signedOut') await signOut({ reason: 'signedOut', callServer: false });
  else if (outcome === 'unknown') await registerComputer();
  else if (outcome !== 'ok') log.warn('sign of life not delivered');
};

const registerComputer = async () => {
  heartbeat.stop();
  setState({ phase: 'registering', error: null });
  const register = () => api.registerComputer({ installId: settings.ensureInstallId(), name: os.hostname(), appVersion: app.getVersion() });
  let { outcome, computer } = await register();
  // Removing a PC also ends its sign-in, so the app learns of it as a sign-out and keeps the old install id.
  // After the person signs in again, that id is refused once; this PC then joins as a new one.
  if (outcome === 'removed') {
    settings.resetInstallId();
    ({ outcome, computer } = await register());
  }
  if (outcome === 'ok') {
    settings.set({ computerId: String(computer._id) });
    setState({ phase: 'connected', computerName: computer.name || os.hostname() });
    log.info('this computer is registered');
    heartbeat.start();
    startWork();
    agentsSoon();
    teamsSoon();
    refreshQuestions();
    return;
  }
  if (outcome === 'removed') return handleRemoved();
  if (outcome === 'signedOut') return signOut({ reason: 'signedOut', callServer: false });
  log.warn(`registering this computer failed (${outcome})`);
  setState({ phase: 'connected', error: { key: 'errors.registerFailed' } });
  heartbeat.start();
};

const connect = async (address) => {
  const normalised = normaliseWorkspaceAddress(address);
  if (!normalised.ok) return setState({ error: { key: `errors.${normalised.reason}` } });
  setState({ phase: 'checking', error: null, notice: null });
  const result = await runHandshake(normalised.url, app.getVersion());
  log.info(`handshake ${normalised.url}: ${result.outcome}`);
  if (result.outcome !== 'ok') {
    const params = { version: result.needsServer || result.minAppVersion || '' };
    return setState({ phase: 'signedOut', error: { key: `errors.${result.outcome}`, params } });
  }
  settings.set({ workspace: normalised.url, computerId: null });
  const { url } = signIns.begin(normalised.url);
  setState({ phase: 'waiting', workspace: normalised.url, workspaceName: result.workspace.name });
  await shell.openExternal(url);
};

const finishSignIn = async () => {
  const arrived = signIns.take();
  if (!arrived) return;
  setState({ phase: 'registering', error: null });
  const exchanged = await api.exchangeCode(arrived);
  if (!exchanged.ok) {
    log.warn('sign-in code was refused');
    return setState({ phase: 'signedOut', error: { key: 'errors.signInFailed' } });
  }
  log.info(`signed in${exchanged.persisted ? '' : ' (sign-in not kept: encryption unavailable)'}`);
  setState({ notice: exchanged.persisted ? null : { key: 'errors.notSaved' } });
  await registerComputer();
};

const handleDeepLink = (link) => {
  if (deepLinks.deepLinkKind(link) !== 'authorize') return;
  if (signIns.receive(deepLinks.authorizeParams(link))) {
    showWindow();
    finishSignIn().catch((error) => log.error(`sign-in failed: ${error.message}`));
  }
};

const resumeSession = async () => {
  const workspace = settings.get('workspace');
  if (!workspace || !secrets.restore()) return;
  setState({ workspace, phase: 'registering' });
  const refreshed = await api.refresh();
  if (!refreshed.ok) {
    if (refreshed.signOut) return signOut({ reason: 'signedOut', callServer: false });
    log.warn('could not reach AlianHub at start; will retry with the next sign of life');
    setState({ phase: 'connected' });
    if (settings.get('computerId')) {
      heartbeat.start();
      startWork();
    }
    return;
  }
  await registerComputer();
};

const checkSigning = () => {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const script = `(Get-AuthenticodeSignature -LiteralPath '${process.execPath.replace(/'/g, "''")}').Status`;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 20000 }, (error, stdout) => {
    const signing = updates.signingFromStatus(error ? '' : stdout);
    if (signing === 'unsigned') log.warn('this build is not code-signed');
    setState({ signing });
  });
};

const startUpdates = () => {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.setFeedURL({ provider: 'generic', url: updates.feedUrlFor(app.getVersion()) });
  const gate = updates.createInstallGate({
    install: () => {
      quitting = true;
      autoUpdater.quitAndInstall(true, true);
    },
  });
  installGate = gate;
  gate.setJobBusy(jobBusy);
  autoUpdater.on('update-downloaded', (info) => {
    log.info(`update ${info && info.version} downloaded`);
    gate.updateReady();
  });
  autoUpdater.on('error', (error) => log.warn(`update check failed: ${error && error.message}`));
  const check = () => autoUpdater.checkForUpdates().catch((error) => log.warn(`update check failed: ${error.message}`));
  check();
  setInterval(check, updates.UPDATE_CHECK_INTERVAL_MS);
};

const createWindow = () => {
  mainWindow = new BrowserWindow({
    title: PRODUCT_NAME,
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#F7F6F3',
    icon: path.join(__dirname, '..', 'resources', 'logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.once('ready-to-show', () => {
    if (!process.argv.includes(HIDDEN_ARG)) mainWindow.show();
  });
  mainWindow.on('focus', refreshMotion);
  if (FPS_PROBE) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => startFpsProbe({ send: sendToWindow, log: (message) => log.info(message) }), PROBE_START_MS);
    });
  }
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
};

const fromOwnWindow = (event) => mainWindow && event.sender === mainWindow.webContents;

ipcMain.handle('agents:strings', () => strings);
ipcMain.handle('agents:state', () => state);
ipcMain.handle('agents:connect', (event, address) => {
  if (!fromOwnWindow(event) || typeof address !== 'string' || address.length > 2048) return null;
  return connect(address).catch((error) => {
    log.error(`connect failed: ${error.message}`);
    setState({ phase: 'signedOut', error: { key: 'errors.unreachable' } });
  });
});
ipcMain.handle('agents:reopen-sign-in', (event) => {
  if (!fromOwnWindow(event) || state.phase !== 'waiting' || !state.workspace) return null;
  const { url } = signIns.begin(state.workspace);
  return shell.openExternal(url);
});
ipcMain.handle('agents:cancel-sign-in', (event) => {
  if (!fromOwnWindow(event)) return null;
  signIns.cancel();
  return setState({ phase: 'signedOut', error: null });
});
ipcMain.handle('agents:sign-out', (event, deleteRecords) => (fromOwnWindow(event) ? signOut({ deleteRecords: deleteRecords === true }) : null));
ipcMain.handle('agents:finish-setup', (event) => {
  if (!fromOwnWindow(event)) return null;
  settings.set({ setupDone: true });
  return setState({ setupDone: true });
});
ipcMain.handle('agents:choose-folder', async (event) => {
  if (!fromOwnWindow(event)) return null;
  const picked = await dialog.showOpenDialog(mainWindow, { title: strings.folder.pickTitle, defaultPath: agentsFolder(), properties: ['openDirectory', 'createDirectory'] });
  if (picked.canceled || !picked.filePaths[0]) return { ok: true, canceled: true };
  const chosen = picked.filePaths[0];
  const check = folders.checkFolder(chosen);
  if (!check.ok) return { ok: false, reason: check.reason };
  settings.set({ folder: chosen });
  refreshFolder();
  log.info(`a folder was chosen${check.cloud ? ` (in ${check.cloud})` : ''}`);
  jobLoop.check().catch(() => null);
  return { ok: true, cloud: check.cloud };
});
ipcMain.handle('agents:agents-refresh', (event) => (fromOwnWindow(event) ? loadAgents().catch(() => null) : null));
ipcMain.handle('agents:switch-agent', async (event, agentId, on) => {
  const computerId = settings.get('computerId');
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(agentId)) || typeof on !== 'boolean' || !computerId) return { ok: false };
  const switched = await api.switchAgent(computerId, agentId, on);
  if (switched.outcome !== 'ok' || !switched.agent) return { ok: false };
  setState({ agents: { ...state.agents, list: state.agents.list.map((agent) => (String(agent._id) === String(agentId) ? switched.agent : agent)) } });
  if (on) jobLoop.check().catch(() => null);
  return { ok: true };
});
ipcMain.handle('agents:choices', async (event, agentId) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(agentId))) return { outcome: 'refused' };
  return api.getChoices(agentId);
});
ipcMain.handle('agents:save-choices', async (event, agentId, body) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(agentId)) || !body || typeof body !== 'object') return { outcome: 'refused' };
  if (body.askAll === true) return api.saveChoices(agentId, { askAll: true });
  const choices = body.choices && typeof body.choices === 'object' ? body.choices : {};
  const clean = Object.fromEntries(Object.entries(choices).filter(([kind, choice]) => KINDS.includes(kind) && CHOICES.includes(choice)));
  if (!Object.keys(clean).length) return { outcome: 'refused' };
  return api.saveChoices(agentId, { choices: clean });
});
ipcMain.handle('agents:teams-refresh', (event) => (fromOwnWindow(event) ? loadTeams().catch(() => null) : null));
ipcMain.handle('agents:team-draft', async (event, words) => {
  if (!fromOwnWindow(event) || typeof words !== 'string' || words.length > 4000) return { outcome: 'refused', code: 'words' };
  return api.draftTeam(words);
});
ipcMain.handle('agents:team-save', async (event, body) => {
  if (!fromOwnWindow(event) || !body || typeof body !== 'object') return { outcome: 'refused' };
  const ref = (value) => typeof value === 'string' && (OBJECT_ID.test(value) || NEW_REF.test(value));
  const helperIds = Array.isArray(body.helperIds) ? body.helperIds.filter(ref).slice(0, 5) : [];
  const newAgents = (Array.isArray(body.newAgents) ? body.newAgents : []).slice(0, 6)
    .filter((a) => a && typeof a.key === 'string' && typeof a.name === 'string')
    .map((a) => ({ key: a.key.slice(0, 40), name: a.name.slice(0, 60), ...(typeof a.description === 'string' ? { description: a.description.slice(0, 500) } : {}) }));
  const clean = {
    name: String(body.name || '').slice(0, 60),
    leadId: ref(body.leadId) ? body.leadId : '',
    helperIds,
    ...(typeof body.folderName === 'string' ? { folderName: body.folderName.slice(0, 80) } : {}),
    ...(newAgents.length ? { newAgents } : {}),
  };
  const saved = await api.saveTeam(clean);
  if (saved.outcome === 'ok') {
    teamsSoon();
    agentsSoon();
  }
  return saved;
});
ipcMain.handle('agents:team-give-job', async (event, teamId, text) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(teamId)) || typeof text !== 'string' || text.length > 4000) return { outcome: 'refused' };
  const given = await api.giveTeamJob(teamId, text);
  if (given.outcome === 'ok') {
    teamsSoon();
    jobLoop.check().catch(() => null);
  }
  return given;
});
ipcMain.handle('agents:job-steps', (event) => (fromOwnWindow(event) ? jobLoop.steps() : null));
ipcMain.handle('agents:forget-wake', (event) => (fromOwnWindow(event) ? jobLoop.forgetWake() : null));
ipcMain.handle('agents:forget-end', (event) => (fromOwnWindow(event) ? jobLoop.forgetEnd() : null));
ipcMain.handle('agents:check-now', (event) => (fromOwnWindow(event) ? jobLoop.check().catch(() => null) : null));
ipcMain.handle('agents:set-helpers-at-once', (event, count) => {
  if (!fromOwnWindow(event)) return null;
  const helpersAtOnce = clampAtOnce(count);
  settings.set({ helpersAtOnce });
  return setState({ helpersAtOnce });
});
ipcMain.handle('agents:probe-result', (event, result) => {
  if (!fromOwnWindow(event) || !FPS_PROBE || !result || typeof result !== 'object') return null;
  const line = `fps probe: ${Number(result.fps).toFixed(1)} frames a second over ${Number(result.seconds).toFixed(1)} s, ${result.frames} frames, ${result.steps} steps, slowest frame ${Number(result.worstMs).toFixed(1)} ms, ${result.agents} agents`;
  log.info(line);
  process.stdout.write(`${line}\n`);
  const shot = process.env.AH_FPS_PROBE_SHOT;
  const picture = shot ? mainWindow.webContents.capturePage().then((image) => fs.writeFileSync(shot, image.toPNG())).catch(() => null) : Promise.resolve();
  if (process.env.AH_FPS_PROBE_QUIT === '1') {
    picture.finally(() => {
      quitting = true;
      app.quit();
    });
  }
  return null;
});
ipcMain.handle('agents:talk-state', (event) => (fromOwnWindow(event) ? talk.snapshot() : null));
ipcMain.handle('agents:talk-send', (event, message) => {
  if (!fromOwnWindow(event) || !message || typeof message !== 'object' || typeof message.text !== 'string' || message.text.length > 4000) return { outcome: 'refused' };
  const to = message.to === 'lead' || OBJECT_ID.test(String(message.to)) ? message.to : 'lead';
  const teamId = OBJECT_ID.test(String(message.teamId)) ? message.teamId : null;
  return talk.send({ to, teamId, text: message.text, name: typeof message.name === 'string' ? message.name.slice(0, 60) : '' });
});
ipcMain.handle('agents:talk-quick', (event, kind, message) => {
  if (!fromOwnWindow(event) || !['everyone', 'pause', 'shorter'].includes(kind)) return { outcome: 'refused' };
  const options = message && typeof message === 'object' ? message : {};
  const to = options.to === 'lead' || OBJECT_ID.test(String(options.to)) ? options.to : 'lead';
  const teamId = OBJECT_ID.test(String(options.teamId)) ? options.teamId : null;
  return talk.quick(kind, { to, teamId, name: typeof options.name === 'string' ? options.name.slice(0, 60) : '' });
});
ipcMain.handle('agents:close-up', (event, key) => (fromOwnWindow(event) && typeof key === 'string' && key.length <= 60 ? closeUp.view(key) : null));
ipcMain.handle('agents:stop-agent', (event, key) => (fromOwnWindow(event) && typeof key === 'string' && key.length <= 60 ? talk.stopAgent(key) : { outcome: 'refused' }));
ipcMain.handle('agents:questions-refresh', (event) => (fromOwnWindow(event) ? refreshQuestions() : null));
ipcMain.handle('agents:question-answer', (event, proposalId, yes) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(proposalId)) || typeof yes !== 'boolean') return { outcome: 'refused' };
  return questions.answer(proposalId, yes);
});
ipcMain.handle('agents:question-change', (event, proposalId, words) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(proposalId)) || typeof words !== 'string' || words.length > 2000) return { outcome: 'refused' };
  return questions.change(proposalId, words);
});
ipcMain.handle('agents:apps', async (event) => (fromOwnWindow(event) ? api.listApps() : { outcome: 'refused', agents: [], apps: [] }));
ipcMain.handle('agents:app-switch', async (event, agentId, appKey, on) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(agentId)) || !/^[\w.-]{1,80}$/.test(String(appKey)) || typeof on !== 'boolean') return { outcome: 'refused' };
  return api.switchApp(agentId, appKey, on);
});
ipcMain.handle('agents:pause', (event) => (fromOwnWindow(event) ? pauseEveryone() : null));
ipcMain.handle('agents:carry-on', (event) => (fromOwnWindow(event) ? carryOn() : null));
ipcMain.handle('agents:stop-job', (event) => (fromOwnWindow(event) ? jobLoop.stop().catch((error) => log.error(`stopping the job failed: ${error.message}`)) : null));
ipcMain.handle('agents:forget-stop', (event) => (fromOwnWindow(event) ? jobLoop.forgetStop() : null));
ipcMain.handle('agents:copies', (event) => (fromOwnWindow(event) ? copies.listCopies(agentsFolder()) : []));
ipcMain.handle('agents:restore-copy', (event, id) => {
  if (!fromOwnWindow(event) || typeof id !== 'string' || id.length > 2048) return { ok: false };
  const restored = copies.restoreCopy(agentsFolder(), id);
  log.info(restored.ok ? 'an earlier version was put back' : `putting back an earlier version failed (${restored.reason})`);
  return { ok: restored.ok };
});
ipcMain.handle('agents:support-build', (event) => {
  if (!fromOwnWindow(event)) return null;
  supportText = support.buildSupportFile({
    appVersion: app.getVersion(), state, settings: settings.all(), folderCheck: folders.checkFolder(agentsFolder()), jobs: records.list(), logFile: log.file,
  });
  return supportText;
});
ipcMain.handle('agents:support-save', async (event) => {
  if (!fromOwnWindow(event) || !supportText) return { ok: false };
  const target = await dialog.showSaveDialog(mainWindow, { title: strings.support.saveTitle, defaultPath: support.supportPath(app.getPath('documents')), filters: [{ name: strings.support.fileKind, extensions: ['txt'] }] });
  if (target.canceled || !target.filePath) return { ok: true, canceled: true };
  try {
    fs.writeFileSync(target.filePath, supportText, 'utf8');
    return { ok: true };
  } catch (error) {
    log.warn(`saving the support file failed: ${error.message}`);
    return { ok: false };
  }
});
ipcMain.handle('agents:set-start-with-windows', (event, enabled) => {
  if (!fromOwnWindow(event)) return null;
  return applyStartWithWindows(enabled === true);
});
ipcMain.handle('agents:claude-check', (event) => (fromOwnWindow(event) ? claude.refresh().catch(() => null) : null));
ipcMain.handle('agents:claude-install', (event, agreed) => {
  if (!fromOwnWindow(event) || agreed !== true) return null;
  return claude.install({ agreed: true }).then(() => jobLoop.check()).catch((error) => log.error(`installing Claude failed: ${error.message}`));
});
ipcMain.handle('agents:claude-sign-in', (event, way) => {
  if (!fromOwnWindow(event) || !['claude', 'console', 'sso'].includes(way)) return null;
  return claude.openSignIn(way).then(() => jobLoop.check()).catch((error) => log.error(`Claude sign-in failed: ${error.message}`));
});
ipcMain.handle('agents:rename-computer', async (event, name) => {
  if (!fromOwnWindow(event) || typeof name !== 'string') return null;
  const trimmed = name.trim();
  const computerId = settings.get('computerId');
  if (!trimmed || trimmed.length > 60) return setState({ renameError: { key: 'computer.renameEmpty' } });
  if (!computerId || state.phase !== 'connected') return setState({ renameError: { key: 'computer.renameFailed' } });
  const renamed = await api.renameComputer(computerId, trimmed);
  if (renamed.outcome !== 'ok') {
    log.warn(`renaming this computer failed (${renamed.outcome})`);
    return setState({ renameError: { key: 'computer.renameFailed' } });
  }
  return setState({ computerName: renamed.name, renameError: null });
});

app.on('second-instance', (event, argv) => {
  showWindow();
  const link = deepLinks.findAgentsLink(argv);
  if (link) handleDeepLink(link);
});

let haltedForQuit = false;

/* Quitting waits until every Claude program of the job has ended, so none is left behind. */
app.on('before-quit', (event) => {
  quitting = true;
  heartbeat.stop();
  liveNotes.disconnect();
  if (haltedForQuit) return;
  event.preventDefault();
  haltedForQuit = true;
  Promise.all([freeTalk.stop().catch(() => null), jobLoop.halt().catch(() => null)]).finally(() => app.quit());
});

app.on('window-all-closed', () => {});

app.on('will-quit', () => {
  if (FPS_PROBE) {
    try { fs.rmSync(app.getPath('userData'), { recursive: true, force: true }); } catch {}
  }
});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.alianhub.agents');
  Menu.setApplicationMenu(null);
  settings.load();
  settings.ensureInstallId();
  const startWithWindows = settings.get('startWithWindows') !== false;
  applyStartWithWindows(startWithWindows);
  setState({
    workspace: settings.get('workspace'), setupDone: settings.get('setupDone') === true, jobs: { ...state.jobs, paused: settings.get('paused') === true },
    helpersAtOnce: clampAtOnce(settings.get('helpersAtOnce')), motion: motionAllowed(),
  });
  nativeTheme.on('updated', refreshMotion);
  powerMonitor.on('suspend', () => {
    log.info('this computer goes to sleep');
    jobLoop.suspend().catch((error) => log.warn(`resting for sleep failed: ${error.message}`));
  });
  powerMonitor.on('resume', () => {
    log.info('this computer woke up');
    jobLoop.resumed();
  });
  refreshFolder();
  housekeeping();
  setInterval(housekeeping, DAY_MS);

  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'resources', 'traylogo.png')));
  tray.setToolTip(PRODUCT_NAME);
  tray.setContextMenu(trayMenu());
  tray.on('click', showWindow);

  createWindow();
  log.info(`started ${app.getVersion()}`);
  checkSigning();
  startUpdates();
  if (FPS_PROBE) return;
  claude.refresh().catch((error) => log.warn(`checking Claude failed: ${error.message}`));
  resumeSession().catch((error) => log.error(`resuming the session failed: ${error.message}`));

  const launchLink = deepLinks.findAgentsLink(process.argv);
  if (launchLink) handleDeepLink(launchLink);
});
