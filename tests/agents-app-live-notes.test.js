/* AlianHub Agents: the owner's own notes over the server's socket, and the job calls the app makes. */
const { EventEmitter } = require('events');
const { createLiveNotes } = require('../agents-app/main/helpers/liveNotes');
const { createApi } = require('../agents-app/main/helpers/api');

const COMPANY = '6f00000000000000000000c1';
const USER = '6f00000000000000000000u1'.replace('u', 'a');
const LOCAL = 'http://localhost:4000';

const fakeIo = () => {
    const made = [];
    const io = jest.fn((url, options) => {
        const socket = new EventEmitter();
        socket.id = 'sock-1';
        socket.connected = false;
        socket.active = false;
        socket.emitted = [];
        const emit = socket.emit.bind(socket);
        socket.emit = (event, payload) => { socket.emitted.push({ event, payload }); return true; };
        socket.fire = (event, payload) => emit(event, payload);
        socket.connect = jest.fn();
        socket.disconnect = jest.fn();
        made.push({ url, options, socket });
        return socket;
    });
    return { io, made };
};

const setup = (overrides = {}) => {
    const { io, made } = fakeIo();
    const notes = [];
    const timers = { setTimeout: jest.fn((fn) => { timers.pending = fn; return 1; }), clearTimeout: jest.fn() };
    const live = createLiveNotes({
        io, workspace: () => LOCAL, identity: () => ({ companyId: COMPANY, userId: USER }), token: () => 'access-value',
        refresh: jest.fn(async () => ({ ok: true })), onNote: (kind, payload) => notes.push({ kind, payload }), timers, ...overrides,
    });
    return { live, made, notes, timers };
};

describe('live notes', () => {
    it('connects to the person\'s own namespace with the token in the handshake, never in the address', () => {
        const { live, made } = setup();
        expect(live.connect()).toBe(true);
        const { url, options } = made[0];
        expect(url).toBe(`${LOCAL}/userid_${COMPANY}_${USER}`);
        expect(url).not.toContain('access-value');
        const auth = jest.fn();
        options.auth(auth);
        expect(auth).toHaveBeenCalledWith({ token: 'access-value' });
    });

    it('joins the company room the owner\'s notes go to, once connected', () => {
        const { live, made, notes } = setup();
        live.connect();
        made[0].socket.fire('connect');
        expect(made[0].socket.emitted).toEqual([{ event: 'joinCompaniesRoom', payload: { roomName: `selected_companies_${COMPANY}**sock-1`, socketId: 'sock-1' } }]);
        expect(notes).toEqual([{ kind: 'connected', payload: {} }]);
    });

    it('passes on run.waiting, run.stop and computer.removed, as their own events or inside agentsChanged', () => {
        const { live, made, notes } = setup();
        live.connect();
        const { socket } = made[0];
        socket.fire('run.waiting', { runId: 'r1' });
        socket.fire('agentsChanged', { kind: 'run.stop', runId: 'r2' });
        socket.fire('agentsChanged', { kind: 'computer.removed', computerId: 'pc1' });
        socket.fire('agentsChanged', { kind: 'computer', computerId: 'pc1' });
        socket.fire('agentsChanged', { kind: 'run' });
        expect(notes.map((n) => n.kind)).toEqual(['run.waiting', 'run.stop', 'computer.removed', 'computer']);
        expect(notes[1].payload.runId).toBe('r2');
    });

    it('gets a fresh token and tries again when the server turns the socket away', async () => {
        const refresh = jest.fn(async () => ({ ok: true }));
        const { live, made, timers } = setup({ refresh });
        live.connect();
        made[0].socket.fire('connect_error', new Error('Authentication error: Session has ended'));
        await new Promise((r) => setImmediate(r));
        expect(refresh).toHaveBeenCalled();
        timers.pending();
        expect(made[0].socket.connect).toHaveBeenCalled();
    });

    it('does not connect without a person, and lets go on sign-out', () => {
        const none = setup({ identity: () => ({ companyId: null, userId: null }) });
        expect(none.live.connect()).toBe(false);
        expect(none.made).toHaveLength(0);
        const { live, made } = setup();
        live.connect();
        live.disconnect();
        expect(made[0].socket.disconnect).toHaveBeenCalled();
        expect(live.connected()).toBe(false);
    });
});

