/* Task 081 PR 2: a list is filtered by epic with the query the web app builds, sent to the real
   task-find route, and a task that goes to another project leaves its epic. The handlers are the
   real ones over the fake database of the extra-list tests. */
process.env.STORAGE_TYPE = 'server';

const path = require('path');
const mockWorld = require('./fixtures/extraListsWorld').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, query, method) => mockWorld.crud(companyId, query, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0 } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
const mockStub = () => new Proxy({}, {
    get: (target, name) => {
        if (name === 'then' || name === '__esModule') return undefined;
        target[name] = target[name] || jest.fn(() => Promise.resolve({}));
        return target[name];
    },
});
jest.mock('../Modules/Sprints/controller', () => mockStub());
jest.mock('../Modules/Tasks/helpers/handleNotification', () => mockStub());
jest.mock('../Modules/Company/eventController', () => mockStub());
jest.mock('../Modules/Company/controller/updateCompany', () => mockStub());
jest.mock('../Modules/notification-count/controller', () => mockStub());
jest.mock('../Modules/Comments/controller', () => mockStub());
jest.mock('../Modules/MainChats/controller', () => mockStub());
jest.mock('../Modules/LogTime/controllerV2.js', () => mockStub());
jest.mock('../Modules/CustomField/controller', () => mockStub());
jest.mock('../Modules/Audit/recorder', () => mockStub());
jest.mock('../utils/planHelper', () => mockStub());
jest.mock('../utils/commonFunctions.js', () => mockStub());
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../common-storage/common-server.js', () => mockStub());

const mongoose = require('mongoose');
const { COMPANY, uidOf, P, L, T, settle, routeCaller, routesOf } = require('./fixtures/extraListsWorld');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const socketEmitter = require('../event/socketEventEmitter');
const mongoHelper = require('../Modules/Tasks/helpers/mongo_helper');
const { taskMongo } = require('../Modules/Tasks/helpers/task_class_Mongo');
const { cleanFilterRow } = require('../Modules/Project/helpers/viewSettings');
const Q = require('../frontend/src/store/ProjectData/taskQueries');
const {
    EPIC_FILTER_OPTION, EPIC_COMPARISONS, NO_EPIC, epicCondition, epicFilterValues,
} = require('../frontend/src/views/Projects/composables/epicFilter');

mongoHelper.getTotalSprintCount = async () => true;

const call = routeCaller(routesOf(path.join(__dirname, '../Modules/Tasks/routes')));
const { stored, rows, task } = mockWorld;

const hex = (kind, n) => `6f${'0'.repeat(19)}${kind}${n.toString(16).padStart(2, '0')}`;
const E = { CHECKOUT: hex('f', 1), SEARCH: hex('f', 2), ARCHIVED: hex('f', 3), THERE: hex('f', 4) };
const CLOSED_TASK = hex('b', 0x30);
const OPEN_TASK = hex('b', 0x31);
const OPEN_CHILD = hex('b', 0x32);
const IS = ':';
const IS_NOT = ':!=';

const USER = { id: uidOf.OWNER, Employee_Name: 'Olive Owner', companyOwnerId: uidOf.OWNER };
const STATUS_LIST = [
    { key: 1, name: 'To Do', type: 'default_active', convertStatus: { key: 1, name: 'To Do', type: 'default_active' } },
    { key: 2, name: 'Done', type: 'close', convertStatus: { key: 2, name: 'Done', type: 'close' } },
];
const TYPE_LIST = [{ key: 1, value: 'task', name: 'Task', taskCount: 0, convertType: { key: 1, value: 'task', name: 'Task' } }];
const projectOf = (id) => ({ id, _id: id, ProjectName: `Project ${id.slice(-2)}`, ProjectCode: 'PRJ', taskStatusData: STATUS_LIST, taskTypeCounts: TYPE_LIST });
const listOf = (id) => ({ id, name: `List ${id.slice(-2)}` });

