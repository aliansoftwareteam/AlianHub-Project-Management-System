const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
const mockRoles = {};
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: async (companyId, uid) => mockRoles[`${companyId}:${uid}`],
    isPrivileged: (role) => role === 1 || role === 2,
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { dbCollections } = require('../Config/collections');
const { agentComputersSchema } = require('../utils/mongo-handler/createSchema');
const { removeCache } = require('../utils/commonFunctions');
const socketEmitter = require('../event/socketEventEmitter');
const computers = require('../Modules/Agents/computers');
const ctrl = require('../Modules/Agents/computersController');
const { decidedByPerson } = require('../Modules/Agents/personDecides');

const CID = '6f00000000000000000000c1';
const OTHER_CID = '6f00000000000000000000c2';
const OWNER = '6f0000000000000000000001';
const ADMIN = '6f0000000000000000000002';
const ANNA = '6f0000000000000000000003';
const MIA = '6f0000000000000000000004';
const SESSION = '6f0000000000000000005e01';
const INSTALL = 'install-aaaaaaaaaaaaaaaa';

Object.assign(mockRoles, { [`${CID}:${OWNER}`]: 1, [`${CID}:${ADMIN}`]: 2, [`${CID}:${ANNA}`]: 3, [`${CID}:${MIA}`]: 3 });
mockDb.uniqueFromSchema(SCHEMA_TYPE.AGENT_COMPUTERS, agentComputersSchema);

const res = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.send = (b) => { r.body = b; return r; }; r.json = r.send; return r; };
const req = (uid, over = {}) => ({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, uid, sessionId: SESSION, ...over });
const call = async (handler, request) => { const r = res(); await handler(request, r); return r; };
const register = (uid, body = {}, over = {}) => call(ctrl.registerComputer, req(uid, { body: { installId: INSTALL, name: 'ANNA-LAPTOP', appVersion: '0.1.0', ...body }, ...over }));
const rows = () => mockDb.store[SCHEMA_TYPE.AGENT_COMPUTERS] || [];
const sessions = () => mockDb.store[dbCollections.SESSIONS] || [];

beforeEach(() => {
    Object.keys(mockDb.store).forEach((type) => { mockDb.store[type] = []; });
    mockDb.calls.length = 0;
    jest.clearAllMocks();
});

describe('registering this PC', () => {
    it('adds the caller\'s PC under its name, with the session it signed in with', async () => {
        const r = await register(ANNA);
        expect(r.code).toBe(200);
        expect(r.body.data).toMatchObject({ created: true, computer: { name: 'ANNA-LAPTOP', appVersion: '0.1.0', online: true } });
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toMatchObject({ ownerId: ANNA, installId: INSTALL, sessionId: SESSION });
    });

    it('finds the same record again for the same install, and keeps its name', async () => {
        const first = await register(ANNA);
        const again = await register(ANNA, { name: 'Renamed by the app', appVersion: '0.2.0' });
        expect(again.body.data.created).toBe(false);
        expect(again.body.data.computer._id).toBe(first.body.data.computer._id);
        expect(again.body.data.computer).toMatchObject({ name: 'ANNA-LAPTOP', appVersion: '0.2.0' });
        expect(rows()).toHaveLength(1);
    });

    it('keeps two people\'s PCs apart even with the same install id', async () => {
        await register(ANNA);
        await register(MIA);
        expect(rows().map((row) => row.ownerId).sort()).toEqual([ANNA, MIA].sort());
    });

    it('refuses an install id that is not one the app makes', async () => {
        expect((await register(ANNA, { installId: 'short' })).code).toBe(400);
        expect((await register(ANNA, { installId: 'has spaces in it, sixteen+' })).code).toBe(400);
        expect(rows()).toHaveLength(0);
    });

    it('refuses a PC that was removed', async () => {
        const first = await register(ANNA);
        await call(ctrl.removeComputer, req(ANNA, { params: { id: first.body.data.computer._id } }));
        const again = await register(ANNA);
        expect(again.code).toBe(410);
        expect(rows()).toHaveLength(1);
    });

    it('tells only the owner\'s sockets', async () => {
        await register(ANNA);
        const sent = socketEmitter.emit.mock.calls.map(([, change]) => change);
        expect(sent).toEqual([expect.objectContaining({ module: 'agent', companyId: CID, data: expect.objectContaining({ kind: 'computer', userId: ANNA }) })]);
    });
});

describe('the list of PCs', () => {
    it('shows only the caller\'s own, without removed ones', async () => {
        const mine = await register(ANNA);
        await register(ANNA, { installId: 'install-bbbbbbbbbbbbbbbb', name: 'DESKTOP' });
        await register(MIA, { name: 'MIA-PC' });
        await call(ctrl.removeComputer, req(ANNA, { params: { id: mine.body.data.computer._id } }));
        const r = await call(ctrl.listComputers, req(ANNA));
        expect(r.body.data.computers.map((c) => c.name)).toEqual(['DESKTOP']);
        expect(r.body.data.serverTime).toBeInstanceOf(Date);
    });

    it('says a PC is on within 90 seconds of its last sign of life, and off after', async () => {
        const now = new Date('2026-12-21T10:00:00Z');
        await computers.register(CID, { ownerId: ANNA, installId: INSTALL, name: 'A', now });
        const at = (seconds) => computers.list(CID, { ownerId: ANNA, now: new Date(now.getTime() + seconds * 1000) });
        expect((await at(89))[0].online).toBe(true);
        expect((await at(90))[0].online).toBe(true);
        expect((await at(91))[0].online).toBe(false);
    });
});