describe('job calls', () => {
    const jwtFor = (payload) => `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;
    const secrets = { accessToken: () => jwtFor({ uid: USER, aud: COMPANY }), refreshToken: () => 'r', userId: () => USER, setSession: () => ({ persisted: true }) };
    const reply = (status, body) => ({ status, ok: status < 300, json: async () => body });
    const apiWith = (handler) => {
        const fetchImpl = jest.fn(async (url, options) => handler(url.replace(LOCAL, ''), options));
        return { api: createApi({ fetchImpl, secrets, workspace: () => LOCAL }), fetchImpl };
    };

    it('takes a job, and tells a lost race apart', async () => {
        const { api, fetchImpl } = apiWith((url) => (url.endsWith('/r1/take') ? reply(200, { status: true, data: { run: { _id: 'r1' } } }) : reply(409, { status: false, data: { takenBy: 'Laptop' } })));
        expect(await api.takeRun('r1', 'pc1')).toEqual({ outcome: 'ok', code: null, run: { _id: 'r1' }, takenBy: null });
        expect(await api.takeRun('r2', 'pc1')).toEqual({ outcome: 'taken', code: null, run: null, takenBy: 'Laptop' });
        const [, options] = fetchImpl.mock.calls[0];
        expect(options.method).toBe('POST');
        expect(JSON.parse(options.body)).toEqual({ computerId: 'pc1' });
        expect(options.headers.companyid).toBe(COMPANY);
    });

    it('lists the waiting jobs for this PC', async () => {
        const { api, fetchImpl } = apiWith(() => reply(200, { status: true, data: { runs: [{ _id: 'r1', status: 'queued' }] } }));
        expect(await api.waitingRuns('pc 1')).toEqual({ outcome: 'ok', held: null, runs: [{ _id: 'r1', status: 'queued' }] });
        expect(fetchImpl.mock.calls[0][0]).toBe(`${LOCAL}/api/v2/agents/runs/waiting?computerId=pc%201`);
    });

    it('gets the lead\'s pass and where to use it', async () => {
        const { api } = apiWith(() => reply(200, { status: true, data: { passes: [{ agentId: 'a1', role: 'lead', token: 'ahp_x' }], mcpUrl: `${LOCAL}/mcp?companyId=${COMPANY}` } }));
        const got = await api.getPasses('r1', 'pc1');
        expect(got.lead.token).toBe('ahp_x');
        expect(got.mcpUrl).toBe(`${LOCAL}/mcp?companyId=${COMPANY}`);
    });

    it('reports a state with only what was given', async () => {
        const { api, fetchImpl } = apiWith(() => reply(200, { status: true, data: {} }));
        await api.reportState('r1', 'pc1', { state: 'resting', reason: 'plan_limit', resumeAt: 1800000000000 });
        await api.reportState('r1', 'pc1', { state: 'done', result: 'Answer' });
        expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ computerId: 'pc1', state: 'resting', reason: 'plan_limit', resumeAt: new Date(1800000000000).toISOString() });
        expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ computerId: 'pc1', state: 'done', result: 'Answer' });
    });

    it('renames this PC', async () => {
        const { api, fetchImpl } = apiWith(() => reply(200, { status: true, data: { computer: { _id: 'pc1', name: 'Sam’s laptop' } } }));
        expect(await api.renameComputer('pc1', 'Sam’s laptop')).toEqual({ outcome: 'ok', name: 'Sam’s laptop' });
        expect(fetchImpl.mock.calls[0][1].method).toBe('PATCH');
        expect(fetchImpl.mock.calls[0][0]).toBe(`${LOCAL}/api/v2/agents/computers/pc1`);
    });

    it('knows who is signed in for the socket', () => {
        const { api } = apiWith(() => reply(200, {}));
        expect(api.identity()).toEqual({ companyId: COMPANY, userId: USER });
    });
});