const epic = (_id, projectId, extra = {}) => mockWorld.db().seed(SCHEMA_TYPE.EPICS, {
    _id, name: `Epic ${_id.slice(-2)}`, ProjectID: projectId, status: 'open', deletedStatusKey: 0, taskCount: 0, completedCount: 0, ...extra,
});
const inEpic = (taskId, epicId) => { stored(taskId).epicId = new mongoose.Types.ObjectId(epicId); };
const epicOf = (taskId) => (stored(taskId).epicId ? String(stored(taskId).epicId) : null);
const counts = (epicId) => {
    const row = rows(SCHEMA_TYPE.EPICS).find((item) => String(item._id) === epicId);
    return [row.taskCount, row.completedCount];
};
const epicsAnnounced = () => socketEmitter.emit.mock.calls.map(([, payload]) => payload).filter((payload) => payload.module === 'epics').map((payload) => payload.data);
/* What the open lists were told about the task's epic: [null] when it left it, nothing when it kept it. */
const epicTold = (taskId) => socketEmitter.emit.mock.calls
    .filter(([name, payload]) => name === 'update' && payload.module === 'task' && payload.data && String(payload.data._id) === taskId)
    .map(([, payload]) => payload.updatedFields || {})
    .filter((fields) => 'epicId' in fields)
    .map((fields) => fields.epicId);
/* [project, who, from, to] of each history line on the task's epic. */
const epicLines = (taskId) => rows(SCHEMA_TYPE.HISTORY).filter((row) => row.Key === 'Task_Epic' && String(row.TaskId) === taskId)
    .map((row) => [String(row.ProjectId), row.UserId, ...row.Message.match(/from <b>(.*?)<\/b> to <b>(.*?)<\/b>/).slice(1)]);
const leftCheckout = [P.OPEN, uidOf.OWNER, 'Epic 01', 'No epic'];
const copies = (known) => rows(SCHEMA_TYPE.TASKS).filter((row) => !known.includes(String(row._id)));

beforeEach(() => {
    mockWorld.reset();
    jest.clearAllMocks();
    epic(E.CHECKOUT, P.HOME, { taskCount: 2, completedCount: 1 });
    epic(E.SEARCH, P.HOME);
    epic(E.ARCHIVED, P.HOME, { status: 'done', deletedStatusKey: 2, taskCount: 1 });
    epic(E.THERE, P.OPEN);
});

describe('the query a filter row on the epic builds', () => {
    test.each([
        ['is one epic', [E.CHECKOUT], IS, { epicId: { objId: { $in: [E.CHECKOUT] } } }],
        ['is one of several epics', [E.CHECKOUT, E.SEARCH, E.CHECKOUT], IS, { epicId: { objId: { $in: [E.CHECKOUT, E.SEARCH] } } }],
        ['is No epic', [NO_EPIC], IS, { epicId: null }],
        ['is an epic or No epic', [E.CHECKOUT, NO_EPIC], IS, { $or: [{ epicId: { objId: { $in: [E.CHECKOUT] } } }, { epicId: null }] }],
        ['is not an epic', [E.CHECKOUT], IS_NOT, { epicId: { objId: { $nin: [E.CHECKOUT] } } }],
        ['is not No epic', [NO_EPIC], IS_NOT, { epicId: { $ne: null } }],
        ['is not an epic and not No epic', [E.CHECKOUT, NO_EPIC], IS_NOT, { $and: [{ epicId: { objId: { $nin: [E.CHECKOUT] } } }, { epicId: { $ne: null } }] }],
    ])('%s', (_label, values, comparison, expected) => {
        expect(epicCondition(values, comparison)).toEqual(expected);
    });

    test('leaves out a value that is not an epic id, and is nothing when no value is left', () => {
        expect(epicCondition([E.CHECKOUT, '$where', 'abc', 7], IS)).toEqual({ epicId: { objId: { $in: [E.CHECKOUT] } } });
        expect(epicCondition(['$where'], IS)).toBeNull();
        expect(epicCondition([], IS_NOT)).toBeNull();
        expect(epicCondition(undefined, IS)).toBeNull();
    });

    test('offers "is" and "is not" only', () => {
        expect(EPIC_COMPARISONS.map((comparison) => comparison.value)).toEqual([IS, IS_NOT]);
    });
});

