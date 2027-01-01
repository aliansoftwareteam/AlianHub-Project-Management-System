const { app, BrowserWindow, Menu, Notification, Tray, dialog, globalShortcut, ipcMain, nativeImage, nativeTheme, net, powerMonitor, powerSaveBlocker, safeStorage, screen, session, shell, systemPreferences } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../locales/en.json');
const deepLinks = require('./helpers/deepLink');
const updates = require('./helpers/updates');
const { createSignInStore } = require('./helpers/signInStore');
const { normaliseWorkspaceAddress } = require('./helpers/workspaceAddress');
const { refusalOf, runHandshake } = require('./helpers/handshake');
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
const { createTalk, askTeamId } = require('./jobs/talk');
const { createConversations } = require('./jobs/conversations');
const { createFreeTalk } = require('./jobs/freeTalk');
const { createTalkEnds } = require('./jobs/talkEnds');
const { createQuestions } = require('./jobs/questions');
const { clampAtOnce } = require('./claude/team');
const folders = require('./helpers/folder');
const copies = require('./helpers/copies');
const { createRecords } = require('./helpers/records');
const support = require('./helpers/support');
const { createRecordings, summaryOf: localSummary } = require('./helpers/recordings');
const { createAlerts } = require('./helpers/alerts');
const preferences = require('./helpers/preferences');
const { createTryOut } = require('./jobs/tryOut');
const { createSmallWindows } = require('./smallWindows');
const TeamView = require('../renderer/teamView');
const ChatText = require('../renderer/chatText');
const { alianhubLink } = require('./helpers/alianhubLinks');
const claudeSkills = require('./helpers/claudeSkills');
const { systemTool } = require('./helpers/systemTool');
const { LIMIT_KINDS, LIMIT_CHOICES, agentPatchOf, teamPatchOf, teamSaveOf, masterRulesOf, isSkillKey, wordsSkillOf } = require('./helpers/agentEdits');

const PRODUCT_NAME = strings.app.name;
const HIDDEN_ARG = '--hidden';
const DAY_MS = 24 * 60 * 60 * 1000;
const AGENTS_DEBOUNCE_MS = 500;
const REGISTER_RETRY_MS = [5000, 15000, 30000, 60000];
const END_WAIT_MS = 3000;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const LESSON_ID = /^[a-f0-9]{24}\.[\w-]{1,200}$/i;
const SMALL_PAGES = ['agents', 'needs', 'team', 'today'];
const SMALL_SOON_MS = 300;
/* Any other type could be a program, so its folder is shown with the file picked instead. */
const SAFE_TO_OPEN = /\.(pdf|docx?|odt|rtf|pptx?|odp|txt|md|log|csv|tsv|xlsx?|ods|png|jpe?g|gif|webp|bmp|tiff?|heic)$/i;

app.setName(PRODUCT_NAME);
// Windows reports a covered window as hidden and Chromium then holds back frames and timers;
// live steps must still paint behind other windows.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? PRODUCT_NAME : `${PRODUCT_NAME} (development)`));

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(deepLinks.SCHEME, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(deepLinks.SCHEME);
}

const log = createLog({ dir: path.join(app.getPath('userData'), 'logs') });
const settings = createSettings({ file: path.join(app.getPath('userData'), 'settings.json') });
settings.load();
const secrets = createSecretStore({ safeStorage, file: path.join(app.getPath('userData'), 'session.bin') });
const signIns = createSignInStore();
const api = createApi({ secrets, workspace: () => settings.get('workspace') });
const heartbeat = createHeartbeat({ beat: () => sendAlive() });
const jobStore = createJobStore({ file: path.join(app.getPath('userData'), 'job.json') });
const talkEnds = createTalkEnds({ file: path.join(app.getPath('userData'), 'talk-ends.json'), log: (message) => log.warn(message) });
const defaultFolder = () => path.join(app.getPath('documents'), PRODUCT_NAME);
const agentsFolder = () => settings.get('folder') || defaultFolder();
const records = createRecords({ logsDir: path.dirname(log.file), jobsDir: path.join(app.getPath('userData'), 'jobs') });
const recordings = createRecordings({ dir: path.join(app.getPath('userData'), 'recordings') });
const conversations = createConversations({ file: path.join(app.getPath('userData'), 'talk.json'), log: (message) => log.warn(message) });
const tryOutFolder = path.join(app.getPath('userData'), 'try-out');
const prefs = () => preferences.prefsOf(settings.all());
const fill = (text, params = {}) => String(text || '').replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])));
const words = (key, params) => fill(String(key).split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings), params);

let mainWindow = null;
let tray = null;
let quitting = false;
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
  claude: { phase: 'checking', version: null, method: null, plan: null, paidBy: null, installFailed: false, signOutFailed: false },
  jobs: { phase: 'off', restingUntil: null, restReason: null, paused: false, runId: null, agentName: null, lastStop: null, team: null, waiting: [], trouble: null, wokeAt: null, lastEnd: null },
  folder: { path: null, short: '', isDefault: true, ok: false, reason: null, cloud: null },
  agents: { phase: 'idle', list: [] },
  teams: { phase: 'idle', list: [] },
  questions: { phase: 'idle', list: [], count: 0 },
  helpersAtOnce: 3,
  motion: true,
  setupDone: false,
  setupStep: 'asleep',
  folderChosen: false,
  prefs: preferences.prefsOf({}),
  shortcut: { accelerator: preferences.PREFS.shortcut, ok: true },
  tryOut: { phase: 'idle', steps: [], answer: '', reply: '', reason: null },
  renameError: null,
};

