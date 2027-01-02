/* Run with TZ=America/New_York to see the day slip when the days are not read in UTC; CI runs in UTC. */
const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
const mockNotices = [];
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ createNotificationsBody: async (row) => { mockNotices.push(row.message); } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { updatePtoStatus } = require('../Modules/Pto/controller');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const LEAVE = 'b00000000000000000000001';

const decide = async (startDate, endDate) => {
    mockNotices.length = 0;
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.PTO_ENTRIES, { _id: LEAVE, userId: MEMBER, type: 'sick', status: 'pending', startDate: new Date(startDate), endDate: new Date(endDate) });
    const res = { statusCode: 200 };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; return res; };
    res.send = res.json;
    await updatePtoStatus({ uid: OWNER, aud: C, headers: { companyid: C }, params: { id: LEAVE }, query: {}, body: { status: 'approved' } }, res);
    await new Promise(setImmediate);
    return { res, message: mockNotices[0] };
};

it('the decision on a time off request names the days that were asked for', async () => {
    const { res, message } = await decide('2026-12-03', '2026-12-04');
    expect(res.body).toMatchObject({ status: true });
    expect(message).toContain('Sick Leave (03/12/2026 - 04/12/2026) was approved');
});
