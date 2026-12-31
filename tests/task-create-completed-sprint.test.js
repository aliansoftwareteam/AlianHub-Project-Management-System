/* A new task is not taken by a completed sprint: the planning screen shows no such sprint, so the task would be lost to sight. */
process.env.STORAGE_TYPE = 'server';

const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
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
jest.mock('../utils/planHelper', () => mockStub());
jest.mock('../utils/commonFunctions.js', () => mockStub());
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../common-storage/common-server.js', () => mockStub());

const mongoHelper = require('../Modules/Tasks/helpers/mongo_helper');
const { CID, OWNER, MEMBER, OPEN_PROJECT } = require('./fixtures/taskWriteGuard');
const { SCHEMA_TYPE } = require('../Config/schemaType');

mongoHelper.getTotalSprintCount = async () => true;

const SPRINT = '6f0000000000000000000e01';

const STATUS_LIST = [{ key: 1, name: 'To Do', type: 'default_active', convertStatus: { key: 1, name: 'To Do', type: 'default_active' } }];
const TYPE_LIST = [{ key: 1, value: 'task', name: 'Task', taskCount: 0, convertType: { key: 1, value: 'task', name: 'Task' } }];
const USER = { Employee_Name: 'Max Member', id: MEMBER, companyOwnerId: OWNER };
const projectData = () => ({ _id: OPEN_PROJECT, id: OPEN_PROJECT, CompanyId: CID, ProjectName: 'Parity', ProjectCode: 'PAR', lastTaskId: 4, taskTypeCounts: TYPE_LIST, taskStatusData: STATUS_LIST });

const taskDoc = (extra = {}) => ({
    TaskName: 'Write the brief', TaskKey: '-', TaskType: 'task', TaskTypeKey: 1, ProjectID: OPEN_PROJECT, CompanyId: CID,
    status: { key: 1, text: 'To Do', type: 'default_active' }, isParentTask: true, ParentTaskId: '', Task_Leader: OWNER, sprintArray: { id: SPRINT, name: 'Sprint 1' },
    Task_Priority: 'MEDIUM', deletedStatusKey: 0, sprintId: SPRINT, statusType: 'default_active', statusKey: 1, AssigneeUserId: [], watchers: [], ...extra,
});

const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

const routesOf = (modulePath) => {
    const table = {};
    const register = (method) => (routePath, ...handlers) => { table[`${method} ${routePath}`] = handlers[handlers.length - 1]; };
    const app = { get: register('GET'), post: register('POST'), put: register('PUT'), patch: register('PATCH'), delete: register('DELETE'), use: register('USE') };
    require(modulePath).init(app);
    return table;
};
const ROUTES = routesOf('../Modules/Tasks/routes');
const CREATE = 'POST /api/v2/tasks';

const call = (route, body) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ code: 'no answer' }), 1000);
    const res = { statusCode: 200 };
    res.status = (code) => { res.statusCode = code; return res; };
    res.send = (answer) => { clearTimeout(timer); resolve({ code: res.statusCode, body: answer }); return res; };
    res.json = res.send;
    const [method, routePath] = route.split(' ');
    ROUTES[route]({ method, path: routePath, originalUrl: routePath, headers: { companyid: CID }, aud: CID, uid: MEMBER, body: JSON.parse(JSON.stringify(body)) }, res, () => {});
}).then(async (result) => { await settle(); return result; });

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    mockDb.calls.length = 0;
    jest.clearAllMocks();
    mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: OPEN_PROJECT, ProjectName: 'Parity', ProjectCode: 'PAR', CompanyId: CID, lastTaskId: 4, taskStatusData: STATUS_LIST, taskTypeCounts: TYPE_LIST });
    mockDb.seed(SCHEMA_TYPE.USERS, { _id: MEMBER, Employee_Name: 'Max Member' });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: MEMBER, roleType: 1, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: SPRINT, name: 'Sprint 1', projectId: OPEN_PROJECT, deletedStatusKey: 0 });
});


const create = (extra) => call(CREATE, { data: taskDoc(extra), user: USER, projectData: projectData(), indexObj: {} });
const saved = () => mockDb.calls.filter((c) => c.type === SCHEMA_TYPE.TASKS && ['save', 'insertMany'].includes(c.method)).length;
const setSprint = (state) => Object.assign(mockDb.store[SCHEMA_TYPE.SPRINTS][0], { isScrum: true, state });

test('a completed sprint refuses it and says why', async () => {
    setSprint('closed');
    expect(await create()).toMatchObject({ code: 409, body: { status: false, code: 'SPRINT_IS_COMPLETED', statusText: 'That sprint is already completed. Pick one that is still open.' } });
    expect(saved()).toBe(0);
});

test.each(['active', 'planned'])('a sprint that is %s takes it', async (state) => {
    setSprint(state);
    expect((await create()).body).toMatchObject({ status: true });
    expect(saved()).toBe(1);
});

/* A form, an inbox, a repeat, an import or an automation has nobody there to pick another list. */
describe('a task nobody is there to place', () => {
    const BACKLOG = '6f0000000000000000000e02';
    const { taskMongo } = require('../Modules/Tasks/helpers/task_class_Mongo');
    const make = async (extra) => {
        const data = taskDoc(extra);
        const result = await taskMongo.create({ data, user: USER, projectData: projectData(), indexObj: {} });
        await settle();
        return { result, data };
    };
    beforeEach(() => mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: BACKLOG, name: 'Backlog', projectId: OPEN_PROJECT, deletedStatusKey: 0, isBacklog: true }));

    test('goes to the backlog when its sprint is completed, out of the folder of that sprint', async () => {
        setSprint('closed');
        const { result, data } = await make({ folderObjId: '6f0000000000000000000f01' });
        expect(result.status).toBe(true);
        expect([String(data.sprintId), String(data.sprintArray.id), data.sprintArray.name, data.folderObjId]).toEqual([BACKLOG, BACKLOG, 'Backlog', undefined]);
    });

    test('stays in a sprint that is still open', async () => {
        setSprint('active');
        expect(String((await make()).data.sprintId)).toBe(SPRINT);
    });
});
