const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {} } }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));
jest.mock('../Config/permissionGuard', () => ({ getRoleType: async () => 3, isPrivileged: () => false }));
jest.mock('../Modules/Agents/actions', () => ({ perform: jest.fn(async () => ({ result: { commentId: '6f00000000000000000c0001' } })) }));
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => ({ handleNotificationtFun: jest.fn(async () => true) }));
jest.mock('../socket/roomAccess', () => ({ toCompanyRoom: () => {} }));
jest.mock('../Config/notificationKey', () => ({ Notification_key: { TASK_NOTIFICATION: 'task_notification' } }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const runs = require('../Modules/Agents/runs');
const budget = require('../Modules/Agents/budget');
const computers = require('../Modules/Agents/computers');
const ctrl = require('../Modules/Agents/computersController');

const CID = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000003';
const PC_AGENT = '6f0000000000000000000a01';
const SERVER_AGENT = '6f0000000000000000000a02';
const TASK_ID = '6f0000000000000000000701';
const KEY_NAMES = ['AI_API_KEY', 'ANTHROPIC_API_KEY', 'DEEPSEEK_API_KEY', 'GOOGLE_API_KEY', 'OPENAI_COMPATIBLE_API_KEY'];
const NO_BUDGET = { ok: false, reason: 'Company agent budget reached ($0.00 of $0.01 this month).' };

const res = () => {
    const r = { code: 200, body: null, headers: {} };
    r.status = (c) => { r.code = c; return r; };
    r.send = (b) => { r.body = b; return r; };
    r.json = r.send;
    r.set = (k, v) => { r.headers[k] = v; return r; };
    return r;
};
const req = (over) => ({ headers: { companyid: CID }, aud: CID, params: {}, query: {}, body: {}, uid: ANNA, ...over });
const call = async (handler, request) => { const r = res(); await handler(request, r); return r; };
const agentRow = (id) => mockDb.store[SCHEMA_TYPE.AGENTS].find((a) => String(a._id) === id);

const savedKeys = {};
let budgetCheck;

beforeAll(() => {
    require('../Modules/AICore/persistence').useInMemory();
    KEY_NAMES.forEach((name) => { savedKeys[name] = process.env[name]; delete process.env[name]; });
});

afterAll(() => {
    KEY_NAMES.forEach((name) => { if (savedKeys[name] !== undefined) process.env[name] = savedKeys[name]; });
});

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    budgetCheck = jest.spyOn(budget, 'check').mockResolvedValue(NO_BUDGET);
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: PC_AGENT, name: 'Writer', ownerId: ANNA, runsOn: 'computer', allowedActions: ['task.get', 'task.comment'], projectIds: ['6f0000000000000000000b01'], autonomy: 1, spendCapUsd: 0.01, spendMonth: { month: runs.monthKey(), usd: 5 } });
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: SERVER_AGENT, name: 'Server writer', ownerId: ANNA, runsOn: 'server', allowedActions: ['task.get'], autonomy: 1 });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: TASK_ID, TaskName: 'Write the intro', TaskKey: 'AH-7', ProjectID: '6f0000000000000000000b01' });
});

afterEach(() => budgetCheck.mockRestore());

describe('a PC job is paid by the person\'s own plan', () => {
    it('the same workspace refuses a server agent: there is no AI budget left', async () => {
        expect(KEY_NAMES.filter((name) => process.env[name])).toEqual([]);
        expect(await runs.canStart(agentRow(SERVER_AGENT), { trigger: 'assign', companyId: CID })).toEqual(NO_BUDGET);
    });

    it('a PC still takes and finishes the job, marked personal, and nothing is booked to the workspace', async () => {
        const agent = agentRow(PC_AGENT);
        expect(await runs.canStart(agent, { trigger: 'assign', companyId: CID, startedBy: ANNA })).toEqual({ ok: true, reason: '' });
        expect(budgetCheck).not.toHaveBeenCalled();

        const { run } = await runs.start(CID, { agent, taskId: TASK_ID, trigger: 'assign', startedBy: ANNA });
        expect(run).toMatchObject({ status: 'queued', viaAccount: 'personal', runsOn: 'computer', spend: { tokens: 0, usd: 0, billedToWorkspace: false } });

        const pc = (await computers.register(CID, { ownerId: ANNA, installId: 'install-aaaaaaaaaaaaaaaa', name: 'DESK-A', sessionId: null })).computer._id;
        expect((await call(ctrl.takeRun, req({ params: { id: String(run._id) }, body: { computerId: pc } }))).code).toBe(200);
        const handed = await call(ctrl.runPasses, req({ params: { id: String(run._id) }, body: { computerId: pc } }));
        expect(handed.code).toBe(200);
        expect(Object.keys(handed.body.data).sort()).toEqual(['left', 'mcpUrl', 'passes', 'rules']);
        const done = await call(ctrl.runState, req({ params: { id: String(run._id) }, body: { computerId: pc, state: 'done', result: 'The intro is written.' } }));
        expect(done.code).toBe(200);

        const row = mockDb.store[SCHEMA_TYPE.AGENT_RUNS][0];
        expect(row).toMatchObject({ status: 'done', viaAccount: 'personal', spend: { tokens: 0, usd: 0, billedToWorkspace: false }, reservedUsd: 0 });
        expect(mockDb.store[SCHEMA_TYPE.AI_USAGE] || []).toEqual([]);
        expect(agentRow(PC_AGENT).spendMonth).toEqual({ month: runs.monthKey(), usd: 5 });
        expect(budgetCheck).not.toHaveBeenCalled();
    });
});
