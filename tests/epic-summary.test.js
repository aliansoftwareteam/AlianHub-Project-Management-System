const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
const mockMayNotList = new Set();
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/taskListProjects', () => ({
    ...require('./fixtures/taskListRules').taskListHeldEverywhere(),
    mayListTasksIn: async (companyId, uid) => !mockMayNotList.has(String(uid)),
}));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));

const mongoose = require('mongoose');
const { Settings } = require('luxon');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { epicCaller } = require('./fixtures/epicRoutes');
const { PAGE_SIZE } = require('../Modules/Epics/helpers/epicDetail');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const OUTSIDER = 'a00000000000000000000004';
const ANA = 'a00000000000000000000005';
const BEN = 'a00000000000000000000006';
const MEMBER_ROLE = 3;
const DAY = 24 * 60 * 60 * 1000;
const TODO = 1;
const DOING = 2;
const DONE = 3;
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();

let project;
let openList;
let privateList;
let epic;
let other;

const seedTask = (extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName: 'Work', TaskKey: 'L-1', ProjectID: String(project._id), sprintId: String(openList._id), sprintArray: { id: String(openList._id), name: 'Open' },
    epicId: String(epic._id), statusKey: TODO, statusType: 'active', status: { text: 'To do' }, isParentTask: true, deletedStatusKey: 0, AssigneeUserId: [], tagsArray: [], relations: [], ...extra,
});
const summary = async (options = {}) => (await call('GET /api/v2/epics/:id/summary', { params: { id: String(epic._id) }, ...options }));
const tasks = async (query = {}, options = {}) => (await call('GET /api/v2/epics/:id/tasks', { params: { id: String(epic._id) }, query, ...options }));
const namesOf = (res) => res.body.data.items.map((item) => item.TaskName).sort();

beforeEach(() => {
    myCache.flushAll();
    mockMayNotList.clear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    [MEMBER, OUTSIDER, ANA, BEN].forEach((userId) => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType: MEMBER_ROLE, status: 2, isDelete: false }));
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: true, AssigneeUserId: [OWNER, MEMBER, ANA, BEN] });
    openList = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
    privateList = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Board only', projectId: String(project._id), private: true, AssigneeUserId: [OWNER] });
    epic = mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, createdAt: new Date() });
    other = mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Search', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, createdAt: new Date() });
});

