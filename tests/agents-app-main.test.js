/* AlianHub Agents: what the main process does when the app starts, signs in and out, talks, updates and quits. */
const fs = require('fs');
const path = require('path');
const { HUB, COMPUTER, CHECKER, JOB, TALK, START, ok, waitingJob, createHub, startApp, later, closeApps } = require('./support/agentsMain');

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const REGISTER = /POST \/api\/v2\/agents\/computers$/;
const SIGN_OF_LIFE = /\/alive$/;
const TALK_ENDS = new RegExp(`/runs/${TALK}/state$`);
const JOB_ENDS = new RegExp(`/runs/${JOB}/state$`);

const failed = { status: 503, body: null };
const secondsOf = (requests) => requests.map(({ at }) => (at - START.getTime()) / SECOND);
const registrationFails = (times) => {
    let left = times;
    return ({ path: at }) => {
        if (!REGISTER.test(`POST ${at}`) || !left) return undefined;
        left -= 1;
        return failed;
    };
};

const talkToChecker = async (app) => {
    app.call('agents:talk-send', { to: CHECKER, text: 'Is the list ready?', name: 'Checker' });
    await later(SECOND);
    return app.programs[app.programs.length - 1];
};

const tryOut = async (app) => {
    app.call('agents:try-out');
    await later(SECOND);
    return app.programs[app.programs.length - 1];
};

afterEach(closeApps);

describe('starting', () => {
    it('stays paused after a restart until the person carries on', async () => {
        const app = await startApp({ settings: { paused: true }, hub: createHub({ runs: [waitingJob()] }) });
        await later(5 * MINUTE);
        expect(app.state().jobs.paused).toBe(true);
        expect(app.programs).toHaveLength(0);

        app.call('agents:carry-on');
        await later(5 * SECOND);
        expect(app.state().jobs.paused).toBe(false);
        expect(app.programs).toHaveLength(1);
    });

    it('does all a normal start does once AlianHub can be reached', async () => {
        const hub = createHub({ before: () => null });
        const app = await startApp({ hub });
        expect(app.state()).toMatchObject({ phase: 'connected', agents: { phase: 'idle' } });
        expect(app.sockets).toHaveLength(0);

        await later(10 * SECOND);
        hub.before = () => undefined;
        await later(MINUTE);
        expect(app.sockets).toHaveLength(1);
        expect(app.state()).toMatchObject({ phase: 'connected', error: null, agents: { phase: 'ok' }, teams: { phase: 'ok' }, questions: { phase: 'ok' } });
    });

    it('tries again less and less often to add this computer, until AlianHub takes it', async () => {
        const hub = createHub({ before: registrationFails(5) });
        const app = await startApp({ hub });
        await later(30 * MINUTE);
        expect(secondsOf(hub.asked(REGISTER))).toEqual([0, 5, 20, 50, 110, 170]);
        expect(app.state().agents.phase).toBe('ok');
    });

    it('leaves a running job and a talk alone while it tries again', async () => {
        const hub = createHub({ runs: [waitingJob()], before: registrationFails(3) });
        const app = await startApp({ hub });
        await talkToChecker(app);
        expect(app.running()).toHaveLength(2);
        await later(5 * MINUTE);
        expect(hub.asked(REGISTER)).toHaveLength(4);
        expect(app.programs).toHaveLength(2);
        expect(app.running()).toHaveLength(2);
    });

    it('leaves the entry in Windows\' list of startup apps as it is', async () => {
        const app = await startApp({ packaged: true });
        expect(app.loginWrites).toEqual([]);
        expect(app.state().startWithWindows).toBe(true);
    });

    it('shows that Windows was told not to start the app, and does not undo it', async () => {
        const app = await startApp({ packaged: true, loginItem: { openAtLogin: true, executableWillLaunchAtLogin: false } });
        expect(app.loginWrites).toEqual([]);
        expect(app.state().startWithWindows).toBe(false);

        app.call('agents:set-start-with-windows', true);
        expect(app.loginWrites).toEqual([{ openAtLogin: true, args: ['--hidden'] }]);
        expect(app.state().startWithWindows).toBe(true);
    });

    it('writes the startup entry when it is missing, or still there though the person turned it off', async () => {
        const missing = await startApp({ packaged: true, loginItem: { openAtLogin: false, executableWillLaunchAtLogin: false } });
        expect(missing.loginWrites).toEqual([{ openAtLogin: true, args: ['--hidden'] }]);
        closeApps();

        const leftOver = await startApp({ packaged: true, settings: { startWithWindows: false } });
        expect(leftOver.loginWrites).toEqual([{ openAtLogin: false, args: ['--hidden'] }]);
        expect(leftOver.state().startWithWindows).toBe(false);
    });

    it('starts Windows\' own tools by their full path', async () => {
        const app = await startApp({ packaged: true });
        const program = await tryOut(app);
        await app.call('agents:try-out-stop');
        expect(program.running).toBe(false);
        expect([...new Set(app.tools.map((file) => path.win32.basename(file)))].sort()).toEqual(['powershell.exe', 'taskkill.exe', 'where.exe']);
        app.tools.forEach((file) => expect(path.win32.dirname(file)).toMatch(/^[A-Z]:\\.+\\System32/i));
    });

    it('gives no page any of the permissions a page can ask for', async () => {
        const app = await startApp();
        const answers = ['media', 'geolocation', 'notifications', 'openExternal'].map((kind) => {
            const asked = jest.fn();
            app.onPermission({}, kind, asked);
            return [...asked.mock.calls[0], app.hasPermission({}, kind)];
        });
        expect(answers).toEqual(Array(4).fill([false, false]));
    });
});