describe('the values a filter row on the epic offers', () => {
    const t = (key, named) => (named ? `${key}:${named.name}` : key);

    test('are the live epics in their order, then the archived ones, then No epic', () => {
        const values = epicFilterValues({
            live: [{ _id: E.SEARCH, name: 'Search', color: '#112233' }, { _id: E.CHECKOUT, name: 'Checkout' }],
            archived: [{ _id: E.ARCHIVED, name: 'Old launch', color: '#445566' }],
        }, t);

        expect(values).toEqual([
            { finalValue: E.SEARCH, name: 'Search', color: '#112233' },
            { finalValue: E.CHECKOUT, name: 'Checkout', color: '' },
            { finalValue: E.ARCHIVED, name: 'Epics.archived_name:Old launch', color: '#445566', archived: true },
            { finalValue: NO_EPIC, name: 'Epics.no_epic', none: true },
        ]);
    });

    test('are No epic alone in a project with no epic', () => {
        expect(epicFilterValues(undefined, t)).toEqual([{ finalValue: NO_EPIC, name: 'Epics.no_epic', none: true }]);
    });
});

describe('a saved view', () => {
    const row = (name, extra = {}) => ({ name, comparison: { value: IS, name: 'Is' }, values: [E.CHECKOUT, NO_EPIC], condition: '&&', date: '', ...extra });

    test('keeps a filter row on the epic, "is not" included', () => {
        expect(cleanFilterRow(row({ ...EPIC_FILTER_OPTION }))).toEqual({
            name: { ...EPIC_FILTER_OPTION }, comparison: { value: IS, name: 'Is' }, values: [E.CHECKOUT, NO_EPIC], condition: '&&', date: '',
        });
        expect(cleanFilterRow(row({ ...EPIC_FILTER_OPTION }, { comparison: { value: IS_NOT, name: 'Not_Equals_To' } })).comparison.value).toBe(IS_NOT);
    });

    test.each([
        ['another field', { ...EPIC_FILTER_OPTION, value: 'statusKey', filterOn: 'statusKey' }],
        ['another field to match on', { ...EPIC_FILTER_OPTION, filterOn: 'ProjectID' }],
    ])('drops an epic row that names %s', (_label, name) => {
        expect(cleanFilterRow(row(name))).toBeNull();
    });
});