let small = null;
let smallTimer = null;
let trayView = { runId: null, team: null };
let awakeBlocker = null;
let locked = false;
let capturingKeys = false;
const resultCache = new Map();

/* The tray window's faces, kept from the job's own steps with the team screen's rules. */
const trayTeam = () => {
  const team = state.jobs && state.jobs.team;
  if (!team || !team.runId) return null;
  if (trayView.runId !== team.runId) {
    const built = TeamView.createTeam(team.roster || []);
    const journal = jobLoop.steps() || {};
    (journal.steps || []).forEach((step) => TeamView.applyStep(built, step));
    trayView = { runId: team.runId, team: built, lastStepAt: journal.lastStepAt || Date.now() };
  }
  return trayView.team;
};

const smallState = () => {
  const jobs = state.jobs || {};
  const team = trayTeam();
  const members = team ? [...team.agents.values()].map((a) => ({ key: a.key, name: a.name, colour: a.colour, mood: a.mood, lead: Boolean(a.lead), line: words(a.line.key, a.line.params) })) : [];
  const busy = members.find((m) => !m.lead && !['asleep', 'happy', 'ready'].includes(m.mood)) || members.find((m) => m.lead) || null;
  return {
    phase: state.phase, paused: Boolean(jobs.paused), jobPhase: jobs.phase, agentName: (busy && busy.name) || jobs.agentName || null,
    note: (jobs.team && (jobs.team.note || jobs.team.taskName)) || '', line: busy ? busy.line : '', members,
    liveTeamId: (jobs.team && jobs.team.teamId) || null,
    jobLive: Boolean(jobs.team && jobs.team.runId && jobs.team.runId === jobs.runId),
    teams: ((state.teams && state.teams.list) || []).map((item) => ({ _id: String(item._id || ''), name: item.name || '' })),
    questions: ((state.questions && state.questions.list) || []).map((q) => ({ proposalId: q.proposalId, title: q.title || '', agentName: q.agentName || '' })),
    shortcut: state.shortcut, motion: state.motion, lastStepAt: team ? trayView.lastStepAt : null,
  };
};

const smallSoon = () => {
  if (!small || smallTimer) return;
  smallTimer = setTimeout(() => {
    smallTimer = null;
    if (small) small.send('small:state', smallState());
  }, SMALL_SOON_MS);
};

/* A step goes to the window on its own channel, at once, without the whole state or the tray menu. */
const sendToWindow = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

