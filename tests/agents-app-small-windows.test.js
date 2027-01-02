/* AlianHub Agents: settings that survive a restart, quiet hours, the ask keys, question messages and first start. */
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const preferences = require('../agents-app/main/helpers/preferences');
const { createSettings } = require('../agents-app/main/helpers/settings');
const { createAlerts } = require('../agents-app/main/helpers/alerts');
const { trayPosition, popupPosition, SIZES, createSmallWindows } = require('../agents-app/main/smallWindows');
const Setup = require('../agents-app/renderer/setup');
const Pages = require('../agents-app/renderer/pages');

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-small-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('settings survive a restart', () => {
    it('keeps start, sleep, tray, sounds, folder, quiet hours, keys and helpers at once', () => {
        const file = path.join(dir, 'settings.json');
        const first = createSettings({ file });
        first.load();
        const patch = preferences.cleanPrefs({ stayAwake: false, byClock: false, sounds: true, quiet: { on: true, from: '21:30', to: '07:00' }, shortcut: 'CommandOrControl+Alt+K' });
        first.set({ ...patch, startWithWindows: false, folder: 'D:\\Clients', folderChosen: true, helpersAtOnce: 2, setupStep: 'connect' });
        const again = createSettings({ file });
        again.load();
        expect(preferences.prefsOf(again.all())).toEqual({ stayAwake: false, byClock: false, sounds: true, quiet: { on: true, from: '21:30', to: '07:00' }, shortcut: 'CommandOrControl+Alt+K' });
        expect(again.all()).toMatchObject({ startWithWindows: false, folder: 'D:\\Clients', folderChosen: true, helpersAtOnce: 2, setupStep: 'connect' });
    });

    it('lets only known settings with good values through', () => {
        expect(preferences.cleanPrefs({ sounds: 'yes', stayAwake: true, quiet: { on: true, from: '25:00', to: '07:00' }, shortcut: 'K', other: 1 })).toEqual({ stayAwake: true });
        expect(preferences.prefsOf({})).toEqual({ ...preferences.PREFS, quiet: { ...preferences.PREFS.quiet } });
    });
});

describe('quiet hours', () => {
    const at = (h, m = 0) => new Date(2026, 11, 21, h, m);
    it('wraps over midnight and is off when switched off or when both times are the same', () => {
        const quiet = { on: true, from: '20:00', to: '09:00' };
        expect([at(19, 59), at(20, 0), at(2), at(8, 59), at(9, 0)].map((d) => preferences.isQuiet(quiet, d))).toEqual([false, true, true, true, false]);
        expect(preferences.isQuiet({ on: true, from: '12:00', to: '13:00' }, at(12, 30))).toBe(true);
        expect(preferences.isQuiet({ ...quiet, on: false }, at(22))).toBe(false);
        expect(preferences.isQuiet({ on: true, from: '09:00', to: '09:00' }, at(9))).toBe(false);
    });

    it('marks the quiet hours on the wake-up clock', () => {
        expect(Pages.quietArc({ on: true, from: '00:00', to: '06:00' })).toBe('M 150 30 A 120 120 0 0 1 270 150');
        expect(Pages.quietArc({ on: true, from: '20:00', to: '09:00' })).toMatch(/ 0 1 1 /);
        expect(Pages.quietArc({ on: false, from: '20:00', to: '09:00' })).toBeNull();
    });
});

describe('the keys for the ask window', () => {
    it('turns a key press into keys Windows can hold, and refuses keys that need no Ctrl or Alt', () => {
        expect(preferences.shortcutFromKeys({ code: 'Space', key: ' ', ctrlKey: true, shiftKey: true })).toBe('CommandOrControl+Shift+Space');
        expect(preferences.shortcutFromKeys({ code: 'KeyK', key: 'k', altKey: true })).toBe('Alt+K');
        expect(preferences.shortcutFromKeys({ code: 'F9', key: 'F9', ctrlKey: true })).toBe('CommandOrControl+F9');
        expect(preferences.shortcutFromKeys({ code: 'KeyK', key: 'k', shiftKey: true })).toBeNull();
        expect(preferences.shortcutFromKeys({ code: 'Enter', key: 'Enter', ctrlKey: true })).toBeNull();
        expect(preferences.validShortcut('CommandOrControl+Shift+Space')).toBe(true);
        expect(preferences.validShortcut('Shift+Shift+K')).toBe(false);
    });
});