describe('the rows of a list filtered by epic', () => {
    const find = (values, comparison = IS) => call('POST /api/v1/task/find', uidOf.OWNER, {
        body: { findQuery: [{ $match: { ...Q.sprintTaskMatch({ pid: P.HOME, sprintId: L.HOME }), $and: [{ $and: [epicCondition(values, comparison)] }] } }] },
    });
    const idsOf = async (values, comparison) => {
        const res = await find(values, comparison);
        expect(res.code).toBe(200);
        return res.body.map((item) => String(item._id)).sort();
    };
    const sentToTheDatabase = () => {
        const found = [];
        const walk = (value) => {
            if (!value || typeof value !== 'object' || value._bsontype) return;
            if (Array.isArray(value)) { value.forEach(walk); return; }
            Object.entries(value).forEach(([key, inner]) => { if (key === 'epicId') found.push(inner); else walk(inner); });
        };
        mockWorld.db().calls.filter((sent) => sent.type === SCHEMA_TYPE.TASKS && sent.method === 'aggregate').forEach((sent) => walk(sent.data));
        return found;
    };

    beforeEach(() => {
        inEpic(T.TASK, E.CHECKOUT);
        inEpic(T.SECOND, E.ARCHIVED);
    });

    test('are the tasks of that epic, matched as the ObjectId a task stores', async () => {
        expect(await idsOf([E.CHECKOUT])).toEqual([T.TASK]);

        const [match] = sentToTheDatabase();
        expect(match.$in).toHaveLength(1);
        expect(match.$in[0]).toBeInstanceOf(mongoose.Types.ObjectId);
        expect(String(match.$in[0])).toBe(E.CHECKOUT);
    });

    test('are the tasks with no epic for No epic, a task that never had one included', async () => {
        stored(T.ARCHIVED).deletedStatusKey = 0;
        stored(T.ARCHIVED).epicId = null;

        expect(await idsOf([NO_EPIC])).toEqual([T.SUBTASK, T.ARCHIVED].sort());
    });

    test('are the tasks of an archived epic too', async () => {
        expect(await idsOf([E.ARCHIVED])).toEqual([T.SECOND]);
    });

    test('are both for an epic or No epic', async () => {
        expect(await idsOf([E.CHECKOUT, NO_EPIC])).toEqual([T.TASK, T.SUBTASK]);
    });

    test('are every other task for "is not", the ones with no epic included', async () => {
        expect(await idsOf([E.CHECKOUT], IS_NOT)).toEqual([T.SECOND, T.SUBTASK].sort());
    });

    test('are the tasks in any epic for "is not No epic"', async () => {
        expect(await idsOf([NO_EPIC], IS_NOT)).toEqual([T.TASK, T.SECOND].sort());
        expect(await idsOf([E.CHECKOUT, NO_EPIC], IS_NOT)).toEqual([T.SECOND]);
    });
});

