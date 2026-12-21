// Runs the real app (main/background.js) on a throwaway data folder, closes its main window once Claude Code has
// started a job, and reports on stdout what happened. Started by run.js only.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { app, safeStorage, BrowserWindow, globalShortcut } = require('electron');

const userData = process.env.AH_SPIKE_USER_DATA;
const session = { refreshToken: process.env.AH_SPIKE_REFRESH, userId: process.env.AH_SPIKE_USER };
delete process.env.AH_SPIKE_REFRESH;
delete process.env.AH_SPIKE_USER;
const CLOSE_AFTER_MS = 800;

const send = (message) => process.stdout.write(`SPIKE ${JSON.stringify({ at: Date.now(), ...message })}\n`);

/* No change outside the throwaway folder: no protocol handler, no login item, no global shortcut. */
const realSetPath = app.setPath.bind(app);
app.setPath = (name, value) => realSetPath(name, name === 'userData' ? userData : value);
app.setAsDefaultProtocolClient = () => true;
app.setLoginItemSettings = () => {};
globalShortcut.register = () => true;

fs.mkdirSync(userData, { recursive: true });
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({
    workspace: process.env.AH_SPIKE_BASE, setupDone: true, setupStep: 'done', folder: process.env.AH_SPIKE_FOLDER, folderChosen: true, startWithWindows: false,
}, null, 2));

const mainWindow = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && /renderer[\\/]index\.html$/.test(decodeURIComponent(w.webContents.getURL())));

const closeWindow = (job) => {
    const win = mainWindow();
    if (!win) return send({ kind: 'noWindow' });
    const before = { visible: win.isVisible(), jobRunning: job.exitCode === null };
    win.close();
    return setTimeout(() => send({
        kind: 'windowClosed', before, destroyed: win.isDestroyed(), visibleAfter: !win.isDestroyed() && win.isVisible(), jobRunningAfter: job.exitCode === null,
    }), 500);
};

const realSpawn = cp.spawn;
cp.spawn = (file, args, options) => {
    const isJob = Array.isArray(args) && args.includes('stream-json');
    const used = isJob && !args.includes('--model') ? [...args, '--model', 'haiku'] : args;
    const child = realSpawn(file, used, options);
    if (isJob) {
        send({ kind: 'jobStarted', pid: child.pid, model: used[used.indexOf('--model') + 1], args: used.filter((a) => a.startsWith('--')) });
        child.on('close', (code) => send({ kind: 'jobEnded', code }));
        setTimeout(() => closeWindow(child), CLOSE_AFTER_MS);
    }
    return child;
};

app.whenReady().then(() => {
    const { createSecretStore } = require('../../main/helpers/secretStore');
    const kept = createSecretStore({ safeStorage, file: path.join(userData, 'session.bin') }).setSession(session);
    send({ kind: 'seeded', persisted: kept.persisted });
    const watch = setInterval(() => {
        try {
            const saved = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
            if (!saved.computerId) return;
            clearInterval(watch);
            const win = mainWindow();
            send({ kind: 'registered', computerId: saved.computerId, windowVisible: Boolean(win && win.isVisible()) });
        } catch {}
    }, 500);
});

/* Electron's main process gets no stdin on Windows, so run.js asks by dropping a file. */
let shownSent = false;
const asked = (name) => {
    const file = path.join(userData, name);
    if (!fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    return true;
};
setInterval(() => {
    const win = mainWindow();
    if (!shownSent && win && win.isVisible()) {
        shownSent = true;
        send({ kind: 'shown' });
    }
    if (asked('spike-close')) closeWindow({ exitCode: 0 });
    if (asked('spike-quit')) {
        send({ kind: 'quitting', windows: BrowserWindow.getAllWindows().length });
        app.quit();
    }
}, 250);

require('../../main/background');
