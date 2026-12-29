const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/taskListProjects', () => require('./fixtures/taskListRules').taskListHeldEverywhere());
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const { epicCaller } = require('./fixtures/epicRoutes');
const { MAX_LINKS, MAX_MEMBERS } = require('../Modules/Epics/helpers/epicDetail');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const OFF_PROJECT = 'a00000000000000000000004';
const GUEST = 'a00000000000000000000006';
const NOT_IN_COMPANY = 'a000000000000000000000ff';
const MEMBER_ROLE = 3;
const GUEST_ROLE = 0;
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();
const epicsAnnounced = () => socketEmitter.emit.mock.calls.map(([, payload]) => payload).filter((payload) => payload.module === 'epics');

let project;
let epic;

const stored = () => mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }] }, 'findOne');
const put = (body, options = {}) => call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body, ...options });
const addLink = (body, options = {}) => call('POST /api/v2/epics/:id/links', { params: { id: String(epic._id) }, body, ...options });
const removeLink = (linkId, options = {}) => call('DELETE /api/v2/epics/:id/links/:linkId', { params: { id: String(epic._id), linkId }, ...options });
const setState = (deletedStatusKey) => mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey } }] }, 'updateOne');

beforeEach(() => {
    myCache.flushAll();
    socketEmitter.emit.mockClear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    [MEMBER, OFF_PROJECT].forEach((userId) => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType: MEMBER_ROLE, status: 2, isDelete: false }));
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: GUEST, roleType: GUEST_ROLE, status: 2, isDelete: false });
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: true, AssigneeUserId: [OWNER, MEMBER, GUEST] });
    epic = mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'done', deletedStatusKey: 0, memberIds: [], links: [], createdAt: new Date() });
});

describe('the members of an epic', () => {
    it('are set through PUT, each once, and the project is told', async () => {
        const res = await put({ memberIds: [MEMBER, OWNER, MEMBER] });
        expect(res.body).toEqual(expect.objectContaining({ status: true, data: expect.objectContaining({ memberIds: [MEMBER, OWNER] }) }));
        expect((await stored()).memberIds).toEqual([MEMBER, OWNER]);
        expect(epicsAnnounced()).toHaveLength(1);
    });

    it('can be emptied', async () => {
        await put({ memberIds: [MEMBER] });
        expect((await put({ memberIds: [] })).body.data.memberIds).toEqual([]);
    });

    it.each([
        ['someone who cannot open the project', [MEMBER, OFF_PROJECT]],
        ['someone outside the company', [NOT_IN_COMPANY]],
    ])('refuses %s and keeps the members as they were', async (_label, memberIds) => {
        await put({ memberIds: [MEMBER] });
        const res = await put({ memberIds });
        expect([res.statusCode, res.body.status]).toEqual([400, false]);
        expect((await stored()).memberIds).toEqual([MEMBER]);
    });

    it.each([['a word', 'everyone'], ['a query', [{ $ne: '' }]], ['an empty id', ['']]])('refuses %s in place of a list of ids', async (_label, memberIds) => {
        expect((await put({ memberIds })).statusCode).toBe(400);
        expect((await stored()).memberIds).toEqual([]);
    });

    it('keeps a member who has left the project when the list is saved again, and still checks a new name', async () => {
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { memberIds: [OFF_PROJECT] } }] }, 'updateOne');
        expect((await put({ memberIds: [OFF_PROJECT, MEMBER] })).body.data.memberIds).toEqual([OFF_PROJECT, MEMBER]);
        expect((await put({ memberIds: [OFF_PROJECT, MEMBER, NOT_IN_COMPANY] })).statusCode).toBe(400);
        expect((await put({ memberIds: [MEMBER] })).body.data.memberIds).toEqual([MEMBER]);
        expect((await put({ memberIds: [MEMBER, OFF_PROJECT] })).statusCode).toBe(400);
    });

    it(`refuses more than ${MAX_MEMBERS}`, async () => {
        const many = Array.from({ length: MAX_MEMBERS + 1 }, (_, n) => `a${String(n).padStart(23, '0')}`);
        const res = await put({ memberIds: many });
        expect([res.statusCode, res.body.statusText]).toEqual([400, `At most ${MAX_MEMBERS} members.`]);
    });

    it('cannot be changed on an archived epic', async () => {
        await setState(2);
        const res = await put({ memberIds: [MEMBER] });
        expect([res.statusCode, res.body.statusText]).toEqual([409, 'This epic is archived.']);
    });

    it('cannot be changed by a role that only reads the project', async () => {
        expect((await put({ memberIds: [MEMBER] }, { as: GUEST })).statusCode).toBe(403);
        expect((await stored()).memberIds).toEqual([]);
    });
});