describe('signing in', () => {
    const SIGN_IN = /POST \/api\/v1\/auth\/loginAuthTracker$/;
    const signedOut = { signedIn: false, settings: { workspace: null, computerId: null } };

    const signIn = async (app, address = HUB) => {
        await app.call('agents:connect', address);
        const page = app.opened[app.opened.length - 1];
        const [, state] = /state=([^&]+)/.exec(page) || [];
        app.openLink(`alianhub-agents://authorize?code=c1&client_id=u1&state=${state}`);
        await later(SECOND);
        return page;
    };

    it('adds this computer on the second try, and says meanwhile that it keeps trying', async () => {
        const hub = createHub({ before: registrationFails(1) });
        const app = await startApp({ ...signedOut, hub });
        await signIn(app);
        expect(app.state()).toMatchObject({ phase: 'registering', error: { key: 'errors.registerFailed' } });

        await later(5 * SECOND);
        expect(app.state()).toMatchObject({ phase: 'connected', error: null, agents: { phase: 'ok' } });
        expect(app.saved('settings.json').computerId).toBe(COMPUTER);
        expect(app.sockets).toHaveLength(1);
        expect(hub.asked(SIGN_OF_LIFE)).toHaveLength(1);
    });

    it('stops trying when the person cancels, and signs out', async () => {
        const hub = createHub({ before: registrationFails(Infinity) });
        const app = await startApp({ ...signedOut, hub });
        await signIn(app);
        await app.call('agents:cancel-sign-in');
        expect(app.state()).toMatchObject({ phase: 'signedOut', error: null });
        expect(app.saved('session.bin')).toBeNull();
        expect(hub.asked(/\/logout$/)).toHaveLength(1);

        const before = hub.asked(REGISTER).length;
        await later(10 * MINUTE);
        expect(hub.asked(REGISTER)).toHaveLength(before);
    });

    it('takes no notice of a Cancel that comes when this computer is already added', async () => {
        const app = await startApp();
        await app.call('agents:cancel-sign-in');
        expect(app.state().phase).toBe('connected');
    });

    it('stays signed out when the person cancels while AlianHub checks the sign-in', async () => {
        let answer;
        const hub = createHub({ before: (request) => (SIGN_IN.test(`POST ${request.path}`) ? new Promise((resolve) => { answer = resolve; }) : undefined) });
        const app = await startApp({ ...signedOut, hub });
        await signIn(app);
        await app.call('agents:cancel-sign-in');
        answer(undefined);
        await later(MINUTE);
        expect(app.state().phase).toBe('signedOut');
        expect(app.saved('session.bin')).toBeNull();
        expect(hub.asked(REGISTER)).toHaveLength(0);
    });

    it('signs in at the address that answered, not at the one that led there', async () => {
        const hub = createHub({ before: ({ path: at }) => (/handshake$/.test(at) ? { ...ok({ app: 'alianhub', name: 'Acme', version: '15.5.0', agentsApp: { minAppVersion: '0.1.0' } }), url: `https://www.example.com/hub${at}` } : undefined) });
        const app = await startApp({ ...signedOut, hub });
        const page = await signIn(app, 'example.com');
        expect(page).toMatch(/^https:\/\/www\.example\.com\/hub\/#\//);
        expect(app.saved('settings.json').workspace).toBe('https://www.example.com/hub');
        expect(app.state().phase).toBe('connected');
        const [first, ...rest] = hub.requests.map(({ base }) => base);
        expect(first).toBe('https://example.com');
        expect([...new Set(rest)]).toEqual(['https://www.example.com/hub']);
    });

    it('does not connect to another address while the person is signed in', async () => {
        const hub = createHub({ runs: [waitingJob()] });
        const app = await startApp({ hub });
        await later(SECOND);
        await app.call('agents:connect', 'https://other.example.com');
        expect(app.state()).toMatchObject({ phase: 'connected', workspace: HUB });
        expect(hub.asked(/handshake$/)).toHaveLength(0);
        expect(app.running()).toHaveLength(1);
    });

    it('never sends another AlianHub what the last one did not get', async () => {
        const files = {
            'job.json': JSON.stringify({ runId: JOB, finished: { state: 'done', result: 'The list of clients' } }),
            'talk-ends.json': JSON.stringify([{ runId: TALK, cid: COMPUTER, body: { state: 'done', result: 'The list of clients' } }]),
        };
        const again = await startApp({ signedIn: false, files });
        await signIn(again, HUB);
        await later(MINUTE);
        expect(again.hub.asked(/\/state$/).map(({ body }) => body.result)).toEqual(['The list of clients', 'The list of clients']);
        closeApps();

        const other = await startApp({ signedIn: false, files });
        await signIn(other, 'https://other.example.com');
        await later(MINUTE);
        expect(other.state().phase).toBe('connected');
        expect(other.hub.asked(/\/state$/)).toHaveLength(0);
    });
});

describe('signing out', () => {
    it('ends the tries to add this computer', async () => {
        const hub = createHub({ before: registrationFails(Infinity) });
        const app = await startApp({ hub });
        await app.call('agents:sign-out');
        const before = hub.requests.length;
        await later(10 * MINUTE);
        expect(app.state()).toMatchObject({ phase: 'signedOut', error: null });
        expect(hub.requests).toHaveLength(before);
    });

    it.each([
        ['that this computer is added', REGISTER, undefined],
        ['that this computer was removed', SIGN_OF_LIFE, { status: 410, body: null }],
    ])('is not undone by the late answer %s', async (what, call, answer) => {
        const late = [];
        const hub = createHub({ before: ({ path: at }) => (call.test(`POST ${at}`) ? new Promise((resolve) => { late.push(resolve); }) : undefined) });
        const app = await startApp({ hub });
        expect(late).toHaveLength(1);
        await app.call('agents:sign-out');
        late[0](answer);
        await later(MINUTE);
        expect(app.state()).toMatchObject({ phase: 'signedOut', error: null });
        expect(app.saved('settings.json').computerId).toBeNull();
    });

    it('leaves no words of a talk here when the person has the records deleted', async () => {
        const hub = createHub();
        const app = await startApp({ hub });
        hub.before = ({ path: at }) => (TALK_ENDS.test(at) ? failed : undefined);
        (await talkToChecker(app)).answer('Yes, since this morning.');
        await later(SECOND);
        expect(app.saved('talk-ends.json')[0].body.result).toBe('Yes, since this morning.');
        await app.call('agents:sign-out', true);
        expect(app.saved('talk-ends.json')).toEqual([{ runId: TALK, cid: COMPUTER, body: { state: 'failed', reason: expect.any(String) } }]);
    });

    it.each([[false, 'done'], [true, 'failed']])('keeps an answer AlianHub does not have yet, unless the person has the records deleted (%s)', async (deleteRecords, state) => {
        const hub = createHub({ runs: [waitingJob()] });
        hub.before = ({ path: at, body }) => (JOB_ENDS.test(at) && body.state === 'done' ? failed : undefined);
        const app = await startApp({ hub });
        await later(5 * SECOND);
        app.programs[0].answer('The plan for the week');
        await later(SECOND);
        expect(app.saved('job.json').finished).toEqual({ state: 'done', result: 'The plan for the week' });

        await app.call('agents:sign-out', deleteRecords);
        expect(app.saved('job.json').finished.state).toBe(state);
        expect(fs.readFileSync(app.file('job.json'), 'utf8').includes('The plan for the week')).toBe(!deleteRecords);
    });
});

describe('a talk with one agent', () => {
    it('ends in AlianHub with the next sign of life when its end did not arrive', async () => {
        const hub = createHub();
        const app = await startApp({ hub });
        hub.before = ({ path: at }) => (TALK_ENDS.test(at) ? failed : undefined);
        (await talkToChecker(app)).answer('Yes, since this morning.');
        await later(SECOND);
        expect(hub.asked(TALK_ENDS)).toHaveLength(1);

        hub.before = () => undefined;
        await later(MINUTE);
        expect(hub.asked(TALK_ENDS).map(({ body }) => body)).toEqual(Array(2).fill({ computerId: COMPUTER, state: 'done', result: 'Yes, since this morning.' }));
    });

    it('ends in AlianHub after a start when the app closed in the middle of it', async () => {
        const first = await startApp();
        await talkToChecker(first);
        first.crash();

        const hub = createHub();
        await startApp({ hub, folder: first.folder });
        await later(SECOND);
        expect(hub.asked(TALK_ENDS).map(({ body }) => body.state)).toEqual(['failed']);
    });

    it('ends when the person writes "Pause", and so does the try-out', async () => {
        const app = await startApp();
        await tryOut(app);
        await talkToChecker(app);
        expect(app.running()).toHaveLength(2);

        app.call('agents:talk-send', { to: 'lead', text: 'Pause' });
        await later(SECOND);
        expect(app.state().jobs.paused).toBe(true);
        expect(app.running()).toHaveLength(0);
    });
});

describe('a job of an agent that is switched off on this computer', () => {
    it('waits without holding up the others, and goes on once the agent is switched on', async () => {
        const OTHER_JOB = '6f00000000000000000000ab';
        const writer = { _id: waitingJob().agentId, name: 'Writer', on: false };
        const hub = createHub({ runs: [waitingJob({ status: 'running', computerId: COMPUTER }), waitingJob({ _id: OTHER_JOB, agentId: CHECKER, agentName: 'Checker' })], agents: [writer] });
        const app = await startApp({ hub });
        await later(5 * SECOND);
        expect(app.state().jobs.runId).toBe(OTHER_JOB);
        app.programs[0].answer('Checked.');
        await later(5 * SECOND);
        expect(app.programs).toHaveLength(1);

        writer.on = true;
        app.note('agents.changed');
        await later(5 * SECOND);
        expect(app.programs).toHaveLength(2);
        expect(app.state().jobs.runId).toBe(JOB);
    });
});

describe('a downloaded update', () => {
    it.each([['a talk', talkToChecker], ['the try-out', tryOut]])('waits for the end of %s', async (what, begin) => {
        const app = await startApp({ packaged: true });
        const program = await begin(app);
        app.updateArrives();
        await later(MINUTE);
        expect(app.installs).toBe(0);
        expect(program.running).toBe(true);

        program.answer('Done.');
        await later(SECOND);
        expect(app.installs).toBe(1);
    });
});

describe('quitting', () => {
    it('ends every Claude program first', async () => {
        const app = await startApp({ hub: createHub({ runs: [waitingJob()] }) });
        await tryOut(app);
        await talkToChecker(app);
        expect(app.running()).toHaveLength(3);
        app.quit();
        await later(SECOND);
        expect(app.quitAt).not.toBeNull();
        expect(app.running()).toHaveLength(0);
    });

    it('waits until AlianHub knows that the talk has ended', async () => {
        const hub = createHub();
        const app = await startApp({ hub });
        await talkToChecker(app);
        hub.before = ({ path: at }) => (TALK_ENDS.test(at) ? new Promise((resolve) => { setTimeout(resolve, SECOND); }) : undefined);
        const asked = Date.now();
        app.quit();
        await later(5 * SECOND);
        expect(app.quitAt - asked).toBe(SECOND);
        expect(app.saved('talk-ends.json')).toBeNull();
    });

    it('closes after three seconds when AlianHub does not answer, and keeps the end of the talk', async () => {
        const hub = createHub();
        const app = await startApp({ hub });
        await talkToChecker(app);
        hub.before = () => new Promise(() => {});
        const asked = Date.now();
        app.quit();
        await later(5 * SECOND);
        expect(app.quitAt - asked).toBe(3 * SECOND);
        expect(app.saved('talk-ends.json')).toEqual([expect.objectContaining({ runId: TALK, body: expect.objectContaining({ state: 'failed' }) })]);
    });
});

describe('opening a file a job made', () => {
    it('opens documents, pictures, text and tables, and shows every other kind in its folder', async () => {
        const app = await startApp();
        const made = ['Offer.docx', 'offer.PDF', 'chart.png', 'notes.md', 'prices.csv', 'prices.xlsx', 'page.html', 'picture.svg', 'macro.xlsm', 'tool.py', 'start.ps1', 'shop.settingcontent-ms', 'data', 'pack.zip'];
        const root = fs.mkdtempSync(path.join(app.folder, 'job-'));
        made.forEach((name) => fs.writeFileSync(path.join(root, name), ''));
        const job = { runId: JOB, state: 'done', endedAt: Date.now(), root, folder: root, made, changed: [] };
        fs.mkdirSync(app.file('recordings'), { recursive: true });
        fs.writeFileSync(path.join(app.file('recordings'), `${JOB}.json`), JSON.stringify(job));

        for (const name of made) expect(await app.call('agents:open-file', JOB, name)).toEqual({ ok: true });
        expect(app.opened.map((file) => path.basename(file))).toEqual(made.slice(0, 6));
        expect(app.shown.map((file) => path.basename(file))).toEqual(made.slice(6));
    });
});
