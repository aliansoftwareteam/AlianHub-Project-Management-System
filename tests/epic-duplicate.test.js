const verified = require('./fixtures/verifiedRequest');
const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/taskListProjects', () => require('./fixtures/taskListRules').taskListHeldEverywhere());
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Project/helpers/projectHistory', () => ({ recordProjectCreated: jest.fn(async () => undefined) }));
jest.mock('../Modules/Project/helpers/projectQuota', () => ({ stepProjectCount: jest.fn(async () => undefined) }));
jest.mock('../Modules/Automations/engine/matcher', () => ({ invalidate: jest.fn() }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const { INLINE_TASK_LIMIT } = require('../Modules/ProjectDuplicate/rules');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const LEFT = 'a00000000000000000000009';
const oid = () => new mongoose.Types.ObjectId().toString();
const asId = (id) => new mongoose.Types.ObjectId(String(id));
const ALL = { tasks: true, assignees: true, dates: true };

const rowsOf = (type) => mockDb.store[type] || [];
const settle = async () => { for (let i = 0; i < 300; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

const duplicate = async (include = ALL) => {
    const table = {};
    const register = (method) => (path, ...handlers) => { table[`${method} ${path}`] = handlers.flat(); };
    require('../Modules/ProjectDuplicate/routes').init({ get: register('GET'), post: register('POST') });
    const res = { statusCode: 200 };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (payload) => { res.body = payload; return res; };
    res.send = res.json;
    const req = verified({ uid: OWNER, params: { id: project }, body: { name: 'Launch (copy)', include }, query: {}, headers: { companyid: C } });
    for (const handler of table['POST /api/v2/projects/:id/duplicate']) {
        let advanced = false;
        await handler(req, res, () => { advanced = true; });
        if (!advanced) break;
    }
    await settle();
    return res;
};
const copied = (res) => {
    const id = String(res.body.data.project._id);
    const ofCopy = (type) => rowsOf(type).filter((row) => String(row.ProjectID) === id);
    return { id, project: rowsOf(SCHEMA_TYPE.PROJECTS).find((row) => String(row._id) === id), epics: ofCopy(SCHEMA_TYPE.EPICS), tasks: ofCopy(SCHEMA_TYPE.TASKS) };
};
const named = (rows, name, field = 'name') => rows.find((row) => row[field] === name);

let project;
let list;
const seedEpic = (name, extra = {}) => String(mockDb.seed(SCHEMA_TYPE.EPICS, {
    _id: oid(), name, ProjectID: asId(project), color: '#112233', status: 'in_progress', priority: 'high', sortIndex: -1000, description: 'Why', deletedStatusKey: 0,
    ownerUserId: MEMBER, memberIds: [MEMBER, LEFT], links: [{ _id: oid(), title: 'Spec', url: 'https://example.test/spec' }],
    startDate: new Date('2026-01-05'), dueDate: new Date('2026-02-05'), createdBy: MEMBER, taskCount: 40, completedCount: 12, ...extra,
})._id);
const seedTask = (TaskName, epicId, extra = {}) => mockDb.seed(SCHEMA_TYPE.TASKS, {
    _id: oid(), TaskName, TaskKey: 'LAU-1', TaskType: 'task', TaskTypeKey: 1, ProjectID: asId(project), CompanyId: asId(C), sprintId: asId(list), sprintArray: { id: asId(list), name: 'Backlog' },
    status: { key: 1, text: 'To Do', type: 'default_active' }, statusKey: 1, statusType: 'default_active', isParentTask: true, ParentTaskId: '', deletedStatusKey: 0, AssigneeUserId: [],
    ...(epicId ? { epicId: asId(epicId) } : {}), ...extra,
});

beforeEach(() => {
    myCache.flushAll();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: MEMBER, roleType: 3, status: 2, isDelete: false });
    project = String(mockDb.seed(SCHEMA_TYPE.PROJECTS, {
        _id: oid(), ProjectName: 'Launch', ProjectCode: 'LAU', CompanyId: asId(C), isPrivateSpace: true, isGlobalPermission: true, AssigneeUserId: [OWNER, MEMBER],
        ProjectCurrency: { code: 'USD' }, taskStatusData: [], taskTypeCounts: [{ key: 1, value: 'task', name: 'Task', taskCount: 0 }], lastTaskId: 0, deletedStatusKey: 0,
    })._id);
    list = String(mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), name: 'Backlog', projectId: asId(project), private: false, deletedStatusKey: 0, tasks: 0 })._id);
});

