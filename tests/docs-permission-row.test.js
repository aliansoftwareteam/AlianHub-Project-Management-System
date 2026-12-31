const verified = require('./fixtures/verifiedRequest');
const fakeMongo = require('./fixtures/fakeMongo');
const world = require('./fixtures/pageReachWorld');
const { seedDocsRule } = require('./fixtures/docsRules');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Pages/helpers/pageAi', () => ({ composePage: jest.fn(), isAiConfigured: () => false }));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({
    handleSingleNotification: jest.fn(async () => []),
    handleNotificationtFun: jest.fn(async () => ({ status: true })),
}));

const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { ROLE_GUEST, ROLE_MEMBER } = require('../Config/roleTypes');
const pages = require('../Modules/Pages/controller');
const { canUsePage, canCreatePageIn, canManageShares } = require('../Modules/Pages/helpers/pageAccess');
const { canManageShare } = require('../Modules/PublicShares/helpers/shareAccess');

const { C, PEOPLE, PROJECTS, PAGES } = world;
const LEAD_ROLE = 4;
const LEAD = 'a000000000000000000000b4';
const READ = false;
const WRITE = true;
const MEMBER_READS = { [ROLE_GUEST]: READ, [ROLE_MEMBER]: READ };

const uidOf = (who) => PEOPLE[who] || who;
const stored = (pageId) => mockDb.store[SCHEMA_TYPE.PAGES].find((page) => String(page._id) === String(pageId));
const reads = (who, pageId) => canUsePage(C, stored(pageId), uidOf(who));
const writes = (who, pageId) => canUsePage(C, stored(pageId), uidOf(who), { edit: true });
const starts = (who, projectId) => canCreatePageIn(C, uidOf(who), projectId);

const call = async (handler, who, { params = {}, body = {} } = {}) => {
    const res = { statusCode: 200 };
    res.status = (code) => { res.statusCode = code; return res; };
    res.send = (sent) => { res.body = sent; return res; };
    res.json = res.send;
    await handler(verified({ uid: uidOf(who), params, body, query: {}, headers: { companyid: C } }), res);
    return res.body;
};

const companyDocs = (roles) => {
    mockDb.store[SCHEMA_TYPE.RULES].length = 0;
    if (roles) seedDocsRule(mockDb, roles);
    myCache.flushAll();
};
const projectDocs = (projectId, roles) => {
    mockDb.store[SCHEMA_TYPE.PROJECTS].find((project) => project._id === projectId).isGlobalPermission = false;
    if (roles) seedDocsRule(mockDb, roles, { projectId });
    myCache.flushAll();
};

beforeEach(() => {
    myCache.flushAll();
    jest.clearAllMocks();
    mockDb = fakeMongo.create();
    world.seed(mockDb);
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: LEAD, roleType: LEAD_ROLE, status: 2, isDelete: false });
});

describe('the Docs row of the workspace', () => {
    it('lets a member write docs and a guest read them, as a new workspace stores it', async () => {
        expect(await writes('outside', PAGES.shared)).toBe(true);
        expect(await writes('outside', PAGES.company)).toBe(true);
        expect(await reads('guest', PAGES.shared)).toBe(true);
        expect(await writes('guest', PAGES.shared)).toBe(false);
    });

    it('set to Read for members, leaves every doc they reach readable and none writable', async () => {
        companyDocs(MEMBER_READS);
        for (const pageId of [PAGES.shared, PAGES.company, PAGES.outsidePrivate]) {
            expect(await reads('outside', pageId)).toBe(true);
            expect(await writes('outside', pageId)).toBe(false);
        }
        expect(await starts('outside', PROJECTS.open)).toEqual({ allowed: false, statusCode: 403 });
        expect(await starts('outside')).toEqual({ allowed: false, statusCode: 403 });
        expect(await starts('outside', PROJECTS.closed)).toEqual({ allowed: false, statusCode: 404 });
    });

    it('set to Read & Write for guests, lets them write in the projects they see and no others', async () => {
        companyDocs({ [ROLE_GUEST]: WRITE, [ROLE_MEMBER]: WRITE });
        expect(await writes('guest', PAGES.shared)).toBe(true);
        expect(await starts('guest', PROJECTS.open)).toEqual({ allowed: true, statusCode: 200 });
        expect(await writes('guest', PAGES.closed)).toBe(false);
        expect(await starts('guest', PROJECTS.closed)).toEqual({ allowed: false, statusCode: 404 });
    });

    it('holds a value for each custom role', async () => {
        companyDocs({ ...MEMBER_READS, [LEAD_ROLE]: WRITE });
        expect(await writes(LEAD, PAGES.shared)).toBe(true);
        expect(await writes('outside', PAGES.shared)).toBe(false);
    });

    it('never limits an owner or an admin', async () => {
        companyDocs(MEMBER_READS);
        for (const who of ['owner', 'admin']) {
            expect(await writes(who, PAGES.shared)).toBe(true);
            expect(await starts(who, PROJECTS.closed)).toEqual({ allowed: true, statusCode: 200 });
        }
    });

    it.each([['no value for the role', {}], ['None', { [ROLE_MEMBER]: null }], ['no row at all', null]])('is Read when it holds %s', async (label, roles) => {
        companyDocs(roles);
        expect(await reads('outside', PAGES.shared)).toBe(true);
        expect(await writes('outside', PAGES.shared)).toBe(false);
    });

    it('is Read when the rules cannot be read, and the doc still opens', async () => {
        const crud = mockDb.crud;
        mockDb.crud = (companyId, query, method) => (query.type === SCHEMA_TYPE.RULES ? Promise.reject(new Error('unreadable')) : crud(companyId, query, method));
        myCache.flushAll();
        const opened = await call(pages.getPage, 'outside', { params: { id: PAGES.shared } });
        expect(opened).toMatchObject({ status: true, data: { canEdit: false } });
        expect(await starts('outside', PROJECTS.open)).toEqual({ allowed: false, statusCode: 403 });
    });

    it('does not change a doc shared with someone by name as an editor', async () => {
        companyDocs(MEMBER_READS);
        expect(await writes('editor', PAGES.namedEdit)).toBe(true);
        expect(await writes('viewer', PAGES.namedView)).toBe(false);
    });
});

