const { create } = require('./fixtures/fakeMongo');

const mockDbs = {};
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, ...rest) => {
        const db = mockDbs[String(companyId)];
        return db ? db.crud(companyId, ...rest) : Promise.resolve(null);
    },
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/settings/securityPermissions/controller', () => ({ fetchRules: jest.fn(async () => []) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));

const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const helper = require('../socket/helper');
const { forgetVerdicts } = require('../socket/roomAccess');
const { relay, EVENT } = require('../socket/controller/epicSocket');

const C = '6f00000000000000000e0c01';
const OTHER_COMPANY = '6f00000000000000000e0c02';
const OWNER = '6f00000000000000000e0011';
const ON_IT = '6f00000000000000000e0013';
const NOT_ON_IT = '6f00000000000000000e0014';
const GUEST = '6f00000000000000000e0015';
const STRANGER = '6f00000000000000000e0017';
const EPIC = '6f00000000000000000e0e01';

const joined = [];
const seat = (companyId, uid, socketId, { inRoom = true } = {}) => {
    const emit = jest.fn();
    const toRoom = jest.fn();
    const roomName = `selected_companies_${companyId}**${socketId}`;
    const socket = { id: socketId, rooms: new Set(inRoom ? [roomName] : []), identity: { companyId, uid }, emit };
    helper.upsertRoom({ roomName, socketId, socket, namespace: { to: jest.fn(() => ({ emit: toRoom })) } });
    joined.push(roomName);
    return { emit, toRoom };
};

const change = (project, { type = 'update', companyId = C } = {}) => ({ type, module: 'epics', companyId, data: { _id: EPIC, ProjectID: String(project._id) } });

let sockets;
let projects;

beforeEach(() => {
    myCache.flushAll();
    forgetVerdicts();
    mockDbs[C] = create();
    mockDbs[OTHER_COMPANY] = create();
    [[OWNER, 1], [ON_IT, 3], [NOT_ON_IT, 3], [GUEST, 0]].forEach(([userId, roleType]) => {
        mockDbs[C].seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType, status: 2, isDelete: false });
    });
    mockDbs[OTHER_COMPANY].seed(SCHEMA_TYPE.COMPANY_USERS, { userId: STRANGER, roleType: 1, status: 2, isDelete: false });
    projects = {
        closed: mockDbs[C].seed(SCHEMA_TYPE.PROJECTS, { ProjectName: 'Acquisition', isPrivateSpace: true, AssigneeUserId: [ON_IT] }),
        open: mockDbs[C].seed(SCHEMA_TYPE.PROJECTS, { ProjectName: 'Website', isPrivateSpace: false, AssigneeUserId: [] }),
    };
    sockets = {
        owner: seat(C, OWNER, 's-owner'),
        onIt: seat(C, ON_IT, 's-on-it'),
        notOnIt: seat(C, NOT_ON_IT, 's-not-on-it'),
        guest: seat(C, GUEST, 's-guest'),
        stranger: seat(OTHER_COMPANY, STRANGER, 's-stranger'),
    };
});

afterEach(() => joined.splice(0).forEach((roomName) => helper.removeRoom(roomName)));

const told = (...who) => who.forEach((name) => expect(sockets[name].emit).toHaveBeenCalledTimes(1));
const untold = (...who) => who.forEach((name) => expect(sockets[name].emit).not.toHaveBeenCalled());

describe('an epic change', () => {
    it('listens for epic inserts and updates', () => {
        expect(socketEmitter.on).toHaveBeenCalledWith('epics:insert', relay);
        expect(socketEmitter.on).toHaveBeenCalledWith('epics:update', relay);
    });

    it('in a private project reaches its members and the owner, nobody else', async () => {
        await relay(change(projects.closed));
        told('onIt', 'owner');
        untold('notOnIt', 'guest', 'stranger');
    });

    it('in a public project reaches every seated member of the company and no other company', async () => {
        await relay(change(projects.open, { type: 'insert' }));
        told('owner', 'onIt', 'notOnIt', 'guest');
        untold('stranger');
    });

    it('carries the project id alone, sent to each person and never to a room', async () => {
        await relay(change(projects.closed));
        expect(sockets.onIt.emit).toHaveBeenCalledWith(EVENT, { projectId: String(projects.closed._id) });
        expect(JSON.stringify(sockets.onIt.emit.mock.calls)).not.toContain(EPIC);
        Object.values(sockets).forEach((socket) => expect(socket.toRoom).not.toHaveBeenCalled());
    });

    it('skips a tab that has left the company room', async () => {
        const left = seat(C, ON_IT, 's-left', { inRoom: false });
        await relay(change(projects.open));
        expect(left.emit).not.toHaveBeenCalled();
    });

    it('reaches nobody when the event names no company, another company or no project', async () => {
        await relay({ type: 'update', module: 'epics', data: { ProjectID: String(projects.open._id) } });
        await relay(change(projects.open, { companyId: OTHER_COMPANY }));
        await relay({ type: 'update', module: 'epics', companyId: C, data: { _id: EPIC } });
        await relay({ type: 'update', module: 'epics', companyId: C, data: { ProjectID: 'not-an-id' } });
        await relay(undefined);
        Object.values(sockets).forEach((socket) => expect(socket.emit).not.toHaveBeenCalled());
    });
});