describe('the epics of a duplicated project', () => {
    it('come along with new ids, and each task stays in its own epic', async () => {
        const [checkout, billing] = [seedEpic('Checkout'), seedEpic('Billing')];
        const parent = seedTask('Pay', checkout);
        seedTask('Pay by card', checkout, { isParentTask: false, ParentTaskId: String(parent._id), ancestors: [String(parent._id)], statusType: 'close' });
        seedTask('Invoice', billing);
        seedTask('Loose', null);
        const res = await duplicate();
        expect(res.statusCode).toBe(200);
        expect(res.body.data.counts).toMatchObject({ epics: 2, tasks: 4 });
        const copy = copied(res);
        expect(copy.epics.map((epic) => String(epic._id))).not.toEqual(expect.arrayContaining([checkout]));
        const epicOf = (task) => copy.epics.find((epic) => String(epic._id) === String(named(copy.tasks, task, 'TaskName').epicId))?.name;
        expect(['Pay', 'Pay by card', 'Invoice', 'Loose'].map(epicOf)).toEqual(['Checkout', 'Checkout', 'Billing', undefined]);
        expect(named(copy.epics, 'Checkout')).toMatchObject({ taskCount: 2, completedCount: 1 });
        expect(named(copy.epics, 'Billing')).toMatchObject({ taskCount: 1, completedCount: 0 });
    });

    it('keep what describes them, with links of their own', async () => {
        const source = seedEpic('Checkout');
        const [epic] = copied(await duplicate()).epics;
        expect(epic).toMatchObject({ name: 'Checkout', description: 'Why', color: '#112233', status: 'in_progress', priority: 'high', sortIndex: -1000, createdBy: OWNER, links: [{ title: 'Spec', url: 'https://example.test/spec' }] });
        expect(epic.links[0]._id).not.toBe(rowsOf(SCHEMA_TYPE.EPICS).find((row) => String(row._id) === source).links[0]._id);
    });

    it('name only people who are on the copy, and nobody when assignees stay behind', async () => {
        seedEpic('Checkout');
        seedEpic('Orphan', { ownerUserId: LEFT });
        const withPeople = copied(await duplicate()).epics;
        expect(named(withPeople, 'Checkout')).toMatchObject({ ownerUserId: MEMBER, memberIds: [MEMBER] });
        expect(named(withPeople, 'Orphan').ownerUserId).toBe('');
        const without = copied(await duplicate({ ...ALL, assignees: false })).epics;
        expect(named(without, 'Checkout')).toMatchObject({ ownerUserId: '', memberIds: [] });
    });

    it('leave their dates behind when dates are left out', async () => {
        seedEpic('Checkout');
        expect(copied(await duplicate()).epics[0].startDate).toEqual(new Date('2026-01-05'));
        expect(copied(await duplicate({ ...ALL, dates: false })).epics[0].startDate).toBeUndefined();
    });

    it('do not include an archived or deleted one, and its tasks come without an epic', async () => {
        const archived = seedEpic('Old', { deletedStatusKey: 2 });
        seedEpic('Gone', { deletedStatusKey: 1 });
        seedTask('Was in the old one', archived);
        const copy = copied(await duplicate());
        expect(copy.epics).toHaveLength(0);
        expect(copy.tasks[0].epicId).toBeUndefined();
    });

    it('come along empty when the tasks stay behind', async () => {
        seedTask('Pay', seedEpic('Checkout'));
        const copy = copied(await duplicate({ tasks: false, assignees: false, dates: false }));
        expect(copy.tasks).toHaveLength(0);
        expect(copy.epics[0]).toMatchObject({ name: 'Checkout', taskCount: 0, completedCount: 0 });
    });

    it('are the ones a saved view of the copy filters by', async () => {
        const checkout = seedEpic('Checkout');
        rowsOf(SCHEMA_TYPE.PROJECTS)[0].ProjectRequiredComponent = [{ id: 'v', keyName: 'ListView', name: 'List', settings: { filters: [{ field: 'epicId', value: checkout }] } }];
        const copy = copied(await duplicate());
        expect(copy.project.ProjectRequiredComponent[0].settings.filters[0].value).toBe(String(copy.epics[0]._id));
    });

    it('are the only ones a saved view of the copy filters by: one left behind goes from the filter, and a filter left with none goes too', async () => {
        const checkout = seedEpic('Checkout');
        const archived = seedEpic('Old', { deletedStatusKey: 2 });
        const byEpic = (...values) => ({ name: { value: 'epicId', name: 'epic', type: 'epic', filterOn: 'epicId' }, comparison: { value: ':', name: 'Is' }, values, condition: '&&', date: '' });
        const byStatus = { name: { value: 'statusKey', name: 'status', type: 'array', filterOn: 'statusKey' }, comparison: { value: ':', name: 'Is' }, values: [1], condition: '&&', date: '' };
        rowsOf(SCHEMA_TYPE.PROJECTS)[0].ProjectRequiredComponent = [
            { id: 'v', keyName: 'ListView', name: 'List', settings: { filters: [byEpic(checkout, archived, 'none')] } },
            { id: 'w', keyName: 'Kanban', name: 'Board', settings: { filters: [byEpic(archived), byStatus] } },
            { id: 'x', keyName: 'Table', name: 'Table' },
        ];
        const copy = copied(await duplicate());
        const [list, board, table] = copy.project.ProjectRequiredComponent;
        expect(list.settings.filters.map((row) => row.values)).toEqual([[String(copy.epics[0]._id), 'none']]);
        expect(board.settings.filters).toEqual([byStatus]);
        expect(table).toEqual({ id: 'x', keyName: 'Table', name: 'Table' });
        expect(rowsOf(SCHEMA_TYPE.PROJECTS)[0].ProjectRequiredComponent[0].settings.filters[0].values).toEqual([checkout, archived, 'none']);
    });

    it('are counted when the tasks are copied as a job', async () => {
        const checkout = seedEpic('Checkout');
        for (let i = 0; i <= INLINE_TASK_LIMIT; i += 1) seedTask(`Task ${i}`, checkout);
        const res = await duplicate();
        expect(res.body.data.job).not.toBeNull();
        for (let i = 0; i < 20 && copied(res).tasks.length <= INLINE_TASK_LIMIT; i += 1) await settle();
        await settle();
        expect(copied(res).epics[0].taskCount).toBe(INLINE_TASK_LIMIT + 1);
    });

    it('are taken back with everything else when the copy fails', async () => {
        seedTask('Pay', seedEpic('Checkout'));
        const { crud } = mockDb;
        mockDb.crud = (company, query, method) => (query.type === SCHEMA_TYPE.TASKS && method === 'insertMany' ? Promise.reject(new Error('disk full')) : crud(company, query, method));
        expect((await duplicate()).body.status).toBe(false);
        expect(rowsOf(SCHEMA_TYPE.EPICS)).toHaveLength(1);
    });
});