describe('the Docs row of a project with its own rules', () => {
    it('is read in place of the workspace row, for that project alone', async () => {
        projectDocs(PROJECTS.open, MEMBER_READS);
        expect(await writes('outside', PAGES.shared)).toBe(false);
        expect(await starts('outside', PROJECTS.open)).toEqual({ allowed: false, statusCode: 403 });
        expect(await writes('outside', PAGES.company)).toBe(true);
        expect(await writes('inside', PAGES.closed)).toBe(true);
        expect(await starts('inside', PROJECTS.closed)).toEqual({ allowed: true, statusCode: 200 });
    });

    it('can open the docs of one project to a role that reads the others', async () => {
        companyDocs(MEMBER_READS);
        projectDocs(PROJECTS.open, { [ROLE_GUEST]: READ, [ROLE_MEMBER]: WRITE });
        expect(await writes('outside', PAGES.shared)).toBe(true);
        expect(await writes('outside', PAGES.company)).toBe(false);
    });

    it('is Read while the project has no Docs row, whatever the workspace row says', async () => {
        projectDocs(PROJECTS.open, null);
        expect(await writes('outside', PAGES.shared)).toBe(false);
    });

    it('is not read while the project follows the workspace rules', async () => {
        seedDocsRule(mockDb, MEMBER_READS, { projectId: PROJECTS.open });
        expect(await writes('outside', PAGES.shared)).toBe(true);
    });
});

describe('a member whose role only reads docs', () => {
    beforeEach(() => companyDocs(MEMBER_READS));

    it('is refused each way of changing one, and the doc says so', async () => {
        const before = JSON.stringify(mockDb.store[SCHEMA_TYPE.PAGES]);
        const refused = { status: false, statusCode: 403 };
        const own = PAGES.outsidePrivate;

        expect((await call(pages.getPage, 'outside', { params: { id: PAGES.shared } })).data.canEdit).toBe(false);
        expect((await call(pages.updatePage, 'outside', { params: { id: PAGES.shared }, body: { title: 'Taken' } })).status).toBe(false);
        expect(await call(pages.createPage, 'outside', { body: { title: 'Mine', projectId: PROJECTS.open } })).toMatchObject(refused);
        expect(await call(pages.createPage, 'outside', { body: { title: 'Mine' } })).toMatchObject(refused);
        expect(await call(pages.deletePage, 'outside', { params: { id: own } })).toMatchObject(refused);
        expect(await canManageShares(C, stored(own), PEOPLE.outside)).toBe(false);
        expect(JSON.stringify(mockDb.store[SCHEMA_TYPE.PAGES])).toBe(before);
    });

    it('makes no public link to one', async () => {
        const link = (who, entityId) => canManageShare({ companyId: C, uid: uidOf(who), entityType: 'page', entityId });
        expect(await link('outside', PAGES.shared)).toEqual({ ok: false, statusCode: 403 });
        expect(await link('outside', PAGES.closed)).toMatchObject({ ok: false, statusCode: 404 });
        expect((await link('owner', PAGES.shared)).ok).toBe(true);
    });
});
