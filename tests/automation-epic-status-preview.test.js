const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/Agents/scope', () => ({ visibleProjectIds: jest.fn() }));
jest.mock('../Config/projectAccess', () => ({ canReadProject: jest.fn() }));
jest.mock('../Config/permissionGuard', () => ({
    getRoleType: jest.fn(),
    isPrivileged: (roleType) => roleType === 1 || roleType === 2,
    evaluatePermission: jest.fn(async () => true),
    isWritable: (value) => value === true || value === 1 || value === 2,
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const scope = require('../Modules/Agents/scope');
const guard = require('../Config/permissionGuard');
const { canReadProject } = require('../Config/projectAccess');
const ctrl = require('../Modules/Automations/controller');

const C = '6f0000000000000000000c01';
const PROJECT = '6f0000000000000000000a01';
const OWNER = '6f0000000000000000000001';

const DONE_EPIC = '6f00000000000000000e0001';
const OPEN_EPIC = '6f00000000000000000e0002';
const ARCHIVED_EPIC = '6f00000000000000000e0003';

const call = async (handler, { uid = OWNER, params = {}, body = {} } = {}) => {
    const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        send(payload) { this.body = payload; return this; },
    };
    await handler({ uid, params, body, headers: { companyid: C } }, res);
    return res;
};

const seedTask = (over = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    TaskName: 'Fix login', TaskKey: 'WEB-7', CompanyId: C, ProjectID: PROJECT, sprintId: 'sp1', isParentTask: true,
    deletedStatusKey: 0, statusType: 'in_progress', AssigneeUserId: [], Task_Leader: OWNER, createdAt: new Date(), updatedAt: new Date(), ...over,
});
const epicRule = (condition) => ({
    name: 'Epic check', version: 2, enabled: true, deletedStatusKey: 0, createdBy: OWNER,
    trigger: { type: 'event', event: 'task.created' }, scope: { allProjects: true, projectIds: [] }, conditions: condition,
    steps: [{ id: 's1', type: 'action', action: 'add_comment', config: { text: 'Epic is done' } }],
});

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    guard.getRoleType.mockImplementation(async () => 1);
    scope.visibleProjectIds.mockResolvedValue([PROJECT]);
    canReadProject.mockResolvedValue({ allowed: true });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, status: 2, isDelete: false, roleType: 1 });
    mockDb.seed(SCHEMA_TYPE.EPICS, { _id: DONE_EPIC, ProjectID: PROJECT, name: 'Checkout', status: 'done', deletedStatusKey: 0 });
    mockDb.seed(SCHEMA_TYPE.EPICS, { _id: OPEN_EPIC, ProjectID: PROJECT, name: 'Search', status: 'open', deletedStatusKey: 0 });
    mockDb.seed(SCHEMA_TYPE.EPICS, { _id: ARCHIVED_EPIC, ProjectID: PROJECT, name: 'Old', status: 'done', deletedStatusKey: 1 });
});

describe('a condition on the epic status in a dry run', () => {
    it('reads the status of the task\'s epic', async () => {
        const rule = mockDb.seed(SCHEMA_TYPE.AUTOMATION_RULES, epicRule({ op: 'eq', field: 'epicStatus', value: 'done' }));
        const inDone = seedTask({ epicId: DONE_EPIC });
        const inOpen = seedTask({ TaskKey: 'WEB-8', epicId: OPEN_EPIC });

        const done = await call(ctrl.dryRun, { params: { id: rule._id }, body: { taskId: inDone._id } });
        const open = await call(ctrl.dryRun, { params: { id: rule._id }, body: { taskId: inOpen._id } });

        expect(done.body.data.matched).toBe(true);
        expect(open.body.data.matched).toBe(false);
    });

    it('reads it for a condition step too', async () => {
        const rule = mockDb.seed(SCHEMA_TYPE.AUTOMATION_RULES, {
            ...epicRule({}),
            steps: [
                { id: 's1', type: 'condition', condition: { op: 'eq', field: 'epicStatus', value: 'done' } },
                { id: 's2', type: 'action', action: 'add_comment', config: { text: 'Epic is done' } },
            ],
        });
        const task = seedTask({ epicId: OPEN_EPIC });

        const { body } = await call(ctrl.dryRun, { params: { id: rule._id }, body: { taskId: task._id } });

        expect(body.data.actions.find((action) => action.id === 's2').wouldRun).toBe(false);
    });
});

describe('a condition on the epic status in a backtest', () => {
    beforeEach(() => {
        seedTask({ TaskKey: 'WEB-1', epicId: DONE_EPIC });
        seedTask({ TaskKey: 'WEB-2', epicId: OPEN_EPIC });
        seedTask({ TaskKey: 'WEB-3' });
        seedTask({ TaskKey: 'WEB-4', epicId: ARCHIVED_EPIC });
    });
    const matched = async (condition) => (await call(ctrl.backtest, { body: { rule: epicRule(condition) } })).body.data;

    it('counts the tasks whose epic has that status, and not those in an archived epic', async () => {
        const data = await matched({ op: 'eq', field: 'epicStatus', value: 'done' });
        expect(data.matched).toBe(1);
        expect(data.sample.map((task) => task.key)).toEqual(['WEB-1']);
    });

    it('reads a task with no epic, or an archived one, as not that status and as empty', async () => {
        expect((await matched({ op: 'neq', field: 'epicStatus', value: 'done' })).matched).toBe(3);
        expect((await matched({ op: 'empty', field: 'epicStatus' })).matched).toBe(2);
        expect((await matched({ op: 'notEmpty', field: 'epicStatus' })).matched).toBe(2);
    });
});
