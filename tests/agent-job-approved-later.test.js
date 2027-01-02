require('./fixtures/mcpFlagsOff');
/* A change a job on a computer asked for is the job's own, however long after the job the person says yes. */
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
jest.mock('../Modules/Knowledge/memory/publish', () => mockStub());
jest.mock('../Modules/Agents/triggers', () => ({ fromComment: jest.fn(async () => null), TRIGGER: { MENTION: 'mention', ASSIGN: 'assign' } }));
jest.mock('../Config/jwt', () => ({ verifyCompanyMembership: jest.fn(async () => true) }));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const world = require('./fixtures/mcpManageWorld');
const mongoHelper = require('../Modules/Tasks/helpers/mongo_helper');
const server = require('../Modules/Mcp/server');
const { resolveActor } = require('../Modules/Agents/actor');
const proposals = require('../Modules/Agents/proposals');
const undo = require('../Modules/Agents/undo');
const { revertRun } = require('../Modules/Agents/revert');
const { finishedJob } = require('../Modules/Agents/computerResults');

mongoHelper.getTotalSprintCount = async () => true;

const { CID, OWNER, MEMBER, P_OPEN, settle, ctx } = world;
const { seed, rows, audits, rpcThrough } = world.create(mockDb);
const rpc = rpcThrough(server);

const WRITER = '6f0000000000000000000a91';
const RUN_ID = '6f0000000000000000000a92';
const PC = '6f0000000000000000000a93';
const PASS = '6f0000000000000000000a94';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms);

const only = (type, id) => rows(type).find((row) => String(row._id) === id);
const comments = () => rows(SCHEMA_TYPE.COMMENTS).filter((row) => !row.isDeleted);
const choose = (comment) => { only(SCHEMA_TYPE.AGENTS, WRITER).actionChoices = { comment, read: 'self' }; };

let fx;

/* The call the job's pass makes, with the actor the server resolves from that pass. */
const byPass = async () => {
    const token = only(SCHEMA_TYPE.API_TOKENS, PASS);
    return ctx(MEMBER, { token, actor: await resolveActor({ uid: MEMBER, apiToken: token, mcp: true, headers: {} }) });
};
const askedToSay = async (body) => (await rpc(await byPass(), 'task.comment', { taskId: fx.top._id, body })).proposalId;
const jobEnded = (finishedAt) => {
    Object.assign(only(SCHEMA_TYPE.AGENT_RUNS, RUN_ID), { status: 'done', finishedAt });
    only(SCHEMA_TYPE.API_TOKENS, PASS).active = false;
};
const sayYes = (id, over = {}) => proposals.approve(CID, id, { decider: { kind: 'human', userId: MEMBER, personName: 'Mia Member' }, isPrivileged: false, ip: '', ...over });
const commentRows = () => audits('task.comment', 'applied');

beforeEach(() => {
    jest.clearAllMocks();
    fx = seed();
    rows(SCHEMA_TYPE.PROJECTS).forEach((project) => { project.agentPolicy = { done: 'yes' }; });
    [SCHEMA_TYPE.AGENTS, SCHEMA_TYPE.AGENT_RUNS, SCHEMA_TYPE.AGENT_PROPOSALS, SCHEMA_TYPE.API_TOKENS, SCHEMA_TYPE.AUDIT_LOGS].forEach((type) => { mockDb.store[type] = []; });
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: WRITER, name: 'Writer', ownerId: MEMBER, runsOn: 'computer', computerIds: [PC], autonomy: 2, projectIds: [], allowedActions: [], paused: false, deletedStatusKey: 0 });
    mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, {
        _id: RUN_ID, agentId: WRITER, agentName: 'Writer', helperIds: [], status: 'running', runsOn: 'computer', computerId: PC, startedBy: MEMBER,
        taskId: String(fx.top._id), projectId: P_OPEN, trigger: 'assigned', startedAt: ago(4 * DAY), takenAt: ago(4 * DAY), actions: [],
    });
    mockDb.seed(SCHEMA_TYPE.API_TOKENS, {
        _id: PASS, name: 'Writer', kind: 'run_pass', userId: MEMBER, agentId: WRITER, runId: RUN_ID, computerId: PC, computerName: 'DESK-A',
        agentAccount: { mode: 'personal', provider: 'claude-code' }, scopes: ['read', 'write'], grants: [], projectIds: [], allowedActions: [], active: true, expiresAt: new Date(Date.now() + 7 * DAY),
    });
});
afterEach(settle);
afterAll(() => { process.env.MCP_TOOLS_MANAGE = 'off'; });

