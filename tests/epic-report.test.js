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
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { epicCaller } = require('./fixtures/epicRoutes');
const { buildReport, MAX_DAYS } = require('../Modules/Epics/report');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const MEMBER_ROLE = 3;
const TODO = 1;
const DONE = 3;
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();

let project;
let openList;
let privateList;
let epic;

const seedTask = (extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName: 'Work', TaskKey: 'L-1', ProjectID: String(project._id), sprintId: String(openList._id), sprintArray: { id: String(openList._id), name: 'Open' },
    epicId: String(epic._id), statusKey: TODO, statusType: 'active', status: { text: 'To do' }, isParentTask: true, deletedStatusKey: 0, AssigneeUserId: [], tagsArray: [], relations: [], ...extra,
});
const report = async (options = {}) => (await call('GET /api/v2/epics/:id/report', { params: { id: String(epic._id) }, ...options }));

beforeEach(() => {
    myCache.flushAll();
    mockMayNotList.clear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    [MEMBER].forEach((userId) => mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType: MEMBER_ROLE, status: 2, isDelete: false }));
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: true, AssigneeUserId: [OWNER, MEMBER] });
    openList = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
    privateList = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Board only', projectId: String(project._id), private: true, AssigneeUserId: [OWNER] });
    epic = mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name: 'Checkout', ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, createdAt: new Date() });
});

const ZONE = 'Asia/Kolkata';
const NOW = new Date('2026-12-21T06:00:00Z');
const at = (iso) => new Date(iso);
const t = (id, extra = {}) => ({ _id: id, createdAt: at('2026-12-01T06:00:00Z'), statusType: 'active', ...extra });
const line = (TaskId, Key, iso) => ({ TaskId, Key, createdAt: at(iso) });
const run = (fields = {}) => buildReport({ epic: { createdAt: at('2026-12-01T06:00:00Z') }, tasks: [], history: [], zone: ZONE, now: NOW, ...fields });
const dayOf = (result, day) => result.days.find((row) => row.day === day);

describe('the epic report maths', () => {
    it('runs from the start date to today, or to the due date when that is later, with no numbers after today', () => {
        const result = run({ epic: { startDate: at('2026-12-10T00:00:00Z'), dueDate: at('2026-12-31T00:00:00Z') }, tasks: [t('a')] });
        expect([result.from, result.today, result.to]).toEqual(['2026-12-10', '2026-12-21', '2026-12-31']);
        expect(result.days).toHaveLength(22);
        expect(dayOf(result, '2026-12-22')).toEqual({ day: '2026-12-22', scope: null, done: null, remaining: null, scopePoints: null, donePoints: null });
    });

    it('starts at the earliest task without a start date, and at most 365 days back', () => {
        expect(run({ tasks: [t('a', { createdAt: at('2026-11-20T06:00:00Z') })] }).from).toBe('2026-11-20');
        const long = run({ tasks: [t('a', { createdAt: at('2024-01-01T06:00:00Z') })] });
        expect(long.days).toHaveLength(MAX_DAYS);
        expect(long.days[MAX_DAYS - 1].day).toBe('2026-12-21');
    });

    it('keeps today in range when the due date is more than a year away', () => {
        const result = run({ epic: { createdAt: at('2026-12-01T06:00:00Z'), dueDate: at('2028-03-01T00:00:00Z') }, tasks: [t('a')] });
        expect(result.from).toBe('2026-12-01');
        expect(result.days).toHaveLength(MAX_DAYS);
        expect(dayOf(result, '2026-12-21')).toMatchObject({ scope: 1, remaining: 1 });
        expect(result.due).toBe('2028-03-01');
    });

    it('cuts old days first and then far ones, so today stays in a range of 365 days', () => {
        const result = run({ epic: { startDate: at('2024-01-01T00:00:00Z'), dueDate: at('2029-01-01T00:00:00Z') }, tasks: [t('a')] });
        expect(result.days).toHaveLength(MAX_DAYS);
        expect(result.days[0].day).toBe('2025-12-22');
        expect(dayOf(result, '2026-12-21').scope).toBe(1);
    });

    it('reads the epic start and due as the calendar days they are, in any zone', () => {
        const result = run({ zone: 'America/New_York', epic: { startDate: at('2026-12-10T00:00:00Z'), dueDate: at('2026-12-31T00:00:00Z') }, tasks: [t('a')] });
        expect([result.from, result.due]).toEqual(['2026-12-10', '2026-12-31']);
    });

    it('reads days in the caller zone', () => {
        const late = t('a', { createdAt: at('2026-12-19T20:00:00Z') });
        expect(run({ tasks: [late], zone: 'Asia/Kolkata' }).from).toBe('2026-12-20');
        expect(run({ tasks: [late], zone: 'America/New_York' }).from).toBe('2026-12-19');
    });

    it('counts a task in scope from the later of its creation and its latest move into the epic', () => {
        const result = run({ tasks: [t('a'), t('b')], history: [line('b', 'Task_Epic', '2026-12-05T06:00:00Z'), line('b', 'Task_Epic', '2026-12-15T06:00:00Z')] });
        expect(dayOf(result, '2026-12-14').scope).toBe(1);
        expect(dayOf(result, '2026-12-15').scope).toBe(2);
    });

    it('counts done from the latest status line, and only while the task is closed', () => {
        const result = run({
            tasks: [t('a', { statusType: 'close' }), t('b', { statusType: 'active' })],
            history: [line('a', 'Task_Status', '2026-12-03T06:00:00Z'), line('a', 'Task_Status', '2026-12-20T06:00:00Z'), line('b', 'Task_Status', '2026-12-04T06:00:00Z')],
        });
        expect(dayOf(result, '2026-12-19')).toMatchObject({ scope: 2, done: 0, remaining: 2 });
        expect(dayOf(result, '2026-12-20')).toMatchObject({ scope: 2, done: 1, remaining: 1 });
        expect(result.days[result.days.length - 1]).toMatchObject({ day: '2026-12-21', done: 1, remaining: 1 });
    });

    it('sums points where tasks have them', () => {
        const result = run({ tasks: [t('a', { points: 3, statusType: 'close', updatedAt: at('2026-12-10T06:00:00Z') }), t('b', { points: 5 }), t('c')] });
        expect(dayOf(result, '2026-12-21')).toMatchObject({ scopePoints: 8, donePoints: 3 });
        expect(result.hasPoints).toBe(true);
        expect(run({ tasks: [t('c')] }).hasPoints).toBe(false);
    });

    it('forecasts from the close rate of the last 14 days', () => {
        const closed = (id, iso) => t(id, { statusType: 'close', updatedAt: at(iso) });
        const result = run({ tasks: [closed('a', '2026-12-20T06:00:00Z'), closed('b', '2026-12-10T06:00:00Z'), closed('c', '2026-11-01T06:00:00Z'), t('d'), t('e')] });
        expect(result.rate).toBeCloseTo(2 / 14);
        expect(result.remaining).toBe(2);
        expect(result.forecast).toBe('2027-01-04');
    });

    it('does not round a whole number of days up', () => {
        const rows = (n, extra) => Array.from({ length: n }, (_, i) => t(`${extra ? 'closed' : 'open'}${i}`, extra));
        const closed = rows(17, { statusType: 'close', updatedAt: at('2026-12-20T06:00:00Z') });
        expect(run({ tasks: [...closed, ...rows(17)] }).forecast).toBe('2027-01-04');
        expect(run({ tasks: [...closed, ...rows(18)] }).forecast).toBe('2027-01-05');
    });

    it('has no forecast when nothing closed lately or nothing remains', () => {
        expect(run({ tasks: [t('a')] }).forecast).toBeNull();
        expect(run({ tasks: [t('a', { statusType: 'close', updatedAt: at('2026-12-20T06:00:00Z') })] }).forecast).toBeNull();
    });
});

