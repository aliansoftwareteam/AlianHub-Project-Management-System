/* A job's pass opens AlianHub's MCP address and nothing else: the ordinary routes and the public API refuse it. */
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...a) => mockDb.crud(...a),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Config/knownCompany', () => ({ isKnownCompany: async () => true }));

const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');
const jwt = require('../Config/jwt');
const expressRequest = require('./fixtures/expressRequest');
const runPasses = require('../Modules/Agents/runPasses');
const { generateToken, hashToken } = require('../Modules/ApiTokens/helpers/apiTokenRules');
const mcp = require('../Modules/Mcp/server');

const C = '6f00000000000000000000c1';
const ANNA = '6f0000000000000000000001';
const AGENT = '6f0000000000000000000a01';
const RUN = '6f0000000000000000000a51';

const respond = () => {
    const r = { code: 200, body: undefined, statusCode: 200 };
    r.status = (code) => { r.code = code; r.statusCode = code; return r; };
    r.json = (body) => { r.body = body; return r; };
    r.send = r.json;
    r.on = () => r;
    return r;
};

const publicRoute = (path) => {
    const table = {};
    const register = (route, ...handlers) => { table[route] = handlers; };
    require('../Modules/ApiTokens/publicApi').init({ get: register, post: register, put: register, patch: register, delete: register, use: () => {} });
    return table[path];
};

/* The answer a door gives, or 'let in' when it hands the request on. */
const knock = async (door, raw, { method = 'GET', url }) => {
    const res = respond();
    let letIn = false;
    await door(expressRequest({ method, originalUrl: url, url, headers: { companyid: C, authorization: `Bearer ${raw}` }, params: {}, query: {}, body: {} }), res, () => { letIn = true; });
    return letIn ? 'let in' : { code: res.code, ...res.body };
};

const personalToken = () => {
    const raw = generateToken();
    mockDb.seed(SCHEMA_TYPE.API_TOKENS, { name: 'Laptop', tokenHash: hashToken(raw), prefix: 'ahp_x', scopes: ['read', 'write'], userId: ANNA, active: true, expiresAt: new Date(Date.now() + 86400000) });
    return raw;
};

const jobPass = async () => (await runPasses.mint(C, { run: { _id: RUN, agentId: AGENT }, agent: { _id: AGENT, name: 'Writer', projectIds: [], allowedActions: ['task.get'] }, ownerId: ANNA }))[0].token;

beforeEach(() => {
    myCache.flushAll();
    Object.keys(mockDb.store).forEach((type) => { mockDb.store[type].length = 0; });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: ANNA, roleType: 3, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.USERS, { _id: ANNA, Employee_Name: 'Anna', AssignCompany: [C] });
    mockDb.seed(SCHEMA_TYPE.AGENTS, { _id: AGENT, name: 'Writer', ownerId: ANNA, runsOn: 'computer', paused: false, deletedStatusKey: 0, projectIds: [], allowedActions: ['task.get'] });
    mockDb.seed(SCHEMA_TYPE.AGENT_RUNS, { _id: RUN, agentId: AGENT, status: 'running', runsOn: 'computer' });
});

const DOORS = [
    ['a route under /api/v1', () => jwt.verifyJWTTokenWithCV2, { url: '/api/v1/task/6f0000000000000000000d01' }],
    ['a change under /api/v2', () => jwt.verifyJWTTokenWithCV2, { method: 'PATCH', url: '/api/v2/tasks' }],
    ['a route for a signed-in person', () => jwt.verifyJWTTokenV2, { url: '/api/v1/getUserProfile' }],
    ['the question who a token is', () => jwt.verifyJWTTokenWithCV2, { url: '/api/v2/api-tokens/me' }],
    ['the public API', () => publicRoute('/api/public-v1/projects')[0], { url: '/api/public-v1/projects' }],
];

describe('a job\'s pass', () => {
    it.each(DOORS)('is refused by %s, with the reason', async (_door, door, request) => {
        const answer = await knock(door(), await jobPass(), request);
        expect(answer).toMatchObject({ code: 403, status: false });
        expect([answer.error, answer.statusText]).toContain('This pass is for one job of an agent. It works over MCP only.');
    });

    it.each(DOORS)('leaves a person\'s own token as it was at %s', async (_door, door, request) => {
        expect(await knock(door(), personalToken(), request)).toBe('let in');
    });

    const overMcp = (raw) => mcp.authenticate(expressRequest({ headers: { authorization: `Bearer ${raw}` }, query: { companyId: C }, body: {} }));
    const writer = () => mockDb.store[SCHEMA_TYPE.AGENTS][0];

    it('opens the MCP address', async () => {
        expect(await overMcp(await jobPass())).toMatchObject({ companyId: C, userId: ANNA, actor: { kind: 'agent', agentId: AGENT, runId: RUN } });
    });

    it('is held there to its agent as it is now, from the next call on', async () => {
        const raw = await jobPass();
        expect(await overMcp(raw)).toMatchObject({ projectIds: [], allowedActions: ['task.get'] });
        Object.assign(writer(), { projectIds: ['6f0000000000000000000b02'], allowedActions: ['task.get', 'task.comment'] });
        expect(await overMcp(raw)).toMatchObject({ projectIds: ['6f0000000000000000000b02'], allowedActions: ['task.get', 'task.comment'], actor: { projectIds: ['6f0000000000000000000b02'] } });
        writer().paused = true;
        expect(await overMcp(raw)).toBeNull();
    });
});