const setState = (patch) => {
  state = { ...state, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('agents:state', state);
  if (tray) tray.setContextMenu(trayMenu());
  smallSoon();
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

/* Writing the entry again would undo a "Disabled" in Windows' own list of startup apps, so at start it is written only when it isn't as wished. */
const checkStartWithWindows = () => {
  const wished = settings.get('startWithWindows') !== false;
  if (!app.isPackaged) return setState({ startWithWindows: wished });
  const { openAtLogin, executableWillLaunchAtLogin } = app.getLoginItemSettings({ args: [HIDDEN_ARG] });
  if (openAtLogin !== wished) return applyStartWithWindows(wished);
  return setState({ startWithWindows: wished && executableWillLaunchAtLogin !== false });
};

const trayMenu = () => Menu.buildFromTemplate([
  { label: PRODUCT_NAME, enabled: false },
  { type: 'separator' },
  { label: strings.tray.show, click: showWindow },
  { label: strings.tray.ask, enabled: state.phase === 'connected', click: () => small && small.openAsk() },
  state.jobs.paused
    ? { label: strings.tray.carryOn, click: () => carryOn() }
    : { label: strings.tray.pauseEveryone, enabled: state.phase === 'connected', click: () => pauseEveryone() },
  { label: strings.tray.startWithWindows, type: 'checkbox', checked: state.startWithWindows, click: (item) => applyStartWithWindows(item.checked) },
  { type: 'separator' },
  { label: strings.tray.quit, click: () => { quitting = true; app.quit(); } },
]);

/* What Claude does here now, so that an update never restarts the app in the middle of it. */
const atWork = new Set();
const setAtWork = (what, busy) => {
  if (busy) atWork.add(what);
  else atWork.delete(what);
  if (installGate) installGate.setJobBusy(atWork.size > 0);
};

const claude = createClaude({
  onChange: (next) => setState({ claude: next }),
  log: (message) => log.info(message),
});

const mcpUrlFallback = () => {
  const { companyId } = api.identity();
  return companyId ? `${settings.get('workspace')}/mcp?companyId=${companyId}` : null;
};

const jobLoop = createJobLoop({
  api,
  computerId: () => settings.get('computerId'),
  ready: () => claude.ready(),
  rootFolder: agentsFolder,
  checkFolder: (folder) => folders.checkFolder(folder),
  records,
  recordings,
  paused: settings.get('paused') === true,
  onPaused: (paused) => settings.set({ paused }),
  store: jobStore,
  startJob: (options) => startJob({ ...options, log: (message) => log.info(`job: ${message}`) }),
  helpersAtOnce: () => clampAtOnce(settings.get('helpersAtOnce')),
  memoryFor: (run, team) => talk.memoryFor(run, team),
  isOnline: async () => net.isOnline(),
  onStep: (step, runId) => {
    closeUp.step(step, runId);
    sendToWindow('agents:step', { runId, step });
    talk.step(step, runId);
    if (trayView.runId === runId && trayView.team) {
      TeamView.applyStep(trayView.team, step);
      trayView.lastStepAt = (step && step.at) || Date.now();
      smallSoon();
    }
  },
  onLine: (line, runId) => closeUp.line(line, runId),
  mcpUrlFallback,
  log: (message) => log.info(message),
  onBusy: (busy) => setAtWork('job', busy),
  onChange: (next) => {
    const before = state.jobs;
    setState({
      jobs: {
        phase: next.phase, restingUntil: next.restingUntil, restReason: next.restReason, paused: next.paused, runId: next.runId, agentName: next.agentName,
        lastStop: next.lastStop, team: next.team, waiting: next.waiting, trouble: next.trouble, wokeAt: next.wokeAt, lastEnd: next.lastEnd,
      },
    });
    if (next.restReason === 'folder_missing') refreshFolder();
    keepAwake();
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
  ends: talkEnds,
  mcpUrlFallback,
  log: (message) => log.info(message),
  onBusy: (busy) => setAtWork('talk', busy),
});

const talk = createTalk({
  jobs: { ...jobLoop, pause: () => pauseEveryone() },
  api,
  computerId: () => settings.get('computerId'),
  closeUp,
  freeTalk,
  conversations,
  giveTeamJob: async (teamId, text) => {
    const given = await api.giveTeamJob(teamId, text);
    if (given.outcome === 'ok') {
      teamsSoon();
      jobLoop.check().catch(() => null);
    }
    return given;
  },
  onChange: (snapshot) => {
    sendToWindow('agents:talk', snapshot);
    if (small) small.send('small:talk', snapshot);
  },
  log: (message) => log.info(message),
});

const questions = createQuestions({
  api,
  computerId: () => settings.get('computerId'),
  relay: (ask) => talk.relay(ask),
  onChange: (snapshot) => {
    setState({ questions: snapshot });
    if (snapshot.phase === 'ok' || snapshot.phase === 'idle') alerts.questionsChanged(snapshot.list);
  },
  log: (message) => log.info(message),
});

/* Windows' own message where it can show one; it is kept referenced until it closes, or Windows forgets its buttons. */
const shownNotes = new Set();
const notify = (options, { action, click } = {}) => {
  if (!Notification.isSupported()) return null;
  const note = new Notification({ ...options, icon: path.join(__dirname, '..', 'resources', 'logo.png'), timeoutType: 'default' });
  shownNotes.add(note);
  note.on('action', (event, index) => {
    if (action) action(event && typeof event.actionIndex === 'number' ? event.actionIndex : index);
  });
  note.on('click', () => {
    if (click) click();
  });
  note.on('close', () => shownNotes.delete(note));
  note.show();
  return { close: () => note.close() };
};

const alerts = createAlerts({
  notify,
  openPopup: (q, how) => small && small.openPopup(q, how),
  closePopup: (proposalId) => small && small.closePopup(proposalId),
  openNeeds: () => {
    showWindow();
    sendToWindow('agents:go', 'needs');
  },
  answer: (proposalId, yes) => questions.answer(proposalId, yes),
  prefs,
  locked: () => locked,
  log: (message) => log.info(message),
});

/* Stay awake while they work: Windows may turn the screen off, but doesn't sleep in the middle of a job. */
const keepAwake = () => {
  const want = prefs().stayAwake && state.jobs.phase === 'working';
  if (want && awakeBlocker === null) awakeBlocker = powerSaveBlocker.start('prevent-app-suspension');
  else if (!want && awakeBlocker !== null) {
    powerSaveBlocker.stop(awakeBlocker);
    awakeBlocker = null;
  }
};

/* Another program may hold the keys already; then register answers false and the settings say so. */
const registerShortcut = (accelerator) => {
  globalShortcut.unregisterAll();
  let ok = false;
  try {
    ok = globalShortcut.register(accelerator, () => small && state.phase === 'connected' && small.openAsk());
  } catch {
    ok = false;
  }
  if (!ok) log.warn('the ask window keys are taken by another program');
  setState({ shortcut: { accelerator, ok } });
  return ok;
};

const tryOut = createTryOut({
  ready: () => claude.ready(),
  startJob: (options) => startJob({ ...options, log: (message) => log.info(`try-out: ${message}`) }),
  dir: tryOutFolder,
  rules: async () => {
    if (state.phase !== 'connected') return '';
    const answer = await api.masterRules();
    if (answer.outcome !== 'ok') log.warn(`the master rules could not be read for the try-out (${answer.outcome})`);
    return answer.outcome === 'ok' && answer.rules ? answer.rules.text : '';
  },
  onStep: () => sendToWindow('agents:try-out', tryOut.snapshot()),
  onChange: (snapshot) => {
    setState({ tryOut: snapshot });
    setAtWork('tryOut', snapshot.phase === 'working');
  },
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
  recordings.prune();
  talk.prune();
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
  tryOut.stop().catch((error) => log.warn(`ending the try-out failed: ${error.message}`));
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

let sessionNo = 0;
let registeringFor = null;
let registerTimer = null;
let registerTries = 0;

/* Signing out or quitting: what was asked under an earlier `sessionNo` is not acted on any more. */
const endSession = () => {
  sessionNo += 1;
  clearTimeout(registerTimer);
  registerTries = 0;
  heartbeat.stop();
  liveNotes.disconnect();
};

/* The Claude programs end at once, and AlianHub gets a moment to hear of it. What it misses is kept here and sent again. */
const endWork = (...ending) => Promise.race([
  Promise.allSettled(ending),
  new Promise((resolve) => { setTimeout(resolve, END_WAIT_MS); }),
]);

const signOut = async ({ reason = null, callServer = true, deleteRecords = false } = {}) => {
  endSession();
  await endWork(freeTalk.stop(), jobLoop.halt());
  freeTalk.forget({ words: deleteRecords });
  signIns.cancel();
  if (callServer && secrets.refreshToken()) await api.logout();
  secrets.clear();
  settings.set({ computerId: null });
  questions.clear();
  alerts.clear();
  talk.clear({ forget: deleteRecords });
  resultCache.clear();
  setState({ phase: 'signedOut', error: reason ? { key: `errors.${reason}` } : null, notice: null, agents: { phase: 'idle', list: [] }, teams: { phase: 'idle', list: [] } });
  if (deleteRecords) {
    records.deleteAll();
    recordings.deleteAll();
  }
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
    jobLoop.notice(kind).catch((error) => log.warn(`agent note failed: ${error.message}`));
    agentsSoon();
    teamsSoon();
  } else if (kind === 'teams.changed') {
    teamsSoon();
  } else if (kind === 'master_rules') {
    sendToWindow('agents:master-rules-changed');
  } else if (kind === 'skills') {
    sendToWindow('agents:skills-changed');
    agentsSoon();
    teamsSoon();
  } else if (kind === 'policy') {
    jobLoop.notice(kind).catch((error) => log.warn(`policy note failed: ${error.message}`));
  } else if (kind === 'run.waiting' || kind === 'run.stop') {
    jobLoop.notice(kind, payload).catch((error) => log.warn(`job note failed: ${error.message}`));
    teamsSoon();
  }
};

const sendAlive = async () => {
  const computerId = settings.get('computerId');
  const asked = sessionNo;
  if (!computerId) return;
  const { outcome } = await api.sendAlive(computerId, app.getVersion());
  if (asked !== sessionNo) return;
  if (outcome === 'removed') await handleRemoved();
  else if (outcome === 'signedOut') await signOut({ reason: 'signedOut', callServer: false });
  else if (outcome === 'unknown') await registerComputer();
  else if (outcome === 'ok') await freeTalk.deliver();
  else log.warn('sign of life not delivered');
};

const askToRegister = async (asked) => {
  const register = () => api.registerComputer({ installId: settings.ensureInstallId(), name: os.hostname(), appVersion: app.getVersion() });
  const first = await register();
  if (first.outcome !== 'removed' || asked !== sessionNo) return first;
  // Removing a PC also ends its sign-in, so the app learns of it as a sign-out and keeps the old install id.
  // After the person signs in again, that id is refused once; this PC then joins as a new one.
  settings.resetInstallId();
  return register();
};

/* Tried again until AlianHub answers. A computer that it already knows works on meanwhile. */
const registerComputer = async () => {
  const asked = sessionNo;
  if (registeringFor === asked) return;
  registeringFor = asked;
  clearTimeout(registerTimer);
  const { outcome, computer } = await askToRegister(asked).finally(() => {
    if (registeringFor === asked) registeringFor = null;
  });
  if (asked !== sessionNo) return;
  if (outcome === 'removed') return handleRemoved();
  if (outcome === 'signedOut') return signOut({ reason: 'signedOut', callServer: false });
  if (outcome === 'ok') {
    registerTries = 0;
    settings.set({ computerId: String(computer._id) });
    setState({ phase: 'connected', error: null, computerName: computer.name || os.hostname() });
    log.info('this computer is registered');
    heartbeat.start();
    startWork();
    agentsSoon();
    teamsSoon();
    refreshQuestions();
    return;
  }
  log.warn(`registering this computer failed (${outcome}); it is tried again`);
  registerTimer = setTimeout(() => {
    registerComputer().catch((error) => log.warn(`registering this computer failed: ${error.message}`));
  }, REGISTER_RETRY_MS[Math.min(registerTries, REGISTER_RETRY_MS.length - 1)]);
  registerTries += 1;
  if (!settings.get('computerId')) return setState({ phase: 'registering', error: { key: 'errors.registerFailed' } });
  setState({ phase: 'connected' });
  heartbeat.start();
  startWork();
};

const connect = async (address) => {
  const normalised = normaliseWorkspaceAddress(address);
  if (!normalised.ok) return setState({ error: { key: `errors.${normalised.reason}` } });
  setState({ phase: 'checking', error: null, notice: null });
  const result = await runHandshake(normalised.url, app.getVersion());
  log.info(`handshake ${normalised.url}: ${result.outcome}`);
  if (result.outcome !== 'ok') return setState({ phase: 'signedOut', error: refusalOf(result) });
  /* What another AlianHub didn't get is never sent to this one. */
  if (result.url !== settings.get('workspace')) {
    jobStore.keepOnly([]);
    talkEnds.clear();
  }
  settings.set({ workspace: result.url, computerId: null });
  const { url } = signIns.begin(result.url);
  setState({ phase: 'waiting', workspace: result.url, workspaceName: result.workspace.name });
  await shell.openExternal(url);
};

const finishSignIn = async () => {
  const arrived = signIns.take();
  if (!arrived) return;
  const asked = sessionNo;
  setState({ phase: 'registering', error: null });
  const exchanged = await api.exchangeCode(arrived);
  if (asked !== sessionNo) return secrets.clear();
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
  await registerComputer();
};

const checkSigning = () => {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const script = `(Get-AuthenticodeSignature -LiteralPath '${process.execPath.replace(/'/g, "''")}').Status`;
  execFile(systemTool('WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 20000 }, (error, stdout) => {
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
  gate.setJobBusy(atWork.size > 0);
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
    /* --page in renderer/styles.css, so the window shows no other colour before its styles load. */
    backgroundColor: '#F6F6F4',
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
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
};

const fromOwnWindow = (event) => mainWindow && event.sender === mainWindow.webContents;

ipcMain.handle('agents:strings', () => strings);
ipcMain.handle('agents:state', () => state);
ipcMain.handle('agents:connect', (event, address) => {
  if (!fromOwnWindow(event) || state.phase !== 'signedOut' || typeof address !== 'string' || address.length > 2048) return null;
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
  if (!fromOwnWindow(event) || !['waiting', 'registering'].includes(state.phase)) return null;
  if (state.phase === 'registering') {
    /* Not waited for: AlianHub may be what doesn't answer. */
    api.logout();
    return signOut({ callServer: false });
  }
  signIns.cancel();
  return setState({ phase: 'signedOut', error: null });
});
ipcMain.handle('agents:sign-out', (event, deleteRecords) => (fromOwnWindow(event) ? signOut({ deleteRecords: deleteRecords === true }) : null));
ipcMain.handle('agents:finish-setup', (event) => {
  if (!fromOwnWindow(event)) return null;
  settings.set({ setupDone: true, setupStep: 'done' });
  return setState({ setupDone: true, setupStep: 'done' });
});
ipcMain.handle('agents:setup-step', (event, step) => {
  if (!fromOwnWindow(event) || !preferences.SETUP_STEPS.includes(step)) return null;
  settings.set({ setupStep: step });
  return setState({ setupStep: step });
});
ipcMain.handle('agents:use-folder', (event) => {
  if (!fromOwnWindow(event) || !refreshFolder().ok) return null;
  settings.set({ folderChosen: true });
  return setState({ folderChosen: true });
});
ipcMain.handle('agents:set-prefs', (event, patch) => {
  if (!fromOwnWindow(event)) return { ok: false };
  const clean = preferences.cleanPrefs(patch);
  delete clean.shortcut;
  if (!Object.keys(clean).length) return { ok: false };
  settings.set(clean);
  setState({ prefs: prefs() });
  keepAwake();
  return { ok: true };
});
ipcMain.handle('agents:capture-keys', (event, on) => {
  if (!fromOwnWindow(event)) return null;
  capturingKeys = on === true;
  if (capturingKeys) globalShortcut.unregisterAll();
  else if (!globalShortcut.isRegistered(prefs().shortcut)) registerShortcut(prefs().shortcut);
  return null;
});
ipcMain.handle('agents:set-shortcut', (event, keys) => {
  if (!fromOwnWindow(event) || !keys || typeof keys !== 'object') return { ok: false, reason: 'invalid' };
  const accelerator = preferences.shortcutFromKeys(keys);
  if (!accelerator) return { ok: false, reason: 'invalid' };
  const before = prefs().shortcut;
  if (registerShortcut(accelerator)) {
    settings.set({ shortcut: accelerator });
    setState({ prefs: prefs() });
    if (capturingKeys) capturingKeys = false;
    return { ok: true, accelerator };
  }
  if (capturingKeys) {
    globalShortcut.unregisterAll();
    setState({ shortcut: { accelerator: before, ok: true } });
  } else {
    registerShortcut(before);
  }
  return { ok: false, reason: 'taken', accelerator };
});
ipcMain.handle('agents:try-out', (event) => {
  if (!fromOwnWindow(event)) return null;
  tryOut.start().catch((error) => log.warn(`the try-out failed: ${error.message}`));
  return null;
});
ipcMain.handle('agents:try-out-stop', (event) => (fromOwnWindow(event) ? tryOut.stop() : null));
ipcMain.handle('agents:try-out-folder', async (event) => {
  if (!fromOwnWindow(event) || !fs.existsSync(tryOutFolder)) return { ok: false };
  return { ok: !(await shell.openPath(tryOutFolder)) };
});

ipcMain.handle('agents:recordings', (event) => (fromOwnWindow(event) ? recordings.list().map(localSummary) : []));
ipcMain.handle('agents:recording', (event, runId) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(runId))) return null;
  const rec = recordings.get(runId);
  return rec ? { runId: rec.runId, team: rec.team, steps: rec.steps, startedAt: rec.startedAt, lastStepAt: rec.endedAt } : null;
});
ipcMain.handle('agents:result', async (event, runId) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(runId))) return null;
  const rec = recordings.get(runId);
  const fetched = state.phase === 'connected' ? await api.runDetail(runId) : { outcome: 'failed', job: null };
  const job = fetched.outcome === 'ok' ? fetched.job : null;
  resultCache.set(runId, { job });
  let lessons = null;
  if (job && OBJECT_ID.test(String(job.projectId || ''))) {
    const listed = await api.listLessons(String(job.projectId));
    lessons = { outcome: listed.outcome, list: listed.lessons };
  }
  return { outcome: fetched.outcome, job, local: localSummary(rec), lessons };
});
ipcMain.handle('agents:open-file', async (event, runId, file) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(runId)) || typeof file !== 'string' || file.length > 1024) return { ok: false };
  const full = recordings.jobFile(runId, file);
  if (!full || !fs.statSync(full).isFile()) return { ok: false };
  if (!SAFE_TO_OPEN.test(full)) {
    shell.showItemInFolder(full);
    return { ok: true };
  }
  return { ok: !(await shell.openPath(full)) };
});
ipcMain.handle('agents:open-folder', async (event, runId) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(runId))) return { ok: false };
  const folder = recordings.jobFolder(runId);
  if (!folder) return { ok: false };
  return { ok: !(await shell.openPath(folder)) };
});
ipcMain.handle('agents:open-task', async (event, runId) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(runId))) return { ok: false };
  const { job } = resultCache.get(runId) || {};
  const taskId = job && job.task && String(job.task._id || '');
  const projectId = job && String(job.projectId || '');
  const { companyId } = api.identity();
  const workspace = settings.get('workspace');
  if (!OBJECT_ID.test(taskId) || !OBJECT_ID.test(projectId) || !OBJECT_ID.test(String(companyId || '')) || !/^https?:\/\//.test(String(workspace || ''))) return { ok: false };
  await shell.openExternal(`${workspace}/#/${companyId}/project/${projectId}/p?task=${taskId}`);
  return { ok: true };
});
ipcMain.handle('agents:open-in-alianhub', async (event, place, id) => {
  if (!fromOwnWindow(event)) return { ok: false };
  const link = alianhubLink(place, { workspace: settings.get('workspace'), companyId: api.identity().companyId, id });
  if (!link) return { ok: false };
  await shell.openExternal(link);
  return { ok: true };
});
ipcMain.handle('agents:open-link', async (event, url) => {
  if (!fromOwnWindow(event) || typeof url !== 'string' || url.length > 2048 || !ChatText.isWebLink(url)) return { ok: false };
  await shell.openExternal(url);
  return { ok: true };
});
ipcMain.handle('agents:lesson-add', async (event, runId, text, forTeam) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(runId)) || typeof text !== 'string') return { outcome: 'refused' };
  const said = text.replace(/\s+/g, ' ').trim();
  if (!said || said.length > 500) return { outcome: 'refused', code: 'text' };
  const { job } = resultCache.get(runId) || {};
  if (!job || !OBJECT_ID.test(String(job.projectId || ''))) return { outcome: 'refused', code: 'project' };
  const body = { projectId: String(job.projectId), text: said };
  if (forTeam === true && job.team && OBJECT_ID.test(String(job.team._id || ''))) body.teamId = String(job.team._id);
  return api.addLesson(body);
});
ipcMain.handle('agents:lesson-delete', async (event, runId, lessonId) => {
  if (!fromOwnWindow(event) || !LESSON_ID.test(String(lessonId))) return { outcome: 'refused' };
  return api.deleteLesson(lessonId);
});
ipcMain.handle('agents:days', async (event) => (fromOwnWindow(event) ? api.agentDays(7) : { outcome: 'refused', days: null }));