describe('the links of an epic', () => {
    it('keeps a link with who added it and when, and tells the project', async () => {
        const res = await addLink({ title: '  Spec ', url: 'https://example.com/spec?v=2' });
        expect(res.body.status).toBe(true);
        expect(res.body.data.links).toEqual([{ _id: expect.stringMatching(/^[a-f0-9]{24}$/), title: 'Spec', url: 'https://example.com/spec?v=2', createdBy: OWNER, createdAt: expect.any(Date) }]);
        expect((await stored()).links).toHaveLength(1);
        expect(epicsAnnounced()).toHaveLength(1);
    });

    it('takes a link with no title', async () => {
        expect((await addLink({ url: 'http://example.com' })).body.data.links[0]).toEqual(expect.objectContaining({ title: '', url: 'http://example.com/' }));
    });

    it.each([
        ['a javascript: URL', { url: 'javascript:alert(1)' }],
        ['a data: URL', { url: 'data:text/html,<b>x</b>' }],
        ['a URL with no scheme', { url: 'example.com/spec' }],
        ['no URL', { title: 'Spec' }],
        ['a URL that is not text', { url: { $ne: '' } }],
        ['a URL over 2,000 characters', { url: `https://example.com/${'a'.repeat(2000)}` }],
        ['a title over 120 characters', { url: 'https://example.com', title: 'a'.repeat(121) }],
    ])('refuses %s', async (_label, body) => {
        const res = await addLink(body);
        expect([res.statusCode, res.body.status]).toEqual([400, false]);
        expect((await stored()).links).toEqual([]);
        expect(epicsAnnounced()).toEqual([]);
    });

    it(`refuses a link past ${MAX_LINKS}`, async () => {
        const full = Array.from({ length: MAX_LINKS }, (_, n) => ({ _id: oid(), title: `Link ${n}`, url: `https://example.com/${n}` }));
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { links: full } }] }, 'updateOne');
        const res = await addLink({ url: 'https://example.com/one-more' });
        expect([res.statusCode, res.body.statusText]).toEqual([400, `At most ${MAX_LINKS} links.`]);
        expect((await stored()).links).toHaveLength(MAX_LINKS);
    });

    it('lets one of two adds through when a single place is left', async () => {
        const almost = Array.from({ length: MAX_LINKS - 1 }, (_, n) => ({ _id: oid(), title: `Link ${n}`, url: `https://example.com/${n}` }));
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { links: almost } }] }, 'updateOne');
        const answers = await Promise.all([addLink({ url: 'https://example.com/a' }), addLink({ url: 'https://example.com/b' })]);
        expect(answers.map((res) => res.statusCode).sort()).toEqual([200, 400]);
        expect(answers.find((res) => res.statusCode === 400).body.statusText).toBe(`At most ${MAX_LINKS} links.`);
        expect((await stored()).links).toHaveLength(MAX_LINKS);
    });

    it('answers 404 to the second of two removals of one link', async () => {
        const [link] = (await addLink({ url: 'https://example.com/spec' })).body.data.links;
        const answers = await Promise.all([removeLink(link._id), removeLink(link._id)]);
        expect(answers.map((res) => res.statusCode).sort()).toEqual([200, 404]);
        expect((await stored()).links).toEqual([]);
    });

    it('removes one link by its id and keeps the others', async () => {
        await addLink({ title: 'Spec', url: 'https://example.com/spec' });
        const { links } = (await addLink({ title: 'Design', url: 'https://example.com/design' })).body.data;
        const spec = links.find((link) => link.title === 'Spec');
        const res = await removeLink(spec._id);
        expect(res.body.data.links.map((link) => link.title)).toEqual(['Design']);
        expect((await stored()).links.map((link) => link.title)).toEqual(['Design']);
    });

    it('answers 404 for a link the epic does not have', async () => {
        await addLink({ url: 'https://example.com/spec' });
        const res = await removeLink(oid());
        expect([res.statusCode, res.body.statusText]).toEqual([404, 'Link not found.']);
        expect((await stored()).links).toHaveLength(1);
    });

    it('cannot be added to or removed from an archived epic', async () => {
        const { links } = (await addLink({ url: 'https://example.com/spec' })).body.data;
        await setState(2);
        const added = await addLink({ url: 'https://example.com/more' });
        const removed = await removeLink(links[0]._id);
        expect([added.statusCode, added.body.statusText, removed.statusCode]).toEqual([409, 'This epic is archived.', 409]);
        expect((await stored()).links).toHaveLength(1);
    });

    it('cannot be changed by a role that only reads the project, or on an epic that is gone', async () => {
        expect((await addLink({ url: 'https://example.com' }, { as: GUEST })).statusCode).toBe(403);
        await setState(1);
        expect((await addLink({ url: 'https://example.com' })).statusCode).toBe(404);
    });
});
