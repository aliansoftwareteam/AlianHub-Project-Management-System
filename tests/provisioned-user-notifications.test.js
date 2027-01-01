const mockDbs = {};
const mockDbFor = (companyId) => { mockDbs[companyId] = mockDbs[companyId] || require('./fixtures/fakeMongo').create(); return mockDbs[companyId]; };

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (companyId, q, method) => mockDbFor(String(companyId)).crud(companyId, q, method) }));
jest.mock('../Config/config', () => ({ ...jest.requireActual('../Config/config'), myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0 } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Audit/recorder', () => ({ recordAuditFromReq: jest.fn(), recordAudit: jest.fn() }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { jitProvisionUser, ssoSignInUser } = require('../Modules/SSO/provisioning');
const scim = require('../Modules/Scim/provisioning');
const logger = require('../Config/loggerConfig');

const COMPANY = '6f0000000000000000000c01';
const rows = (type) => mockDbFor(COMPANY).store[type] || [];
const settings = () => rows(SCHEMA_TYPE.NOTIFICATIONS_SETTINGS);
const counters = () => rows(SCHEMA_TYPE.USERID);
const emailChoices = (row) => ['project', 'tasks', 'chat'].flatMap((section) => row[section].items.map((item) => item.email));

beforeEach(() => {
    Object.keys(mockDbs).forEach((k) => { delete mockDbs[k]; });
    logger.error.mockClear();
});

describe('a member SSO or SCIM provisions', () => {
    it('gets the default notification settings and an unread counter', async () => {
        const uid = await jitProvisionUser({ companyId: COMPANY, email: 'jit@example.test', firstName: 'Jit' });

        expect(settings()).toHaveLength(1);
        expect(settings()[0].userId).toBe(uid);
        expect(settings()[0].tasks.items.every((item) => item.browser)).toBe(true);
        expect(emailChoices(settings()[0])).not.toContain(true);
        expect(counters().map((row) => String(row.userId))).toEqual([uid]);
    });

    it('gets them from a SCIM create too', async () => {
        const { uid } = await scim.provision(COMPANY, { email: 'scim@example.test', firstName: 'Scim', active: true });
        expect(settings().map((row) => row.userId)).toEqual([uid]);
    });

    it('keeps what they chose when they are provisioned again', async () => {
        const { uid } = await scim.provision(COMPANY, { email: 'scim@example.test', firstName: 'Scim', active: true });
        settings()[0].tasks.items.forEach((item) => { item.browser = false; });

        await scim.provision(COMPANY, { email: 'scim@example.test', firstName: 'Scim', active: true });

        expect(settings()).toHaveLength(1);
        expect(settings()[0].userId).toBe(uid);
        expect(settings()[0].tasks.items.some((item) => item.browser)).toBe(false);
        expect(counters()).toHaveLength(1);
    });

    it('is still provisioned when the settings cannot be written', async () => {
        const { crud } = mockDbFor(COMPANY);
        mockDbs[COMPANY] = { crud: (companyId, q, method) => (q.type === SCHEMA_TYPE.NOTIFICATIONS_SETTINGS ? Promise.reject(new Error('down')) : crud(companyId, q, method)) };
        await expect(jitProvisionUser({ companyId: COMPANY, email: 'jit@example.test' })).resolves.toEqual(expect.any(String));
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('down'));
    });
});

describe('a member provisioned before the settings were written', () => {
    it('gets them the next time they sign in with SSO', async () => {
        const uid = await jitProvisionUser({ companyId: COMPANY, email: 'early@example.test' });
        settings().length = 0;

        const signedIn = await ssoSignInUser({ companyId: COMPANY, cfg: { provider: 'oidc' }, identity: { email: 'early@example.test' } });

        expect(signedIn).toBe(uid);
        expect(settings().map((row) => row.userId)).toEqual([uid]);
    });
});
