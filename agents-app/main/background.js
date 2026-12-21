const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, safeStorage, shell } = require('electron');
const { execFile } = require('child_process');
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

const PRODUCT_NAME = strings.app.name;
const HIDDEN_ARG = '--hidden';

app.setName(PRODUCT_NAME);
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
const secrets = createSecretStore({ safeStorage, file: path.join(app.getPath('userData'), 'session.bin') });
const signIns = createSignInStore();
const api = createApi({ secrets, workspace: () => settings.get('workspace') });
const heartbeat = createHeartbeat({ beat: () => sendAlive() });

let mainWindow = null;
let tray = null;
let quitting = false;
let jobBusy = false;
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
  { label: strings.tray.startWithWindows, type: 'checkbox', checked: state.startWithWindows, click: (item) => applyStartWithWindows(item.checked) },
  { type: 'separator' },
  { label: strings.tray.quit, click: () => { quitting = true; app.quit(); } },
]);

const signOut = async ({ reason = null, callServer = true } = {}) => {
  heartbeat.stop();
  signIns.cancel();
  if (callServer && secrets.refreshToken()) await api.logout();
  secrets.clear();
  settings.set({ computerId: null });
  setState({ phase: 'signedOut', error: reason ? { key: `errors.${reason}` } : null, notice: null });
  log.info(`signed out${reason ? ` (${reason})` : ''}`);
};

const handleRemoved = async () => {
  settings.resetInstallId();
  await signOut({ reason: 'removed', callServer: false });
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
    if (settings.get('computerId')) heartbeat.start();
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
ipcMain.handle('agents:sign-out', (event) => (fromOwnWindow(event) ? signOut() : null));
ipcMain.handle('agents:set-start-with-windows', (event, enabled) => {
  if (!fromOwnWindow(event)) return null;
  return applyStartWithWindows(enabled === true);
});

app.on('second-instance', (event, argv) => {
  showWindow();
  const link = deepLinks.findAgentsLink(argv);
  if (link) handleDeepLink(link);
});

app.on('before-quit', () => {
  quitting = true;
  heartbeat.stop();
});

app.on('window-all-closed', () => {});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.alianhub.agents');
  Menu.setApplicationMenu(null);
  settings.load();
  settings.ensureInstallId();
  const startWithWindows = settings.get('startWithWindows') !== false;
  applyStartWithWindows(startWithWindows);
  setState({ workspace: settings.get('workspace') });

  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'resources', 'traylogo.png')));
  tray.setToolTip(PRODUCT_NAME);
  tray.setContextMenu(trayMenu());
  tray.on('click', showWindow);

  createWindow();
  log.info(`started ${app.getVersion()}`);
  checkSigning();
  startUpdates();
  resumeSession().catch((error) => log.error(`resuming the session failed: ${error.message}`));

  const launchLink = deepLinks.findAgentsLink(process.argv);
  if (launchLink) handleDeepLink(launchLink);
});