const fromSmall = (event) => Boolean(small && small.kindOf(event.sender));
const validProposal = (proposalId) => OBJECT_ID.test(String(proposalId));

ipcMain.handle('small:strings', (event) => (fromSmall(event) ? strings : null));
ipcMain.handle('small:state', (event) => (fromSmall(event) ? smallState() : null));
ipcMain.handle('small:question', (event, proposalId) => {
  if (!fromSmall(event) || !validProposal(proposalId)) return null;
  return questions.list().find((q) => q.proposalId === proposalId) || null;
});
ipcMain.handle('small:ask', (event, text, teamId) => {
  if (!fromSmall(event) || typeof text !== 'string' || text.length > 4000 || state.phase !== 'connected') return { outcome: 'refused' };
  const chosen = OBJECT_ID.test(String(teamId)) ? String(teamId) : null;
  return talk.send({ to: 'lead', text, teamId: askTeamId(chosen, state.jobs), name: '' });
});
ipcMain.handle('small:everyone', (event) => (fromSmall(event) ? talk.quick('everyone', { to: 'lead' }) : { outcome: 'refused' }));
ipcMain.handle('small:pause', (event) => (fromSmall(event) ? pauseEveryone() : null));
ipcMain.handle('small:carry-on', (event) => (fromSmall(event) ? carryOn() : null));
ipcMain.handle('small:answer', (event, proposalId, yes) => {
  if (!fromSmall(event) || !validProposal(proposalId) || typeof yes !== 'boolean') return { outcome: 'refused' };
  return questions.answer(proposalId, yes);
});
ipcMain.handle('small:change', (event, proposalId, said) => {
  if (!fromSmall(event) || !validProposal(proposalId) || typeof said !== 'string' || said.length > 2000) return { outcome: 'refused' };
  return questions.change(proposalId, said);
});
ipcMain.handle('small:open', (event, page) => {
  if (!fromSmall(event)) return null;
  small.hide(event.sender);
  showWindow();
  if (SMALL_PAGES.includes(page)) sendToWindow('agents:go', page);
  return null;
});
ipcMain.handle('small:hide', (event) => (fromSmall(event) ? small.hide(event.sender) : null));
ipcMain.handle('agents:choose-folder', async (event) => {
  if (!fromOwnWindow(event)) return null;
  const picked = await dialog.showOpenDialog(mainWindow, { title: strings.folder.pickTitle, defaultPath: agentsFolder(), properties: ['openDirectory', 'createDirectory'] });
  if (picked.canceled || !picked.filePaths[0]) return { ok: true, canceled: true };
  const chosen = picked.filePaths[0];
  const check = folders.checkFolder(chosen);
  if (!check.ok) return { ok: false, reason: check.reason };
  settings.set({ folder: chosen, folderChosen: true });
  setState({ folderChosen: true });
  refreshFolder();
  log.info(`a folder was chosen${check.cloud ? ` (in ${check.cloud})` : ''}`);
  jobLoop.check().catch(() => null);
  return { ok: true, cloud: check.cloud };
});
ipcMain.handle('agents:agents-refresh', (event) => (fromOwnWindow(event) ? loadAgents().catch(() => null) : null));
ipcMain.handle('agents:ready-made-teams', async (event) => {
  if (!fromOwnWindow(event) || state.phase !== 'connected') return { outcome: 'refused', kinds: [] };
  return api.readyMadeTeams();
});
ipcMain.handle('agents:master-rules', async (event) => {
  if (!fromOwnWindow(event) || state.phase !== 'connected') return { outcome: 'refused', rules: null };
  return api.masterRules();
});
ipcMain.handle('agents:master-rules-save', async (event, body) => {
  const next = masterRulesOf(body);
  if (!fromOwnWindow(event) || state.phase !== 'connected' || !next) return { outcome: 'refused', rules: null };
  const saved = await api.saveMasterRules(next);
  if (saved.outcome !== 'ok') log.warn(`saving the master rules failed (${saved.outcome}${saved.code ? ` ${saved.code}` : ''})`);
  return saved;
});
ipcMain.handle('agents:skills', async (event) => {
  if (!fromOwnWindow(event) || state.phase !== 'connected') return { outcome: 'refused', skills: [] };
  return api.listSkills();
});
ipcMain.handle('agents:skill-create', async (event, body) => {
  const skill = wordsSkillOf(body);
  if (!fromOwnWindow(event) || state.phase !== 'connected' || !skill) return { outcome: 'refused', errors: [] };
  const saved = await api.createSkill(skill);
  if (saved.outcome !== 'ok') log.warn(`writing a skill failed (${saved.outcome}${saved.code ? ` ${saved.code}` : ''})`);
  return saved;
});
ipcMain.handle('agents:skill-update', async (event, key, body) => {
  const skill = wordsSkillOf(body);
  if (!fromOwnWindow(event) || state.phase !== 'connected' || !isSkillKey(key) || !skill) return { outcome: 'refused', errors: [] };
  const saved = await api.updateSkill(key, skill);
  if (saved.outcome === 'ok') agentsSoon();
  else log.warn(`changing a skill failed (${saved.outcome}${saved.code ? ` ${saved.code}` : ''})`);
  return saved;
});
ipcMain.handle('agents:skill-retire', async (event, key) => {
  if (!fromOwnWindow(event) || state.phase !== 'connected' || !isSkillKey(key)) return { outcome: 'refused', errors: [] };
  const saved = await api.retireSkill(key);
  if (saved.outcome === 'ok') loadAgents().then(loadTeams).catch(() => null);
  else log.warn(`retiring a skill failed (${saved.outcome}${saved.code ? ` ${saved.code}` : ''})`);
  return saved;
});

