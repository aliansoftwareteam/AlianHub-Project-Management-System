const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));

const fs = require('fs');
const path = require('path');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const helper = require('../socket/helper');
const { relay, EVENT } = require('../socket/controller/pluginSocket');

const C = 'c00000000000000000000001';
const OTHER_COMPANY = 'c00000000000000000000002';
const OWNER = 'a00000000000000000000001';

const join = (companyId, socketId, { inRoom = true } = {}) => {
    const emit = jest.fn();
    const roomName = `selected_companies_${companyId}**${socketId}`;
    const socket = { id: socketId, rooms: new Set(inRoom ? [roomName] : []), identity: { companyId, uid: OWNER } };
    helper.upsertRoom({ roomName, socketId, socket, namespace: { to: jest.fn(() => ({ emit })) } });
    return emit;
};

beforeEach(() => {
    myCache.flushAll();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
});

describe('plugin changes reach the open tabs of the company', () => {
    it('as the action and plugin id, without the plugin config, and reach no other company', async () => {
        const mine = join(C, 's1');
        const theirs = join(OTHER_COMPANY, 's2');

        await relay({ type: 'update', module: 'plugins', companyId: C, data: { action: 'installed', plugin: { pluginId: 'alianhub-pdf-tools', config: { apiKey: 'secret' } } } });

        expect(mine).toHaveBeenCalledWith(EVENT, { action: 'installed', pluginId: 'alianhub-pdf-tools' });
        expect(JSON.stringify(mine.mock.calls)).not.toMatch(/secret/);
        expect(theirs).not.toHaveBeenCalled();
    });

    it('names the plugin of an uninstall and leaves out the project of a per-project toggle', async () => {
        const mine = join(C, 's3');

        await relay({ module: 'plugins', companyId: C, data: { action: 'uninstalled', pluginId: 'p1' } });
        await relay({ module: 'plugins', companyId: C, data: { action: 'project_toggled', pluginId: 'p1', projectId: 'b00000000000000000000009', enabled: false } });

        expect(mine.mock.calls).toEqual([[EVENT, { action: 'uninstalled', pluginId: 'p1' }], [EVENT, { action: 'project_toggled', pluginId: 'p1' }]]);
    });

    it('passes on the key of a company data change, and a key only for that action', async () => {
        const mine = join(C, 's5');

        await relay({ module: 'plugins', companyId: C, data: { action: 'data_changed', pluginId: 'notes', key: 'board' } });
        await relay({ module: 'plugins', companyId: C, data: { action: 'activated', pluginId: 'notes', key: 'stray' } });

        expect(mine.mock.calls).toEqual([[EVENT, { action: 'data_changed', pluginId: 'notes', key: 'board' }], [EVENT, { action: 'activated', pluginId: 'notes' }]]);
    });

    it('skips a socket that left the company room and does nothing without a company', async () => {
        const left = join(C, 's4', { inRoom: false });
        const mine = join(C, 's5');

        await relay({ module: 'plugins', companyId: C, data: { action: 'activated', pluginId: 'p1' } });
        await relay({ module: 'plugins', data: { action: 'activated', pluginId: 'p1' } });
        await relay(undefined);

        expect(left).not.toHaveBeenCalled();
        expect(mine).toHaveBeenCalledTimes(1);
    });

    it('is named pluginsChanged, listens on plugins:update and is loaded with the socket server', () => {
        expect(EVENT).toBe('pluginsChanged');
        expect(socketEmitter.on).toHaveBeenCalledWith('plugins:update', relay);
        const init = fs.readFileSync(path.join(__dirname, '..', 'socket', 'socketinit.js'), 'utf8');
        expect(init).toMatch(/require\('\.\/controller\/pluginSocket'\)/);
    });
});
