const SIZES = Object.freeze({ tray: { width: 400, height: 620 }, ask: { width: 760, height: 440 }, popup: { width: 440, height: 356 } });
const GAP = 8;
/* --page in renderer/styles.css, so a window shows no other colour before its styles load. */
const PAGE = '#F6F6F4';

const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

/* Next to the clock: above the tray icon when the taskbar is at the bottom, below it when at the top. */
const trayPosition = (bounds, workArea, size) => {
  const x = clamp(Math.round(bounds.x + bounds.width / 2 - size.width / 2), workArea.x + GAP, workArea.x + workArea.width - size.width - GAP);
  const above = bounds.y > workArea.y + workArea.height / 2;
  const y = above
    ? clamp(bounds.y - size.height - GAP, workArea.y + GAP, workArea.y + workArea.height - size.height - GAP)
    : clamp(bounds.y + bounds.height + GAP, workArea.y + GAP, workArea.y + workArea.height - size.height - GAP);
  return { x, y };
};

/* Pop-ups stack up from the bottom right corner, the way Windows shows its own messages. */
const popupPosition = (workArea, size, index) => ({
  x: workArea.x + workArea.width - size.width - GAP * 2,
  y: Math.max(workArea.y + GAP, workArea.y + workArea.height - (size.height + GAP) * (index + 1) - GAP),
});

/* The tray window, the ask window and the question pop-ups. */
const createSmallWindows = ({ BrowserWindow, screen, preload, page, icon, log = () => {} }) => {
  const windows = { tray: null, ask: null };
  const popups = new Map();
  const placeOf = new WeakMap();

  const alive = (win) => Boolean(win && !win.isDestroyed());

  const make = (kind, query = {}) => {
    const size = SIZES[kind];
    const win = new BrowserWindow({
      ...size,
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: kind !== 'popup',
      alwaysOnTop: true,
      backgroundColor: PAGE,
      icon,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.loadFile(page, { query: { kind, ...query } }).catch((error) => log(`a small window did not load: ${error.message}`));
    return win;
  };

  const showWhenReady = (win, place) => {
    const reveal = () => {
      if (!alive(win)) return;
      if (place) win.setPosition(place.x, place.y);
      win.show();
      win.focus();
    };
    if (win.webContents.isLoading()) win.once('ready-to-show', reveal);
    else reveal();
  };

  const hideOnBlur = (win) => win.on('blur', () => {
    if (alive(win) && !win.webContents.isDevToolsOpened()) win.hide();
  });

  const toggleTray = (bounds) => {
    if (alive(windows.tray) && windows.tray.isVisible()) {
      windows.tray.hide();
      return false;
    }
    if (!alive(windows.tray)) {
      windows.tray = make('tray');
      hideOnBlur(windows.tray);
    }
    const display = screen.getDisplayMatching(bounds);
    showWhenReady(windows.tray, trayPosition(bounds, display.workArea, SIZES.tray));
    return true;
  };

  const openAsk = () => {
    if (!alive(windows.ask)) {
      windows.ask = make('ask');
      hideOnBlur(windows.ask);
    }
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const place = { x: Math.round(workArea.x + (workArea.width - SIZES.ask.width) / 2), y: Math.round(workArea.y + (workArea.height - SIZES.ask.height) / 3) };
    showWhenReady(windows.ask, place);
    windows.ask.webContents.send('small:opened');
  };

  /* The lowest place without a pop-up, so none covers another once one further down was closed. */
  const freePlace = () => {
    const taken = [...popups.values()].filter(alive).map((win) => placeOf.get(win));
    let place = 0;
    while (taken.includes(place)) place += 1;
    return place;
  };

  const openPopup = (question, { failed } = {}) => {
    const id = String(question.proposalId);
    const open = popups.get(id);
    if (alive(open)) {
      open.show();
      open.focus();
      return;
    }
    const win = make('popup', { proposalId: id, ...(failed ? { failed } : {}) });
    const place = freePlace();
    placeOf.set(win, place);
    popups.set(id, win);
    win.on('closed', () => popups.delete(id));
    showWhenReady(win, popupPosition(screen.getPrimaryDisplay().workArea, SIZES.popup, place));
  };

  const closePopup = (proposalId) => {
    const win = popups.get(String(proposalId));
    popups.delete(String(proposalId));
    if (alive(win)) win.close();
  };

  const hide = (sender) => {
    const win = BrowserWindow.fromWebContents(sender);
    if (!alive(win)) return;
    if ([...popups.values()].includes(win)) win.close();
    else win.hide();
  };

  const all = () => [windows.tray, windows.ask, ...popups.values()].filter(alive);

  /* Which small window sent a message; anything else gets nothing from the small windows' channels. */
  const kindOf = (sender) => {
    if (alive(windows.tray) && sender === windows.tray.webContents) return 'tray';
    if (alive(windows.ask) && sender === windows.ask.webContents) return 'ask';
    if ([...popups.values()].some((win) => alive(win) && sender === win.webContents)) return 'popup';
    return null;
  };

  const send = (channel, payload) => all().forEach((win) => {
    if (!win.webContents.isDestroyed()) win.webContents.send(channel, payload);
  });

  return { toggleTray, openAsk, openPopup, closePopup, hide, kindOf, send };
};

module.exports = { SIZES, trayPosition, popupPosition, createSmallWindows };