describe('the summary of an epic', () => {
    beforeEach(() => {
        seedTask({ TaskName: 'Cart', statusKey: TODO, AssigneeUserId: [ANA], tagsArray: ['t-ui'] });
        seedTask({ TaskName: 'Pay', statusKey: DOING, AssigneeUserId: [ANA, BEN], tagsArray: ['t-ui', 't-api'] });
        seedTask({ TaskName: 'Receipt', statusKey: DONE, statusType: 'close', AssigneeUserId: [BEN] });
        seedTask({ TaskName: 'Refund', statusKey: TODO });
        seedTask({ TaskName: 'Elsewhere', epicId: String(other._id), AssigneeUserId: [ANA] });
        seedTask({ TaskName: 'No epic', epicId: undefined });
        seedTask({ TaskName: 'Trashed', deletedStatusKey: 1 });
    });

    it('counts the tasks by status, assignee and tag, with nobody and no tag under an empty id', async () => {
        const { body } = await summary();
        expect(body.status).toBe(true);
        expect(body.data).toEqual(expect.objectContaining({ total: 4, done: 1, overdue: 0, blocked: 0 }));
        expect(body.data.byStatus).toEqual([{ statusKey: TODO, count: 2 }, { statusKey: DOING, count: 1 }, { statusKey: DONE, count: 1 }]);
        expect(body.data.byAssignee).toEqual(expect.arrayContaining([{ userId: ANA, count: 2 }, { userId: BEN, count: 2 }, { userId: '', count: 1 }]));
        expect(body.data.byAssignee).toHaveLength(3);
        expect(body.data.byTag).toEqual([{ tagId: '', count: 2 }, { tagId: 't-ui', count: 2 }, { tagId: 't-api', count: 1 }]);
    });

    it('agrees with the progress the epic itself shows', async () => {
        const one = (await call('GET /api/v2/epics/:id', { params: { id: String(epic._id) } })).body.data;
        const { total, done } = (await summary()).body.data;
        expect([total, done]).toEqual([one.taskCount, one.completedCount]);
    });

    it('calls a task overdue when it is due before today and still open', async () => {
        seedTask({ TaskName: 'Late', DueDate: new Date(Date.now() - 3 * DAY) });
        seedTask({ TaskName: 'Late but done', DueDate: new Date(Date.now() - 3 * DAY), statusKey: DONE, statusType: 'done' });
        seedTask({ TaskName: 'Later', DueDate: new Date(Date.now() + 3 * DAY) });
        expect((await summary()).body.data.overdue).toBe(1);
        expect(namesOf(await tasks({ overdue: '1' }))).toEqual(['Late']);
        expect((await tasks()).body.data.items.filter((item) => item.overdue).map((item) => item.TaskName)).toEqual(['Late']);
    });

    describe('at the edge of a day', () => {
        const realNow = Settings.now;
        afterEach(() => { Settings.now = realNow; });

        it('reads today in the caller\'s own time zone, and marks a row late exactly when the count includes it', async () => {
            Settings.now = () => Date.parse('2026-12-18T20:00:00.000Z');
            mockDb.seed(SCHEMA_TYPE.USERS, { _id: OWNER, Time_Zone: 'Asia/Kolkata' });
            mockDb.seed(SCHEMA_TYPE.USERS, { _id: MEMBER, Time_Zone: 'not a zone' });
            seedTask({ TaskName: 'Due the 18th', DueDate: new Date('2026-12-18T00:00:00.000Z') });
            seedTask({ TaskName: 'Due the 19th in India', DueDate: new Date('2026-12-18T18:30:00.000Z') });
            const lateFor = async (as) => [
                (await summary({ as })).body.data.overdue,
                namesOf(await tasks({ overdue: '1' }, { as })),
                (await tasks({}, { as })).body.data.items.filter((item) => item.overdue).map((item) => item.TaskName),
            ];
            expect(await lateFor(OWNER)).toEqual([1, ['Due the 18th'], ['Due the 18th']]);
            expect(await lateFor(MEMBER)).toEqual([0, [], []]);
        });
    });

    it('gives someone who may not list the tasks the progress and no breakdown', async () => {
        seedTask({ TaskName: 'Late', DueDate: new Date(Date.now() - 3 * DAY), relations: [{ taskId: oid(), type: 'blocked_by' }] });
        mockMayNotList.add(MEMBER);
        expect((await summary({ as: MEMBER })).body.data).toEqual({ total: 5, done: 1, byStatus: [], byAssignee: [], byTag: [], overdue: 0, blocked: 0 });
        expect((await summary()).body.data).toEqual(expect.objectContaining({ total: 5, overdue: 1, blocked: 1 }));
    });

    it('calls a task blocked when it is open and another task blocks it', async () => {
        seedTask({ TaskName: 'Stuck', relations: [{ taskId: oid(), type: 'blocked_by' }] });
        seedTask({ TaskName: 'Was stuck', relations: [{ taskId: oid(), type: 'blocked_by' }], statusKey: DONE, statusType: 'default_close' });
        seedTask({ TaskName: 'Blocks another', relations: [{ taskId: oid(), type: 'blocks' }] });
        expect((await summary()).body.data.blocked).toBe(1);
        expect(namesOf(await tasks({ blocked: '1' }))).toEqual(['Stuck']);
    });

    it('leaves out tasks in a list hidden from the caller, in the counts and in the page', async () => {
        seedTask({ TaskName: 'Private', sprintId: String(privateList._id), AssigneeUserId: [ANA], tagsArray: ['t-ui'], DueDate: new Date(Date.now() - 3 * DAY) });
        const forOwner = (await summary()).body.data;
        const forMember = (await summary({ as: MEMBER })).body.data;
        expect([forOwner.total, forOwner.overdue]).toEqual([5, 1]);
        expect([forMember.total, forMember.overdue]).toEqual([4, 0]);
        expect(forMember.byAssignee).toEqual(expect.arrayContaining([{ userId: ANA, count: 2 }]));
        expect(namesOf(await tasks({}, { as: MEMBER }))).not.toContain('Private');
        expect(namesOf(await tasks())).toContain('Private');
    });

    it('answers "Epic not found." to someone who cannot open the project', async () => {
        for (const route of ['GET /api/v2/epics/:id/summary', 'GET /api/v2/epics/:id/tasks']) {
            // eslint-disable-next-line no-await-in-loop
            const res = await call(route, { as: OUTSIDER, params: { id: String(epic._id) } });
            expect([res.statusCode, res.body.statusText, res.body.data]).toEqual([404, 'Epic not found.', undefined]);
        }
    });

    it('reads an archived epic and refuses a deleted one', async () => {
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 2 } }] }, 'updateOne');
        expect((await summary()).body.data.total).toBe(4);
        await mockDb.crud(C, { type: SCHEMA_TYPE.EPICS, data: [{ _id: epic._id }, { $set: { deletedStatusKey: 1 } }] }, 'updateOne');
        expect((await summary()).statusCode).toBe(404);
        expect((await tasks()).statusCode).toBe(404);
    });
});

