const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));
jest.mock('../Config/secrets', () => ({ retire: jest.fn(async () => 'revoked') }));
jest.mock('../Modules/Audit/recorder', () => ({ recordAudit: jest.fn() }));

const { buildContext } = require('../migrations');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const store = require('../Config/secrets');
const { recordAudit } = require('../Modules/Audit/recorder');
const migration = require('../migrations/091-retire-outlook-connector');

const C = '6f00000000000000000000c1';
const T = SCHEMA_TYPE.CONNECTOR_CONNECTIONS;
const A = SCHEMA_TYPE.CONNECTOR_APPS;
const quiet = { info: jest.fn(), error: jest.fn() };
const ctx = () => buildContext({ MongoDbCrudOpration: mockDb.crud, SCHEMA_TYPE, logger: quiet, listCompanies: async () => [{ _id: C }] });
const rows = (type) => mockDb.store[type] || [];
const retired = () => store.retire.mock.calls.map(([arg]) => arg.handle).sort();

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockDb.seed(T, { _id: 'live', provider: 'outlook', userId: 'u1', handles: { refresh: 'sec_r', access: 'sec_a' }, status: 'connected', deletedStatusKey: 0 });
    mockDb.seed(T, { _id: 'parked', provider: 'outlook', userId: 'u2', handles: {}, status: 'revoked', deletedStatusKey: 1, revokeRetry: { handles: { refresh: 'sec_p' }, attempts: 1 } });
    mockDb.seed(T, { _id: 'slack', provider: 'slack', userId: 'u1', handles: { refresh: 'sec_s' }, status: 'connected', deletedStatusKey: 0 });
    mockDb.seed(A, { _id: 'app', provider: 'outlook', clientId: 'cid', secretHandle: 'sec_app' });
    mockDb.seed(A, { _id: 'gapp', provider: 'google', clientId: 'gid', secretHandle: 'sec_g' });
});

describe('091-retire-outlook-connector', () => {
    it('retires every Outlook token and closes the rows, a parked revoke included', async () => {
        const done = await migration.retireCompany(ctx(), C);
        expect(done).toEqual({ closed: 2, apps: 1 });
        expect(retired()).toEqual(['sec_a', 'sec_app', 'sec_p', 'sec_r']);
        expect(rows(T).find((r) => r._id === 'live')).toMatchObject({ handles: {}, deletedStatusKey: 1, status: 'revoked', disconnectedBy: '091-retire-outlook-connector' });
        const parked = rows(T).find((r) => r._id === 'parked');
        expect(parked.revokeRetry).toBeUndefined();
        expect(recordAudit).toHaveBeenCalledWith(C, expect.objectContaining({ action: 'connector.revoke', entityId: 'outlook', meta: expect.objectContaining({ connections: 2, apps: 1, secrets: 4 }) }));
    });

    it('removes the company Outlook app and leaves every other provider alone', async () => {
        await migration.retireCompany(ctx(), C);
        expect(rows(A).map((r) => r._id)).toEqual(['gapp']);
        expect(rows(T).find((r) => r._id === 'slack')).toMatchObject({ handles: { refresh: 'sec_s' }, deletedStatusKey: 0 });
    });

    it('records a company that fails and still retires the next one', async () => {
        const OTHER = '6f00000000000000000000c2';
        mockDb.seed(T, { _id: 'other-live', companyId: OTHER, provider: 'outlook', userId: 'u9', handles: { refresh: 'sec_o' }, status: 'connected', deletedStatusKey: 0 });
        store.retire.mockImplementationOnce(async () => { throw new Error('store down'); });
        const run = buildContext({ MongoDbCrudOpration: mockDb.crud, SCHEMA_TYPE, logger: quiet, listCompanies: async () => [{ _id: C }, { _id: OTHER }] });
        await migration.up(run).catch(() => {});
        expect(run.companies[C]).toMatchObject({ ok: false });
        expect(run.companies[OTHER]).toMatchObject({ ok: true });
        expect(store.retire.mock.calls.map(([arg]) => arg.companyId)).toContain(OTHER);
    });

    it('changes nothing on a second run', async () => {
        await migration.retireCompany(ctx(), C);
        jest.clearAllMocks();
        expect(await migration.retireCompany(ctx(), C)).toEqual({ closed: 0, apps: 0 });
        expect(store.retire).not.toHaveBeenCalled();
        expect(recordAudit).not.toHaveBeenCalled();
    });
});