describe('a task that goes to another project', () => {
    const move = async (taskId, projectId, sprintId) => {
        const row = stored(taskId);
        const res = await taskMongo.moveTask({
            companyId: COMPANY, projectData: projectOf(projectId), sprintObj: listOf(sprintId), moveTaskId: taskId, oldSprintObj: listOf(String(row.sprintId)),
            oldProject: projectOf(String(row.ProjectID)), isSubTask: false, assignee: [], watcher: [], userData: USER,
        });
        await settle();
        return res;
    };

    beforeEach(() => {
        inEpic(T.TASK, E.CHECKOUT);
        task(CLOSED_TASK, P.HOME, L.HOME, { statusType: 'close', statusKey: 2, status: { key: 2, text: 'Done', type: 'close' }, epicId: new mongoose.Types.ObjectId(E.CHECKOUT) });
    });

    test('leaves its epic when it is moved: the epic counts one task less and its project is told', async () => {
        const res = await move(T.TASK, P.OPEN, L.OPEN);

        expect(res.status).toBe(true);
        expect(String(stored(T.TASK).ProjectID)).toBe(P.OPEN);
        expect(epicOf(T.TASK)).toBeNull();
        expect('epicId' in stored(T.TASK)).toBe(false);
        expect(epicTold(T.TASK)).toEqual([null]);
        expect(counts(E.CHECKOUT)).toEqual([1, 1]);
        expect(epicsAnnounced()).toEqual([{ _id: E.CHECKOUT, ProjectID: P.HOME }]);
        expect(epicLines(T.TASK)).toEqual([leftCheckout]);
    });

    test('takes a done task off the epic\'s done count too', async () => {
        await move(CLOSED_TASK, P.OPEN, L.OPEN);

        expect(epicOf(CLOSED_TASK)).toBeNull();
        expect(counts(E.CHECKOUT)).toEqual([1, 0]);
    });

    test('takes its subtasks out of their epics with it', async () => {
        inEpic(T.SUBTASK, E.SEARCH);
        rows(SCHEMA_TYPE.EPICS).find((row) => row._id === E.SEARCH).taskCount = 1;

        await move(T.TASK, P.OPEN, L.OPEN);

        expect([epicOf(T.TASK), epicOf(T.SUBTASK)]).toEqual([null, null]);
        expect(counts(E.SEARCH)).toEqual([0, 0]);
        expect([epicLines(T.TASK), epicLines(T.SUBTASK)]).toEqual([[leftCheckout], [[P.OPEN, uidOf.OWNER, 'Epic 02', 'No epic']]]);
        expect(epicsAnnounced().map((data) => data._id).sort()).toEqual([E.CHECKOUT, E.SEARCH]);
    });

    test('keeps its epic when it only changes list', async () => {
        await move(T.TASK, P.HOME, L.HOME_SECOND);

        expect(String(stored(T.TASK).sprintId)).toBe(L.HOME_SECOND);
        expect(epicOf(T.TASK)).toBe(E.CHECKOUT);
        expect(epicTold(T.TASK)).toEqual([]);
        expect(epicLines(T.TASK)).toEqual([]);
        expect(counts(E.CHECKOUT)).toEqual([2, 1]);
        expect(epicsAnnounced()).toEqual([]);
    });

    test('leaves its epic when it becomes a subtask of a task there', async () => {
        task(OPEN_TASK, P.OPEN, L.OPEN);

        await taskMongo.convertToSubTask({
            companyId: COMPANY, projectData: projectOf(P.OPEN), sprintId: L.OPEN, selectedTaskId: T.TASK, taskId: OPEN_TASK, oldProject: projectOf(P.HOME), isSubTask: false, userData: USER,
        });
        await settle();

        expect(String(stored(T.TASK).ProjectID)).toBe(P.OPEN);
        expect(epicOf(T.TASK)).toBeNull();
        expect(epicLines(T.TASK)).toEqual([leftCheckout]);
        expect(epicTold(T.TASK)).toEqual([null]);
        expect(counts(E.CHECKOUT)).toEqual([1, 1]);
        expect(epicsAnnounced()).toEqual([{ _id: E.CHECKOUT, ProjectID: P.HOME }]);
    });

    test('leaves its epic when a subtask becomes a task there, and keeps it when it becomes one in its own project', async () => {
        inEpic(T.SUBTASK, E.CHECKOUT);
        const toTask = async (projectId, sprintId) => {
            await taskMongo.convertToTask({ companyId: COMPANY, projectData: projectOf(projectId), taskId: T.SUBTASK, sprintObj: listOf(sprintId), oldProject: projectOf(P.HOME), userData: USER });
            await settle();
        };

        await toTask(P.HOME, L.HOME_SECOND);
        expect([stored(T.SUBTASK).isParentTask, epicOf(T.SUBTASK)]).toEqual([true, E.CHECKOUT]);
        expect(epicLines(T.SUBTASK)).toEqual([]);
        expect(epicsAnnounced()).toEqual([]);

        stored(T.SUBTASK).isParentTask = false;
        stored(T.SUBTASK).ParentTaskId = T.TASK;
        await toTask(P.OPEN, L.OPEN);
        expect(String(stored(T.SUBTASK).ProjectID)).toBe(P.OPEN);
        expect(epicOf(T.SUBTASK)).toBeNull();
        expect(epicLines(T.SUBTASK)).toEqual([leftCheckout]);
        expect(epicTold(T.SUBTASK)).toEqual([null]);
        expect(counts(E.CHECKOUT)).toEqual([1, 1]);
        expect(epicsAnnounced()).toEqual([{ _id: E.CHECKOUT, ProjectID: P.HOME }]);
    });

    test('by a merge: the subtasks of the merged task leave their epics, the kept task keeps its own', async () => {
        task(OPEN_TASK, P.OPEN, L.OPEN, { epicId: new mongoose.Types.ObjectId(E.THERE) });
        inEpic(T.SUBTASK, E.CHECKOUT);

        const res = await taskMongo.mergeTask({
            companyId: COMPANY, projectData: projectOf(P.OPEN), taskId: T.TASK, mergeTaskId: OPEN_TASK, oldProject: projectOf(P.HOME), isSubTask: true, userData: USER,
        });
        await settle();

        expect(res.status).toBe(true);
        expect(String(stored(T.SUBTASK).ProjectID)).toBe(P.OPEN);
        expect(String(stored(T.SUBTASK).ParentTaskId)).toBe(OPEN_TASK);
        expect(epicOf(T.SUBTASK)).toBeNull();
        expect(epicLines(T.SUBTASK)).toEqual([leftCheckout]);
        expect(epicTold(T.SUBTASK)).toEqual([null]);
        expect(epicOf(OPEN_TASK)).toBe(E.THERE);
        expect(counts(E.CHECKOUT)).toEqual([1, 1]);
        expect(epicsAnnounced()).toEqual([{ _id: E.CHECKOUT, ProjectID: P.HOME }]);
    });
});