describe('the tasks of an epic', () => {
    it('answers the fields a row shows and nothing of another epic', async () => {
        const due = new Date(Date.now() + 6 * DAY);
        const cart = seedTask({ TaskName: 'Cart', TaskKey: 'L-7', statusKey: DOING, status: { text: 'Doing' }, AssigneeUserId: [ANA], tagsArray: ['t-ui'], DueDate: due, rawDescription: 'secret' });
        seedTask({ TaskName: 'Elsewhere', epicId: String(other._id) });
        const { body } = await tasks();
        expect(body.data.nextCursor).toBeNull();
        expect(body.data.items).toEqual([{
            _id: String(cart._id), TaskKey: 'L-7', TaskName: 'Cart', statusKey: DOING, statusType: 'active', statusText: 'Doing', AssigneeUserId: [ANA], DueDate: due, overdue: false,
            ProjectID: String(project._id), sprintId: String(openList._id), folderId: '', listName: 'Open', tagsArray: ['t-ui'],
        }]);
    });

    it('filters by status, by assignee, by tag, and by nobody and no tag', async () => {
        seedTask({ TaskName: 'Cart', statusKey: TODO, AssigneeUserId: [ANA], tagsArray: ['t-ui'] });
        seedTask({ TaskName: 'Pay', statusKey: DOING, AssigneeUserId: [ANA, BEN], tagsArray: ['t-api'] });
        seedTask({ TaskName: 'Refund', statusKey: DOING });
        expect(namesOf(await tasks({ statusKey: String(DOING) }))).toEqual(['Pay', 'Refund']);
        expect(namesOf(await tasks({ assignee: ANA }))).toEqual(['Cart', 'Pay']);
        expect(namesOf(await tasks({ assignee: 'none' }))).toEqual(['Refund']);
        expect(namesOf(await tasks({ tag: 't-ui' }))).toEqual(['Cart']);
        expect(namesOf(await tasks({ tag: 'none' }))).toEqual(['Refund']);
        expect(namesOf(await tasks({ statusKey: String(DOING), assignee: BEN }))).toEqual(['Pay']);
    });

    it('gives each count of the summary the same tasks when asked for them', async () => {
        seedTask({ TaskName: 'Cart', statusKey: TODO, AssigneeUserId: [ANA], tagsArray: ['t-ui'] });
        seedTask({ TaskName: 'Pay', statusKey: DOING, AssigneeUserId: [ANA, BEN], tagsArray: ['t-ui', 't-api'] });
        seedTask({ TaskName: 'Refund', statusKey: DOING });
        const { byStatus, byAssignee, byTag } = (await summary()).body.data;
        for (const row of byStatus) expect((await tasks({ statusKey: String(row.statusKey) })).body.data.items).toHaveLength(row.count);
        for (const row of byAssignee) expect((await tasks({ assignee: row.userId || 'none' })).body.data.items).toHaveLength(row.count);
        for (const row of byTag) expect((await tasks({ tag: row.tagId || 'none' })).body.data.items).toHaveLength(row.count);
    });

    it('counts a task once under a name it holds twice, and under nobody when its list is null', async () => {
        seedTask({ TaskName: 'Twice', AssigneeUserId: [ANA, ANA], tagsArray: ['t-ui', 't-ui'] });
        seedTask({ TaskName: 'Null lists', AssigneeUserId: null, tagsArray: null });
        seedTask({ TaskName: 'No lists', AssigneeUserId: undefined, tagsArray: undefined });
        const { total, byAssignee, byTag } = (await summary()).body.data;
        expect(total).toBe(3);
        expect(byAssignee).toEqual([{ userId: '', count: 2 }, { userId: ANA, count: 1 }]);
        expect(byTag).toEqual([{ tagId: '', count: 2 }, { tagId: 't-ui', count: 1 }]);
        expect(namesOf(await tasks({ assignee: 'none' }))).toEqual(['No lists', 'Null lists']);
        expect(namesOf(await tasks({ tag: 'none' }))).toEqual(['No lists', 'Null lists']);
        expect(namesOf(await tasks({ assignee: ANA }))).toEqual(['Twice']);
    });

    it(`answers at most ${PAGE_SIZE} tasks a page and the rest from the cursor, each once`, async () => {
        const total = PAGE_SIZE + 7;
        for (let n = 0; n < total; n += 1) seedTask({ TaskName: `Task ${n}` });
        const first = (await tasks()).body.data;
        expect(first.items).toHaveLength(PAGE_SIZE);
        expect(first.nextCursor).toBe(first.items[PAGE_SIZE - 1]._id);
        const second = (await tasks({ cursor: first.nextCursor })).body.data;
        expect(second.items).toHaveLength(7);
        expect(second.nextCursor).toBeNull();
        expect(new Set([...first.items, ...second.items].map((item) => item._id)).size).toBe(total);
    });

    it('refuses a cursor or a status that is not one', async () => {
        expect((await tasks({ cursor: 'nope' })).statusCode).toBe(400);
        expect((await tasks({ statusKey: 'open' })).statusCode).toBe(400);
    });

    it('reads a query sent in place of a value as plain text, so it matches nothing', async () => {
        seedTask({ TaskName: 'Cart', statusKey: 0, AssigneeUserId: [ANA], tagsArray: ['t-ui'] });
        expect(namesOf(await tasks({ statusKey: '0' }))).toEqual(['Cart']);
        expect(namesOf(await tasks({ assignee: { $ne: '' } }))).toEqual([]);
        expect(namesOf(await tasks({ tag: { $exists: true } }))).toEqual([]);
        expect((await tasks({ statusKey: { $gt: 0 } })).statusCode).toBe(400);
        expect((await tasks({ cursor: { $ne: '' } })).statusCode).toBe(400);
    });

    it('answers no task to someone who may not list the tasks of the project', async () => {
        seedTask({ TaskName: 'Cart' });
        mockMayNotList.add(MEMBER);
        const res = await tasks({}, { as: MEMBER });
        expect([res.statusCode, res.body.data]).toEqual([200, { items: [], nextCursor: null }]);
    });
});