describe('a change the person says yes to after the job has ended', () => {
    it('is recorded like one the job made by itself: its agent, its run and its computer', async () => {
        choose('self');
        await rpc(await byPass(), 'task.comment', { taskId: fx.top._id, body: 'Mine' });
        choose('ask');
        const asked = await askedToSay('Asked');
        jobEnded(ago(3 * DAY));
        expect((await sayYes(asked)).error).toBeUndefined();

        const [own, approved] = commentRows();
        const who = ({ actorId, actorName, meta }) => ({
            actorId, actorName, agentId: meta.agentId, agentName: meta.agentName, runId: meta.runId, computerId: meta.computerId, tokenId: meta.tokenId, onBehalfOf: meta.onBehalfOf, viaAccount: meta.viaAccount,
        });
        expect(who(approved)).toEqual(who(own));
        expect(who(approved)).toMatchObject({ agentId: WRITER, runId: RUN_ID, computerId: PC, actorName: expect.stringMatching(/^Mia Member via .* on DESK-A$/) });
        const [first, second] = comments();
        expect(second).toMatchObject({ message: 'Asked', agentId: WRITER, runId: RUN_ID, agentName: first.agentName });
    });

    it('can be undone from the moment it was made, though the job ended long before', async () => {
        choose('self');
        await rpc(await byPass(), 'task.comment', { taskId: fx.top._id, body: 'Mine' });
        commentRows()[0].createdAt = ago(4 * DAY);
        choose('ask');
        const asked = await askedToSay('Asked');
        jobEnded(ago(3 * DAY));
        await sayYes(asked);

        const person = { kind: 'human', userId: MEMBER };
        const [own, approved] = commentRows();
        expect(await undo.undoStateOf(CID, approved, person)).toMatchObject({ undoable: true, reason: '' });
        expect(await undo.undoStateOf(CID, own, person)).toMatchObject({ undoable: false, reason: undo.REASON.WINDOW_PASSED });
    });

    it('is listed among what its agent did in the job', async () => {
        choose('ask');
        const asked = await askedToSay('Asked');
        jobEnded(ago(HOUR));
        await sayYes(asked);
        const job = await finishedJob(CID, only(SCHEMA_TYPE.AGENT_RUNS, RUN_ID), rows(SCHEMA_TYPE.AUDIT_LOGS).filter((row) => row.meta && row.meta.runId === RUN_ID));
        expect(job.agents[0]).toMatchObject({ agentId: WRITER, actions: [{ action: 'task.comment', state: 'applied' }] });
    });

    it('goes with the job when its person takes the whole job back', async () => {
        choose('ask');
        const asked = await askedToSay('Asked');
        jobEnded(ago(HOUR));
        await sayYes(asked);
        expect(comments()).toHaveLength(1);
        expect(await revertRun(CID, RUN_ID, { actor: { kind: 'human', userId: MEMBER }, isPrivileged: false, ip: '' })).toMatchObject({ reverted: 1, failed: [] });
        expect(comments()).toEqual([]);
    });
});

describe('a question older than the pass that asked it', () => {
    const askedLongAgo = async () => {
        choose('ask');
        const asked = await askedToSay('Asked');
        jobEnded(ago(9 * DAY));
        only(SCHEMA_TYPE.API_TOKENS, PASS).expiresAt = ago(2 * DAY);
        return asked;
    };

    it('is still answered with a yes', async () => {
        const asked = await askedLongAgo();
        expect((await sayYes(asked)).error).toBeUndefined();
        expect(comments().map((row) => row.message)).toEqual(['Asked']);
    });

    it('is refused once the agent was deleted, and for anyone but the person it works for', async () => {
        const asked = await askedLongAgo();
        only(SCHEMA_TYPE.API_TOKENS, PASS).userId = OWNER;
        expect(await sayYes(asked)).toMatchObject({ error: expect.stringMatching(/someone else/) });
        only(SCHEMA_TYPE.API_TOKENS, PASS).userId = MEMBER;
        only(SCHEMA_TYPE.AGENTS, WRITER).deletedStatusKey = 1;
        expect(await sayYes(asked)).toMatchObject({ error: expect.stringMatching(/revoked, deleted or has expired/) });
        expect(comments()).toEqual([]);
    });
});