describe('a copy of a task in an epic', () => {
    const KNOWN = [...Object.values(T), CLOSED_TASK, OPEN_TASK, OPEN_CHILD, `6f${'0'.repeat(19)}d02`];
    const duplicate = async (projectId, sprintId, extra = {}) => {
        const res = await taskMongo.duplicateTask({
            companyId: COMPANY, projectData: projectOf(projectId), sprintObj: listOf(sprintId), selectedTaskId: T.TASK, oldProject: projectOf(P.HOME), userData: USER,
            isSubTask: false, duplicateData: [], assignee: [], watcher: [], taskName: 'Copy', oldSprintObj: listOf(L.HOME), ...extra,
        });
        await settle();
        return res;
    };

    beforeEach(() => inEpic(T.TASK, E.CHECKOUT));

    test('in the same project is in that epic, which counts it and tells its project', async () => {
        const res = await duplicate(P.HOME, L.HOME_SECOND);

        expect(res.status).toBe(true);
        const [copy] = copies(KNOWN);
        expect(String(copy.epicId)).toBe(E.CHECKOUT);
        expect(counts(E.CHECKOUT)).toEqual([3, 1]);
        expect(epicsAnnounced()).toEqual([{ _id: E.CHECKOUT, ProjectID: P.HOME }]);
        expect(epicOf(T.TASK)).toBe(E.CHECKOUT);
    });

    test('in another project is in no epic, and the epic is left as it was', async () => {
        const res = await duplicate(P.OPEN, L.OPEN);

        expect(res.status).toBe(true);
        const [copy] = copies(KNOWN);
        expect(String(copy.ProjectID)).toBe(P.OPEN);
        expect(copy.epicId).toBeUndefined();
        expect(counts(E.CHECKOUT)).toEqual([2, 1]);
        expect(epicsAnnounced()).toEqual([]);
        expect(epicOf(T.TASK)).toBe(E.CHECKOUT);
    });

    test('is in no epic when the epic is archived, since an archived epic takes no task', async () => {
        inEpic(T.TASK, E.ARCHIVED);

        await duplicate(P.HOME, L.HOME_SECOND);

        const [copy] = copies(KNOWN);
        expect(copy.epicId).toBeUndefined();
        expect(counts(E.ARCHIVED)).toEqual([1, 0]);
        expect(epicsAnnounced()).toEqual([]);
    });

    test('carries the epic of each copied subtask with it, in the same project only', async () => {
        inEpic(T.SUBTASK, E.SEARCH);

        await duplicate(P.HOME, L.HOME_SECOND, { isSubTask: true });
        const here = copies(KNOWN);
        expect(here.map((copy) => String(copy.epicId)).sort()).toEqual([E.CHECKOUT, E.SEARCH]);
        expect(counts(E.SEARCH)).toEqual([1, 0]);

        await duplicate(P.OPEN, L.OPEN, { isSubTask: true });
        const there = copies([...KNOWN, ...here.map((copy) => String(copy._id))]);
        expect(there).toHaveLength(2);
        expect(there.map((copy) => copy.epicId)).toEqual([undefined, undefined]);
        expect(counts(E.SEARCH)).toEqual([1, 0]);
    });
});