describe('a message when the team needs a yes', () => {
    const question = (id, extra = {}) => ({ proposalId: id, title: 'Is this reply good?', text: 'Hi Sam, yes. One code each?', agentName: 'Writer', ...extra });
    const setup = ({ quiet = false, locked = false, sounds = false, supported = true } = {}) => {
        const shown = [];
        const handles = [];
        const notify = jest.fn((options, handlers) => {
            if (!supported) return null;
            const handle = { close: jest.fn(), options, handlers };
            shown.push(options);
            handles.push(handle);
            return handle;
        });
        const openPopup = jest.fn();
        const closePopup = jest.fn();
        const answer = jest.fn(async () => ({ outcome: 'ok' }));
        const alerts = createAlerts({
            notify, openPopup, closePopup, answer, locked: () => locked,
            prefs: () => ({ sounds, quiet: { on: quiet, from: '00:00', to: '23:59' } }), now: () => new Date(2026, 11, 21, 12, 0),
        });
        return { alerts, notify, shown, handles, openPopup, closePopup, answer };
    };

    it('names what Yes does by the question\'s kind, with "Yes, do it" for a kind it does not know', () => {
        const s = setup();
        s.alerts.questionsChanged([{ ...question('p1'), yesKind: 'comment' }]);
        expect(s.shown[0].actions[0].text).toBe('Yes, post the comment');
        s.alerts.questionsChanged([{ ...question('p2'), yesKind: 'constructor' }]);
        expect(s.shown.at(-1).actions[0].text).toBe('Yes, do it');
    });

    it('shows the question with Yes, Change it and No, and answers from the buttons', async () => {
        const s = setup();
        s.alerts.questionsChanged([question('p1')]);
        expect(s.shown[0]).toMatchObject({ title: 'Is this reply good?', body: 'From Writer\nHi Sam, yes. One code each?', silent: true });
        expect(s.shown[0].actions.map((a) => a.text)).toEqual([strings.needs.yesBy.other, strings.alerts.change, strings.alerts.no]);
        await s.handles[0].handlers.action(0);
        expect(s.answer).toHaveBeenCalledWith('p1', true);
        s.handles[0].handlers.action(1);
        expect(s.openPopup).toHaveBeenCalledWith(question('p1'));
        await s.handles[0].handlers.action(2);
        expect(s.answer).toHaveBeenCalledWith('p1', false);
        s.alerts.questionsChanged([question('p1')]);
        expect(s.notify).toHaveBeenCalledTimes(1);
    });

    it('opens the question again when an answer from a message did not get through', async () => {
        const s = setup();
        s.alerts.questionsChanged([question('p1')]);
        const press = (index) => s.handles[0].handlers.action(index);
        for (const outcome of ['ok', 'taken', 'gone']) {
            s.answer.mockResolvedValueOnce({ outcome });
            await press(0);
        }
        expect(s.openPopup).not.toHaveBeenCalled();
        s.answer.mockResolvedValueOnce({ outcome: 'refused' });
        await press(0);
        s.answer.mockRejectedValueOnce(new Error('no network'));
        await press(2);
        expect(s.openPopup.mock.calls).toEqual([[question('p1'), { failed: 'refused' }], [question('p1'), { failed: 'failed' }]]);
    });

    it('closes the message and the small window everywhere once the question is answered anywhere', () => {
        const s = setup();
        s.alerts.questionsChanged([question('p1')]);
        s.alerts.questionsChanged([]);
        expect(s.handles[0].close).toHaveBeenCalled();
        expect(s.closePopup).toHaveBeenCalledWith('p1');
    });

    it('stays silent with nothing popping up in quiet hours', () => {
        const s = setup({ quiet: true });
        expect(s.alerts.questionsChanged([question('p1')])).toEqual({ shown: 0, quiet: true });
        expect(s.notify).not.toHaveBeenCalled();
        expect(s.openPopup).not.toHaveBeenCalled();
    });

    it('shows no client text on the lock screen', () => {
        const s = setup({ locked: true });
        s.alerts.questionsChanged([question('p1')]);
        expect(s.shown[0]).toEqual({ title: strings.alerts.lockedTitle, body: strings.alerts.lockedBody, silent: true, actions: [] });
        expect(JSON.stringify(s.shown)).not.toMatch(/Sam|Writer|reply good/);
        s.handles[0].handlers.action(0);
        expect(s.answer).not.toHaveBeenCalled();
    });

    it('plays a sound only when sounds are on', () => {
        const s = setup({ sounds: true });
        s.alerts.questionsChanged([question('p1')]);
        expect(s.shown[0].silent).toBe(false);
    });

    it('opens the small window with the same answers where Windows shows no message', () => {
        const s = setup({ supported: false });
        s.alerts.questionsChanged([question('p1')]);
        expect(s.openPopup).toHaveBeenCalledWith(question('p1'));
    });

    it('sums up several new questions in one message', () => {
        const s = setup();
        s.alerts.questionsChanged([question('p1'), question('p2'), question('p3')]);
        expect(s.shown).toEqual([{ title: '3 things need your approval', body: strings.alerts.manyBody, silent: true }]);
    });
});