describe('GET /api/v2/epics/:id/report', () => {
    it('reports the tasks in the epic now, ending on today with the epic progress', async () => {
        seedTask({ TaskName: 'Cart' });
        seedTask({ TaskName: 'Receipt', statusKey: DONE, statusType: 'close' });
        seedTask({ TaskName: 'Trashed', deletedStatusKey: 1 });
        seedTask({ TaskName: 'No epic', epicId: undefined });
        const res = await report();
        expect(res.statusCode).toBe(200);
        const last = res.body.data.days[res.body.data.days.length - 1];
        expect(last).toMatchObject({ scope: 2, done: 1, remaining: 1 });
    });

    it('leaves out tasks in lists hidden from the caller', async () => {
        seedTask({ TaskName: 'Cart' });
        seedTask({ TaskName: 'Private', sprintId: String(privateList._id) });
        const days = (await report({ as: MEMBER })).body.data.days;
        expect(days[days.length - 1].scope).toBe(1);
    });

    it('gives no days to someone who may not list tasks', async () => {
        seedTask({ TaskName: 'Cart' });
        mockMayNotList.add(MEMBER);
        const data = (await report({ as: MEMBER })).body.data;
        expect(data.days).toEqual([]);
        expect(data.forecast).toBeNull();
    });

    it('refuses someone outside the project', async () => {
        mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: 'a00000000000000000000009', roleType: MEMBER_ROLE, status: 2, isDelete: false });
        expect((await report({ as: 'a00000000000000000000009' })).statusCode).not.toBe(200);
    });
});

describe('the epics list with the no-epic count', () => {
    const list = (query, as = OWNER) => call('GET /api/v2/epics', { query: { projectId: String(project._id), ...query }, as });
    it('counts the tasks in no epic only when asked, leaving out deleted ones and lists hidden from the caller', async () => {
        seedTask({ TaskName: 'In the epic' });
        seedTask({ TaskName: 'Loose', epicId: null });
        seedTask({ TaskName: 'Never in one', epicId: undefined });
        seedTask({ TaskName: 'Deleted', epicId: null, deletedStatusKey: 1 });
        seedTask({ TaskName: 'Private', epicId: null, sprintId: String(privateList._id) });
        expect((await list({})).body.noEpic).toBeUndefined();
        expect((await list({ noEpic: '1' })).body.noEpic).toEqual({ taskCount: 3 });
        expect((await list({ noEpic: '1' }, MEMBER)).body.noEpic).toEqual({ taskCount: 2 });
        expect((await list({ noEpic: '1', archived: '1' })).body.noEpic).toBeUndefined();
    });
});