describe('a sign of life', () => {
    it('moves lastSeenAt to the server\'s time and records the version', async () => {
        const start = new Date('2026-12-21T10:00:00Z');
        const { computer } = await computers.register(CID, { ownerId: ANNA, installId: INSTALL, name: 'A', now: start });
        const later = new Date(start.getTime() + 5 * 60 * 1000);
        const out = await computers.alive(CID, { ownerId: ANNA, id: computer._id, appVersion: '0.3.0', now: later });
        expect(out.computer).toMatchObject({ online: true, appVersion: '0.3.0' });
        expect(rows()[0].lastSeenAt).toEqual(later);
    });

    it('is refused for someone else\'s PC', async () => {
        const mine = await register(ANNA);
        const r = await call(ctrl.computerAlive, req(MIA, { params: { id: mine.body.data.computer._id } }));
        expect(r.code).toBe(404);
    });

    it('is refused with 410 once the PC is removed', async () => {
        const mine = await register(ANNA);
        const id = mine.body.data.computer._id;
        await call(ctrl.removeComputer, req(ADMIN, { params: { id } }));
        const r = await call(ctrl.computerAlive, req(ANNA, { params: { id } }));
        expect(r.code).toBe(410);
    });
});

describe('removing a PC', () => {
    const seedSession = () => mockDb.seed(dbCollections.SESSIONS, { _id: SESSION, userId: ANNA });

    it('lets the owner remove their own PC, ends the session it signed in with and clears its cache', async () => {
        seedSession();
        const mine = await register(ANNA);
        const r = await call(ctrl.removeComputer, req(ANNA, { params: { id: mine.body.data.computer._id } }));
        expect(r.code).toBe(200);
        expect(rows()[0]).toMatchObject({ removedBy: ANNA });
        expect(rows()[0].removedAt).toBeInstanceOf(Date);
        expect(sessions()).toHaveLength(0);
        expect(removeCache).toHaveBeenCalledWith(`session:${ANNA}:${SESSION}:`, true);
        const ended = mockDb.calls.find((c) => c.type === dbCollections.SESSIONS && c.method === 'deleteMany');
        expect(ended.companyId).toBe(dbCollections.GLOBAL);
    });

    it.each([['a workspace owner', OWNER], ['an admin', ADMIN]])('lets %s remove anyone\'s PC', async (label, uid) => {
        seedSession();
        const mine = await register(ANNA);
        const r = await call(ctrl.removeComputer, req(uid, { params: { id: mine.body.data.computer._id } }));
        expect(r.code).toBe(200);
        expect(rows()[0].removedBy).toBe(uid);
        expect(sessions()).toHaveLength(0);
    });

    it('is refused for another member, who learns nothing', async () => {
        seedSession();
        const mine = await register(ANNA);
        const r = await call(ctrl.removeComputer, req(MIA, { params: { id: mine.body.data.computer._id } }));
        expect(r.code).toBe(404);
        expect(rows()[0].removedAt).toBeUndefined();
        expect(sessions()).toHaveLength(1);
    });

    it('answers not found for a PC already removed', async () => {
        const mine = await register(ANNA);
        const id = mine.body.data.computer._id;
        await call(ctrl.removeComputer, req(ANNA, { params: { id } }));
        expect((await call(ctrl.removeComputer, req(ANNA, { params: { id } }))).code).toBe(404);
    });
});

describe('company scoping', () => {
    it('reads and writes only the company the verified header names', async () => {
        const mine = await register(ANNA);
        await call(ctrl.listComputers, req(ANNA));
        await call(ctrl.computerAlive, req(ANNA, { params: { id: mine.body.data.computer._id } }));
        await call(ctrl.removeComputer, req(ANNA, { params: { id: mine.body.data.computer._id } }));
        const tenants = new Set(mockDb.calls.filter((c) => c.type === SCHEMA_TYPE.AGENT_COMPUTERS).map((c) => c.companyId));
        expect([...tenants]).toEqual([CID]);
    });

    it('refuses a company outside the caller\'s token', async () => {
        const r = await register(ANNA, {}, { headers: { companyid: OTHER_CID } });
        expect(r.code).toBe(403);
        expect(rows()).toHaveLength(0);
    });
});

describe('who may call', () => {
    it('refuses an API token, so only the signed-in person registers a PC', async () => {
        const guard = decidedByPerson('agent.computer.register');
        const r = res();
        const next = jest.fn();
        await guard({ ...req(ANNA), apiToken: { _id: 't1' } }, r, next);
        expect(next).not.toHaveBeenCalled();
        expect(r.code).toBe(403);
    });
});
