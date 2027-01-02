const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/config', () => ({ myCache: { get: () => undefined, set: () => {}, del: () => {} } }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn() }));
jest.mock('../Modules/ApiTokens/controller', () => ({ verifyToken: jest.fn(), logTokenActivity: jest.fn() }));
jest.mock('../Modules/Agents/actions', () => ({ RefusedError: class RefusedError extends Error {} }));
jest.mock('../Modules/Mcp/tools', () => ({ manifest: () => [], call: jest.fn(async () => ({ ok: true })) }));

const { dbCollections } = require('../Config/collections');
const apiTokens = require('../Modules/ApiTokens/controller');
const server = require('../Modules/Mcp/server');

const USER_ID = '6f0000000000000000000001';
const C = '6f0000000000000000000c01';
const AGENT_ID = '6f0000000000000000000a01';
const RUN_ID = '6f0000000000000000000a51';
const OTHER_RUN = '6f0000000000000000000a52';
const TOKEN_ID = '6f0000000000000000000101';
const pass = { _id: TOKEN_ID, name: 'Writer', userId: USER_ID, scopes: ['read', 'write'], active: true, kind: 'run_pass', agentId: AGENT_ID, runId: RUN_ID, agentAccount: { mode: 'personal', provider: 'claude-code' } };
const personal = { _id: '6f0000000000000000000102', name: 'Laptop token', userId: USER_ID, scopes: ['read', 'write'], active: true };

const req = (body, headers = {}) => ({ headers: { authorization: 'Bearer ahp_x', ...headers }, query: { companyId: C }, body });
const res = () => {
    const r = { code: 200, body: null };
    r.status = (c) => { r.code = c; return r; };
    r.json = (b) => { r.body = b; return r; };
    r.set = () => r;
    r.end = () => r;
    return r;
};
const toolCall = (id, name) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: {} } });

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    jest.clearAllMocks();
    mockDb.seed(dbCollections.USERS, { _id: USER_ID, Employee_Name: 'Anna', AssignCompany: C });
    mockDb.seed(dbCollections.COMPANY_USERS, { userId: USER_ID, status: 2, isDelete: false });
});

describe('a run pass over MCP', () => {
    it('acts as its agent, in its run, whatever run a header names', async () => {
        apiTokens.verifyToken.mockResolvedValue(pass);
        const ctx = await server.authenticate(req({}));
        expect(ctx.actor).toMatchObject({ kind: 'agent', agentId: AGENT_ID, runId: RUN_ID, tokenId: TOKEN_ID });
    });

    it('is refused when the request says it is for another run', async () => {
        apiTokens.verifyToken.mockResolvedValue(pass);
        expect(await server.authenticate(req({}, { 'x-agent-run': OTHER_RUN }))).toBeNull();
        expect(await server.authenticate(req({}, { 'x-agent-run': RUN_ID }))).toMatchObject({ companyId: C });
    });

    it('leaves one activity row per tool call, with the pass, its agent and run, and the tool', async () => {
        apiTokens.verifyToken.mockResolvedValue(pass);
        const r = res();
        await server.post(req([toolCall(1, 'task.get'), toolCall(2, 'task.comment')]), r);
        expect(r.code).toBe(200);
        expect(apiTokens.logTokenActivity.mock.calls).toEqual([
            [C, TOKEN_ID, expect.objectContaining({ path: '/mcp', statusCode: 200, tool: 'task.get', agentId: AGENT_ID, runId: RUN_ID })],
            [C, TOKEN_ID, expect.objectContaining({ path: '/mcp', statusCode: 200, tool: 'task.comment', agentId: AGENT_ID, runId: RUN_ID })],
        ]);
    });

    it('names the PC the pass was made for in each row', async () => {
        apiTokens.verifyToken.mockResolvedValue({ ...pass, computerId: '6f0000000000000000000a61', computerName: 'DESK-A' });
        await server.post(req(toolCall(1, 'task.get')), res());
        expect(apiTokens.logTokenActivity.mock.calls[0][2]).toMatchObject({ tool: 'task.get', runId: RUN_ID, computerId: '6f0000000000000000000a61' });
    });

    it('leaves one row without a tool for a request that calls none', async () => {
        apiTokens.verifyToken.mockResolvedValue(pass);
        await server.post(req({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), res());
        expect(apiTokens.logTokenActivity).toHaveBeenCalledTimes(1);
        expect(apiTokens.logTokenActivity.mock.calls[0][2]).not.toHaveProperty('tool');
    });

    it('names the tool for a personal token too, with no agent or run', async () => {
        apiTokens.verifyToken.mockResolvedValue(personal);
        await server.post(req(toolCall(1, 'tasks.search')), res());
        const [, tokenId, entry] = apiTokens.logTokenActivity.mock.calls[0];
        expect(tokenId).toBe(personal._id);
        expect(entry).toMatchObject({ tool: 'tasks.search' });
        expect(entry).not.toHaveProperty('agentId');
        expect(entry).not.toHaveProperty('runId');
    });
});