describe('the small windows sit by the clock', () => {
    it('opens above the tray icon when the taskbar is at the bottom and stays on the screen', () => {
        const work = { x: 0, y: 0, width: 1920, height: 1040 };
        expect(trayPosition({ x: 1800, y: 1045, width: 24, height: 30 }, work, SIZES.tray)).toEqual({ x: 1512, y: 412 });
        expect(trayPosition({ x: 1800, y: 0, width: 24, height: 30 }, { ...work, y: 40 }, SIZES.tray)).toEqual({ x: 1512, y: 40 + 8 });
        expect(popupPosition(work, SIZES.popup, 1)).toEqual({ x: 1920 - 440 - 16, y: 1040 - 364 * 2 - 8 });
    });

    it('puts the next question in the lowest free place, so it never covers one that is open', () => {
        const workArea = { x: 0, y: 0, width: 1920, height: 1400 };
        const places = {};
        class BrowserWindow extends EventEmitter {
            constructor() {
                super();
                this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: () => {}, isLoading: () => false });
            }

            loadFile(page, { query }) {
                this.id = query.proposalId;
                return Promise.resolve();
            }

            setPosition(x, y) { places[this.id] = y; }

            isDestroyed() { return Boolean(this.closed); }

            close() {
                this.closed = true;
                this.emit('closed');
            }

            show() {}

            focus() {}
        }
        const small = createSmallWindows({ BrowserWindow, screen: { getPrimaryDisplay: () => ({ workArea }) }, page: 'small.html' });
        ['p1', 'p2'].forEach((proposalId) => small.openPopup({ proposalId }));
        small.closePopup('p1');
        ['p3', 'p4'].forEach((proposalId) => small.openPopup({ proposalId }));
        const [first, second, third] = [0, 1, 2].map((place) => popupPosition(workArea, SIZES.popup, place).y);
        expect(places).toEqual({ p1: first, p2: second, p3: first, p4: third });
    });
});

describe('first start remembers how far the person got', () => {
    const ready = { phase: 'connected', claude: { phase: 'ready' }, folder: { ok: true }, folderChosen: true };

    it('counts the three things and names the next one, from what the app kept', () => {
        expect(Setup.connectProgress({ phase: 'signedOut', claude: { phase: 'signedOut' }, folder: { ok: true } })).toMatchObject({ done: 0, key: 'connectProgress.three', next: 'alianhub' });
        expect(Setup.connectProgress({ ...ready, claude: { phase: 'signedOut' }, folderChosen: false })).toMatchObject({ done: 1, key: 'connectProgress.two', next: 'claude' });
        expect(Setup.connectProgress({ ...ready, folderChosen: false })).toMatchObject({ done: 2, key: 'connectProgress.one', next: 'folder' });
        expect(Setup.connectProgress(ready)).toMatchObject({ done: 3, key: 'connectProgress.none', next: null });
    });

    it('goes from asleep to awake to the three things', () => {
        expect(Setup.welcomeOf('asleep')).toMatchObject({ title: 'welcome.asleepTitle', next: 'awake' });
        expect(Setup.welcomeOf('awake')).toMatchObject({ title: 'welcome.awakeTitle', next: 'connect' });
    });

    it('goes on at the kept step, and a computer that was connected before skips the first two', () => {
        expect(preferences.setupStepOf({ setupStep: 'awake' })).toBe('awake');
        expect(preferences.setupStepOf({ setupStep: 'nonsense' })).toBe('asleep');
        expect(preferences.setupStepOf({ workspace: 'https://hub.example.com' })).toBe('connect');
        expect(preferences.setupStepOf({ setupDone: true, setupStep: 'awake' })).toBe('done');
    });
});

describe('what wakes them up', () => {
    it('has task, @mention and message on, and email, a set time and a meeting as later', () => {
        expect(Pages.WAKE_UPS.filter((w) => w.on).map((w) => w.key)).toEqual(['task', 'mention', 'message']);
        expect(Pages.WAKE_UPS.filter((w) => !w.on).map((w) => w.key)).toEqual(['email', 'time', 'meeting']);
        Pages.WAKE_UPS.forEach((w) => expect(typeof strings.wakeUps.rows[w.key].title).toBe('string'));
    });
});
