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
jest.mock('../Modules/Audit/recorder', () => ({ recordAuditFromReq: jest.fn() }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const logger = require('../Config/loggerConfig');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { epicCaller } = require('./fixtures/epicRoutes');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const call = epicCaller({ companyId: C, uid: OWNER });
const oid = () => new mongoose.Types.ObjectId().toString();

let project;
let sprint;
const seedEpic = (name, extra = {}) => mockDb.seed(SCHEMA_TYPE.EPICS, { _id: oid(), name, ProjectID: String(project._id), status: 'open', deletedStatusKey: 0, taskCount: 0, completedCount: 0, ...extra });
const seedTask = (epic, extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName: 'Work', ProjectID: String(project._id), sprintId: String(sprint._id), statusType: 'active', deletedStatusKey: 0, AssigneeUserId: [], ...(epic ? { epicId: String(epic._id) } : {}), ...extra,
});
const lines = () => mockDb.store[SCHEMA_TYPE.HISTORY] || [];
const assign = (task, epic, body = {}) => call('POST /api/v2/epics/assign', { body: { taskId: String(task._id), epicId: epic ? String(epic._id) : null, ...body } });
const assignMany = (tasks, epic) => call('POST /api/v2/epics/assign-many', { body: { taskIds: tasks.map((task) => String(task._id)), epicId: epic ? String(epic._id) : null } });

beforeEach(() => {
    myCache.flushAll();
    logger.error.mockClear();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.USERS, { _id: OWNER, Employee_Name: 'Priya <i>S</i>' });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    project = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: true, AssigneeUserId: [OWNER] });
    sprint = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Open', projectId: String(project._id) });
});

describe('the history of a task and its epic', () => {
    it('tells who moved the task, from which epic and to which', async () => {
        const task = seedTask(seedEpic('Checkout'));
        expect((await assign(task, seedEpic('Billing'))).statusCode).toBe(200);
        expect(lines()).toHaveLength(1);
        expect(lines()[0]).toMatchObject({ Type: 'task', Key: 'Task_Epic', UserId: OWNER, ProjectId: String(project._id), TaskId: String(task._id) });
        expect(lines()[0].Message).toMatch(/from <b>Checkout<\/b> to <b>Billing<\/b>/);
    });

    it('says "No epic" for a task that had none or has none now', async () => {
        const epic = seedEpic('Checkout');
        await assign(seedTask(null), epic);
        await assign(seedTask(epic), null);
        expect(lines().map((line) => line.Message)).toEqual([
            expect.stringMatching(/from <b>No epic<\/b> to <b>Checkout<\/b>/),
            expect.stringMatching(/from <b>Checkout<\/b> to <b>No epic<\/b>/),
        ]);
    });

    it('escapes the names, which the history shows as HTML', async () => {
        await assign(seedTask(null), seedEpic('<img src=x onerror=alert(1)>'));
        expect(lines()[0].Message).not.toMatch(/<img|<i>/);
    });

    it('names the signed-in person, whoever the body names', async () => {
        await assign(seedTask(null), seedEpic('Checkout'), { userData: { id: oid(), Employee_Name: 'Someone else' } });
        expect(lines()[0].UserId).toBe(OWNER);
        expect(lines()[0].Message).not.toMatch('Someone else');
    });

    it('writes nothing when the task is put in the epic it is in, or the change is refused', async () => {
        const epic = seedEpic('Checkout');
        await assign(seedTask(epic), epic);
        expect((await assign(seedTask(null), seedEpic('Old', { deletedStatusKey: 2 }))).statusCode).toBe(409);
        expect(lines()).toHaveLength(0);
    });

    it('writes one line for each task a bulk change moved, with the epic each came from', async () => {
        const [a, b] = [seedEpic('Checkout'), seedEpic('Billing')];
        const [inA, inB, none] = [seedTask(a), seedTask(b), seedTask(null)];
        expect((await assignMany([inA, inB, none], b)).body.data).toEqual({ changed: 2 });
        expect(Object.fromEntries(lines().map((line) => [line.TaskId, line.Message.match(/from <b>(.*?)<\/b>/)[1]]))).toEqual({ [String(inA._id)]: 'Checkout', [String(none._id)]: 'No epic' });
    });

    it('writes a line for every task a deleted epic lets go', async () => {
        const epic = seedEpic('Checkout');
        const tasks = [seedTask(epic), seedTask(epic)];
        expect((await call('DELETE /api/v2/epics/:id', { params: { id: String(epic._id) } })).body.data).toEqual({ released: 2 });
        expect(lines().map((line) => line.TaskId).sort()).toEqual(tasks.map((task) => String(task._id)).sort());
        lines().forEach((line) => expect(line.Message).toMatch(/from <b>Checkout<\/b> to <b>No epic<\/b>/));
    });

    it('keeps the change when its line cannot be written', async () => {
        const task = seedTask(null);
        const epic = seedEpic('Checkout');
        const { crud } = mockDb;
        mockDb.crud = (company, query, method) => (query.type === SCHEMA_TYPE.HISTORY ? Promise.reject(new Error('history is down')) : crud(company, query, method));
        expect((await assign(task, epic)).statusCode).toBe(200);
        mockDb.crud = crud;
        expect(String(mockDb.store[SCHEMA_TYPE.TASKS].find((row) => String(row._id) === String(task._id)).epicId)).toBe(String(epic._id));
        expect(logger.error).toHaveBeenCalledWith(expect.stringMatching('history is down'));
    });
});

describe('what an epic route refuses', () => {
    const closed = () => mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Closed', isPrivateSpace: true, AssigneeUserId: [] });
    const MEMBER = 'a00000000000000000000003';

    beforeEach(() => {
        mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: MEMBER, roleType: 3, status: 2, isDelete: false });
        mockDb.store[SCHEMA_TYPE.PROJECTS][0].AssigneeUserId = [OWNER, MEMBER];
        const parent = mockDb.seed(SCHEMA_TYPE.RULES, { _id: oid(), key: 'task', isParent: true, roles: [{ key: 3, permission: true }] });
        mockDb.seed(SCHEMA_TYPE.RULES, { _id: oid(), key: 'task_create', isParent: false, parentId: String(parent._id), roles: [{ key: 3, permission: true }] });
    });

    it.each([
        ['assign', (task, epic) => ({ taskId: String(task._id), epicId: String(epic._id) })],
        ['assign-many', (task, epic) => ({ taskIds: [String(task._id)], epicId: String(epic._id) })],
    ])('%s names the epic when the epic is the one that cannot be opened, and the task when it is the task', async (route, body) => {
        const other = String(closed()._id);
        const hiddenEpic = await call(`POST /api/v2/epics/${route}`, { body: body(seedTask(null), seedEpic('Secret', { ProjectID: other })), as: MEMBER });
        expect([hiddenEpic.statusCode, hiddenEpic.body.statusText]).toEqual([404, 'Epic not found.']);
        const hiddenTask = await call(`POST /api/v2/epics/${route}`, { body: body(seedTask(null, { ProjectID: other }), seedEpic('Checkout')), as: MEMBER });
        expect([hiddenTask.statusCode, hiddenTask.body.statusText]).toEqual([404, 'Task not found.']);
    });

    it('empties a description set to null and refuses a null name', async () => {
        const epic = seedEpic('Checkout', { description: 'Old' });
        const put = (body) => call('PUT /api/v2/epics/:id', { params: { id: String(epic._id) }, body });
        expect((await put({ description: null })).body.data.description).toBe('');
        expect((await put({ name: null })).statusCode).toBe(400);
    });
});