/* The window names a listed skill by its folder, so it can only have read what was listed or picked in Windows' own picker. */
const claudeSkillFiles = new Map();
const readClaudeSkill = (file) => {
  const read = claudeSkills.readSkillFile({ file });
  if (read.outcome !== 'ok') log.info(`a skill file couldn't be used (${read.reason})`);
  return read;
};
ipcMain.handle('agents:claude-skills', (event) => {
  if (!fromOwnWindow(event)) return { outcome: 'refused' };
  const listed = claudeSkills.listSkills({ folder: claudeSkills.skillsFolder() });
  claudeSkillFiles.clear();
  listed.skills.forEach((skill) => claudeSkillFiles.set(skill.key, skill.path));
  return { ...listed, skills: listed.skills.map(({ key, name, description }) => ({ key, name, description })) };
});
ipcMain.handle('agents:claude-skill-read', (event, key) => {
  const file = fromOwnWindow(event) ? claudeSkillFiles.get(String(key || '')) : null;
  if (!file) return { outcome: 'refused', reason: 'unreadable', file: String(key || '') };
  return readClaudeSkill(file);
});
ipcMain.handle('agents:claude-skill-pick', async (event) => {
  if (!fromOwnWindow(event)) return { outcome: 'refused', reason: 'unreadable', file: '' };
  const folder = claudeSkills.skillsFolder();
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: strings.skills.claude.pickTitle,
    defaultPath: fs.existsSync(folder) ? folder : app.getPath('home'),
    properties: ['openFile'],
    filters: [{ name: strings.skills.claude.pickFiles, extensions: ['md'] }, { name: strings.skills.claude.pickAll, extensions: ['*'] }],
  });
  if (picked.canceled || !picked.filePaths[0]) return { outcome: 'cancelled' };
  return readClaudeSkill(picked.filePaths[0]);
});
ipcMain.handle('agents:update-agent', async (event, agentId, body) => {
  const patch = agentPatchOf(body);
  if (!fromOwnWindow(event) || state.phase !== 'connected' || !OBJECT_ID.test(String(agentId)) || !patch) return { outcome: 'refused' };
  const saved = await api.updateAgent(String(agentId), patch);
  if (saved.outcome === 'ok') loadAgents().then(loadTeams).catch(() => null);
  else log.warn(`changing an agent failed (${saved.outcome}${saved.code ? ` ${saved.code}` : ''})`);
  return saved;
});
ipcMain.handle('agents:update-team', async (event, teamId, body) => {
  const patch = teamPatchOf(body);
  if (!fromOwnWindow(event) || state.phase !== 'connected' || !OBJECT_ID.test(String(teamId)) || !patch) return { outcome: 'refused' };
  const saved = await api.updateTeam(String(teamId), patch);
  if (saved.outcome === 'ok') loadTeams().catch(() => null);
  else log.warn(`changing a team failed (${saved.outcome}${saved.code ? ` ${saved.code}` : ''})`);
  return saved;
});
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
  const clean = Object.fromEntries(Object.entries(choices).filter(([kind, choice]) => LIMIT_KINDS.includes(kind) && LIMIT_CHOICES.includes(choice)));
  if (!Object.keys(clean).length) return { outcome: 'refused' };
  return api.saveChoices(agentId, { choices: clean });
});
ipcMain.handle('agents:teams-refresh', (event) => (fromOwnWindow(event) ? loadTeams().catch(() => null) : null));
ipcMain.handle('agents:team-draft', async (event, words) => {
  if (!fromOwnWindow(event) || typeof words !== 'string' || words.length > 4000) return { outcome: 'refused', code: 'words' };
  return api.draftTeam(words);
});
ipcMain.handle('agents:team-save', async (event, body) => {
  const clean = fromOwnWindow(event) ? teamSaveOf(body) : null;
  if (!clean) return { outcome: 'refused' };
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
ipcMain.handle('agents:talk-state', (event, key) => {
  if (!fromOwnWindow(event)) return null;
  return typeof key === 'string' && key.length <= 80 ? talk.snapshot(key) : talk.snapshot();
});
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
ipcMain.handle('agents:app-switch', async (event, agentId, appKey, on, reads = false) => {
  if (!fromOwnWindow(event) || !OBJECT_ID.test(String(agentId)) || !/^[\w.-]{1,80}$/.test(String(appKey)) || typeof on !== 'boolean' || typeof reads !== 'boolean') return { outcome: 'refused' };
  return api.switchApp(agentId, appKey, on, reads);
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
ipcMain.handle('agents:claude-sign-out', (event) => {
  if (!fromOwnWindow(event)) return null;
  return claude.signOut().then(() => jobLoop.check()).catch((error) => log.error(`signing Claude out failed: ${error.message}`));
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

/* Every Claude program ends first, so that none is left behind. */
app.on('before-quit', (event) => {
  quitting = true;
  endSession();
  if (haltedForQuit) return;
  event.preventDefault();
  haltedForQuit = true;
  endWork(tryOut.stop(), freeTalk.stop(), jobLoop.halt()).finally(() => app.quit());
});

app.on('window-all-closed', () => {});

app.on('will-quit', () => {
  talk.flush();
  globalShortcut.unregisterAll();
  if (awakeBlocker !== null) powerSaveBlocker.stop(awakeBlocker);
});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.alianhub.agents');
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  settings.ensureInstallId();
  checkStartWithWindows();
  setState({
    workspace: settings.get('workspace'), setupDone: settings.get('setupDone') === true, setupStep: preferences.setupStepOf(settings.all()), folderChosen: settings.get('folderChosen') === true, prefs: prefs(),
    jobs: { ...state.jobs, paused: settings.get('paused') === true }, helpersAtOnce: clampAtOnce(settings.get('helpersAtOnce')), motion: motionAllowed(),
  });
  powerMonitor.on('lock-screen', () => { locked = true; });
  powerMonitor.on('unlock-screen', () => { locked = false; });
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
  small = createSmallWindows({
    BrowserWindow, screen, preload: path.join(__dirname, 'smallPreload.js'), page: path.join(__dirname, '..', 'renderer', 'small.html'),
    icon: path.join(__dirname, '..', 'resources', 'logo.png'), log: (message) => log.warn(message),
  });
  tray.on('click', (_event, bounds) => {
    if (prefs().byClock && state.phase === 'connected' && state.setupDone) small.toggleTray(bounds || tray.getBounds());
    else showWindow();
  });
  registerShortcut(prefs().shortcut);

  createWindow();
  log.info(`started ${app.getVersion()}`);
  checkSigning();
  startUpdates();
  claude.refresh().catch((error) => log.warn(`checking Claude failed: ${error.message}`));
  resumeSession().catch((error) => log.error(`resuming the session failed: ${error.message}`));

  const launchLink = deepLinks.findAgentsLink(process.argv);
  if (launchLink) handleDeepLink(launchLink);
});
