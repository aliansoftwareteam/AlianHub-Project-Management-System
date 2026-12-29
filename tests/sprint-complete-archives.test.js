/* Completing a sprint archives its list, and its finished work still counts in every report. */
process.env.STORAGE_TYPE = 'server';
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/notification-count/controller', () => ({ unsetAllCounts: jest.fn(async () => true) }));
jest.mock('../Modules/Tasks/helpers/helper', () => ({ HandleHistory: jest.fn(async () => true) }));
jest.mock('../Modules/Tasks/helpers/task_class_Mongo', () => ({ taskMongo: { bulkMove: jest.fn() } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/accessWorld');
const { callRoute } = require('./fixtures/sprintRoutes');
const { velocityFor } = require('../Modules/AgileReports/velocity');
const { updateSprintFun, updateFolderFun } = require('../Modules/Sprints/controller');
const { getProjectDashboard } = require('../Modules/ProjectDashboard/controller');

const { CID, OWNER, P_OPEN, settle } = world;
const { seed, rows } = world.create(mockDb);
const { SPRINTS, TASKS } = SCHEMA_TYPE;
const id = (n) => `6d${String(n).padStart(22, '0')}`;
const RUNNING = id(1);
const PLAIN = id(2);
const DAY = 86400000;

const task = (n, sprintId, extra = {}) => mockDb.seed(TASKS, { _id: id(100 + n), TaskName: `T${n}`, ProjectID: P_OPEN, sprintId, isParentTask: true, deletedStatusKey: 0, statusType: 'close', points: 3, ...extra });
const taskKey = (n) => rows(TASKS).find((row) => String(row._id) === id(100 + n)).deletedStatusKey;
const list = (sprintId) => rows(SPRINTS).find((row) => String(row._id) === sprintId);
const complete = async () => (await callRoute('POST /api/v2/sprints/complete', { as: OWNER, body: { sprintId: RUNNING, incompleteDestination: 'backlog' } })).body;
const setStatus = async (sprintId, deletedStatusKey) => {
    const answer = await updateSprintFun({
        params: { id: sprintId },
        body: { companyId: CID, projectId: P_OPEN, updateObject: { $set: { deletedStatusKey } }, userData: { Employee_Name: 'Olivia' }, sprintName: 'S', projectData: { id: P_OPEN, ProjectName: 'Open' } },
    });
    await settle();
    return answer;
};
const dashboard = async () => {
    const res = { status() { return this; }, json(sent) { this.body = sent; return this; }, send(sent) { this.body = sent; return this; } };
    await getProjectDashboard({ params: { projectId: P_OPEN }, headers: { companyid: CID }, aud: CID, uid: OWNER, query: {} }, res);
    return res.body;
};

beforeEach(() => {
    jest.clearAllMocks();
    seed();
    mockDb.seed(SPRINTS, { _id: RUNNING, name: 'Sprint 1', projectId: P_OPEN, deletedStatusKey: 0, isScrum: true, state: 'active', commitment: { at: new Date(), points: 6, taskIds: [id(101), id(102)] }, startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY) });
    mockDb.seed(SPRINTS, { _id: PLAIN, name: 'Ideas', projectId: P_OPEN, deletedStatusKey: 0 });
    task(1, RUNNING);
    task(2, RUNNING);
    task(3, PLAIN);
});
afterEach(settle);

it('archives the list and leaves its tasks as they were', async () => {
    const answer = await complete();
    expect(answer.status).toBe(true);
    expect(answer.data).toMatchObject({ state: 'closed', deletedStatusKey: 2 });
    expect([taskKey(1), taskKey(2)]).toEqual([0, 0]);
});

it('goes to the trash with its folder, tasks too, and comes back with it', async () => {
    const FOLDER = id(9);
    mockDb.seed(SCHEMA_TYPE.FOLDERS, { _id: FOLDER, name: 'Q4', projectId: P_OPEN, deletedStatusKey: 0 });
    Object.assign(list(RUNNING), { folderId: FOLDER });
    await complete();
    const folder = async (deletedStatusKey, fromTrash = false) => {
        const { cascade } = await updateFolderFun({ companyId: CID, id: FOLDER, updateObject: { $set: { deletedStatusKey } }, projectData: { ProjectName: 'Open' }, userData: { Employee_Name: 'Olivia' }, fromTrash });
        await cascade;
        return [taskKey(1), taskKey(2)];
    };
    expect(await folder(2)).toEqual([0, 0]);
    expect(await folder(0)).toEqual([0, 0]);
    expect(await folder(1)).toEqual([1, 1]);
    expect(await folder(0, true)).toEqual([0, 0]);
    expect(list(RUNNING).deletedStatusKey).toBe(2);
});

it('still counts in velocity, the sprint report and the project dashboard', async () => {
    const before = await dashboard();
    await complete();
    expect((await velocityFor(CID, OWNER, P_OPEN)).sprints).toMatchObject([{ name: 'Sprint 1', committed: 6, completed: 6 }]);
    expect((await callRoute('GET /api/v2/sprints/report', { as: OWNER, query: { sprintId: RUNNING } })).body.data).toMatchObject({ state: 'closed', completed: { tasks: 2, points: 6 } });
    expect(before.status).toBe(true);
    expect(await dashboard()).toEqual(before);
});

it('keeps its tasks when it is brought back and archived by hand', async () => {
    await complete();
    expect((await setStatus(RUNNING, 0)).status).toBe(true);
    expect((await setStatus(RUNNING, 2)).status).toBe(true);
    expect([list(RUNNING).deletedStatusKey, list(RUNNING).state, taskKey(1)]).toEqual([2, 'closed', 0]);
});

it('still archives the tasks of any other list with it', async () => {
    expect((await setStatus(PLAIN, 2)).status).toBe(true);
    expect([list(PLAIN).deletedStatusKey, taskKey(3)]).toEqual([2, 4]);
});
