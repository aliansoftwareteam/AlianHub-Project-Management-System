require('./fixtures/mcpFlagsOff');
/* Task 046, MCP parity part 2: an agent whose token was created for it finishes, creates and batches work,
   reads a task's history and writes docs, as the person behind its token and no further. */
process.env.STORAGE_TYPE = 'server';
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (companyId, q, method) => mockDb.crud(companyId, q, method),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {}, keys: () => [], getTtl: () => 0, flushAll: () => {} } }));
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
jest.mock('../Modules/notification/prepare-notification-data/controllerV2', () => mockStub());
jest.mock('../Modules/Company/eventController', () => mockStub());
jest.mock('../Modules/Company/controller/updateCompany', () => mockStub());
jest.mock('../Modules/notification-count/controller', () => mockStub());
jest.mock('../Modules/MainChats/controller', () => mockStub());
jest.mock('../Modules/LogTime/controllerV2.js', () => mockStub());
jest.mock('../Modules/CustomField/controller', () => mockStub());
jest.mock('../utils/planHelper', () => mockStub());
jest.mock('../utils/commonFunctions.js', () => mockStub());
jest.mock('../common-storage/common-server.js', () => mockStub());
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Knowledge/ingest/events', () => ({ publishCommentChanged: jest.fn(), publish: jest.fn() }));
jest.mock('../Modules/Agents/triggers', () => ({ fromComment: jest.fn(async () => null) }));
jest.mock('../Config/jwt', () => ({ verifyCompanyMembership: jest.fn(async () => true) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/mcpManageWorld');
const mongoHelper = require('../Modules/Tasks/helpers/mongo_helper');
const server = require('../Modules/Mcp/server');

mongoHelper.getTotalSprintCount = async () => true;

const { OWNER, P_OPEN, TOKEN, TASKS_GRANT, settle, ctx } = world;
const { seed, rows, audits, rpcThrough } = world.create(mockDb);
const rpc = rpcThrough(server);

const AGENT_ID = '6f0000000000000000000a91';
const RUN_ID = '6f0000000000000000000a92';
const PC = '6f0000000000000000000a93';

/* The call a job's pass makes: the agent and run it was made for, held to the agent's own actions. */
const pass = () => ctx(OWNER, {
    actor: { kind: 'agent', userId: OWNER, agentId: AGENT_ID, agentName: 'Writer', runId: RUN_ID, viaAccount: 'personal', tokenId: TOKEN, computerId: PC, computerName: 'DESK-A' },
    token: { _id: TOKEN, userId: OWNER, scopes: ['read', 'write'], grants: [TASKS_GRANT], active: true, kind: 'run_pass', agentId: AGENT_ID, runId: RUN_ID, computerId: PC, computerName: 'DESK-A' },
});
const choose = (actionChoices) => { rows(SCHEMA_TYPE.AGENTS).find((a) => String(a._id) === AGENT_ID).actionChoices = actionChoices; };
const comments = () => rows(SCHEMA_TYPE.COMMENTS);
const proposalsFiled = () => rows(SCHEMA_TYPE.AGENT_PROPOSALS);

let fx;

beforeEach(() => {
    jest.clearAllMocks();
    fx = seed();
    rows(SCHEMA_TYPE.PROJECTS).forEach((project) => { project.agentPolicy = { done: 'yes' }; });
    [SCHEMA_TYPE.AGENTS, SCHEMA_TYPE.AGENT_PROPOSALS].forEach((type) => { mockDb.store[type] = []; });
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: AGENT_ID, name: 'Writer', ownerId: OWNER, runsOn: 'computer', autonomy: 2, projectIds: [P_OPEN], paused: false, deletedStatusKey: 0 });
});
afterEach(settle);
afterAll(() => { process.env.MCP_TOOLS_MANAGE = 'off'; });

describe('a job\'s pass is held to the person\'s choices on the server', () => {
    it('"self" lets a comment through, recorded with the PC', async () => {
        choose({ comment: 'self', read: 'self' });
        const out = await rpc(pass(), 'task.comment', { taskId: fx.top._id, body: 'Done.' });
        expect(out).toMatchObject({ ok: true });
        expect(comments()).toHaveLength(1);
        expect(audits('task.comment')[0]).toMatchObject({ actorName: expect.stringMatching(/ on DESK-A$/), meta: expect.objectContaining({ computerId: PC, runId: RUN_ID }) });
    });

    it('"ask" files the comment for a yes and writes nothing', async () => {
        choose({ comment: 'ask' });
        const out = await rpc(pass(), 'task.comment', { taskId: fx.top._id, body: 'Done.' });
        expect(out).toMatchObject({ pending: true });
        expect(comments()).toEqual([]);
        expect(proposalsFiled()).toHaveLength(1);
    });

    it('with no choices made yet, a read goes ahead and the first comment waits for a yes', async () => {
        expect(JSON.stringify(await rpc(pass(), 'task.get', { taskId: fx.top._id }))).not.toMatch(/Ask me|cannot wait|Never/);
        expect(await rpc(pass(), 'task.comment', { taskId: fx.top._id, body: 'Done.' })).toMatchObject({ pending: true });
        expect(comments()).toEqual([]);
        expect(proposalsFiled()).toHaveLength(1);
    });

    it('refuses every forbidden call sent straight to the server, and changes nothing', async () => {
        choose({ read: 'never', comment: 'never', tasks: 'never', draft: 'never', files: 'self', read_apps: 'self' });
        const before = JSON.stringify([rows(SCHEMA_TYPE.TASKS), comments()]);
        const calls = [
            ['task.get', { taskId: fx.top._id }],
            ['tasks.search', { query: 'OPN' }],
            ['task.comment', { taskId: fx.top._id, body: 'Sneaky' }],
            ['task.create', { projectId: P_OPEN, title: 'Sneaky' }],
            ['subtask.create', { taskId: fx.top._id, title: 'Sneaky' }],
        ];
        for (const [name, args] of calls) {
            // eslint-disable-next-line no-await-in-loop
            const out = await rpc(pass(), name, args);
            expect(JSON.stringify(out)).toMatch(/Never/);
        }
        expect(JSON.stringify([rows(SCHEMA_TYPE.TASKS), comments()])).toBe(before);
        expect(proposalsFiled()).toEqual([]);
    });

    it('"ask" on a read refuses it with the reason', async () => {
        choose({ read: 'ask' });
        expect(JSON.stringify(await rpc(pass(), 'task.get', { taskId: fx.top._id }))).toMatch(/cannot wait for a yes/);
    });

    it('a choice changed mid-job holds from the next call', async () => {
        choose({ comment: 'self' });
        expect(await rpc(pass(), 'task.comment', { taskId: fx.top._id, body: 'One' })).toMatchObject({ ok: true });
        choose({ comment: 'never' });
        expect(JSON.stringify(await rpc(pass(), 'task.comment', { taskId: fx.top._id, body: 'Two' }))).toMatch(/Never/);
        expect(comments()).toHaveLength(1);
    });

    it('leaves a connection that is not a job\'s pass to today\'s rules', async () => {
        choose({ comment: 'never' });
        expect(await rpc(ctx(OWNER), 'task.comment', { taskId: fx.top._id, body: 'Mine' })).toMatchObject({ ok: true });
    });
});
