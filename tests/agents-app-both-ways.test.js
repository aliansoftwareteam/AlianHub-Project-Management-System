/* AlianHub Agents task 139 part 6: the app and AlianHub stay in step both ways. What the app changes goes
 * through the route AlianHub's own web uses, and what AlianHub changes is a note the app passes on. */
const mockDb = require('./fixtures/fakeMongo').create();

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a), validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)) }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));

const routes = require('../Modules/Agents/routes');
const { PC_NOTES } = require('../socket/controller/agentSocket');
const { NOTES } = require('../agents-app/main/helpers/liveNotes');
const { createApi } = require('../agents-app/main/helpers/api');

const LOCAL = 'http://localhost:4000';
const ID = '6f0000000000000000000a01';

const mounted = () => {
    const seen = [];
    const add = (method) => (path) => { seen.push({ method, path }); };
    routes.init({ use: () => {}, get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE') });
    return seen;
};
const shapeOf = (path) => new RegExp(`^${path.split('/').map((part) => (part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`);
/* The route Express would pick: the first one mounted whose method and shape fit. */
const routeFor = (all, method, url) => {
    const path = new URL(url).pathname;
    return all.find((route) => route.method === method && shapeOf(route.path).test(path)) || null;
};

const appCalls = async (name, ...args) => {
    const calls = [];
    const fetchImpl = jest.fn(async (url, init = {}) => {
        calls.push({ method: init.method || 'GET', url });
        return { status: 200, ok: true, json: async () => ({ status: true, data: {} }) };
    });
    const secrets = { accessToken: () => 'a.b.c', refreshToken: () => null, userId: () => 'u1', setSession: () => ({ persisted: true }) };
    const api = createApi({ fetchImpl, secrets, workspace: () => LOCAL });
    await api[name](...args);
    return calls;
};

describe('what the app changes reaches the same place in AlianHub as a change made on its web', () => {
    const all = mounted();
    const CASES = [
        ['updateAgent', [ID, { name: 'Writer' }], 'PUT', '/api/v2/agents/:id'],
        ['listSkills', [], 'GET', '/api/v2/agents/skills'],
        ['createSkill', [{ name: 'Weekly recap', description: 'Use on Fridays.', instructions: 'Sum up the week.' }], 'POST', '/api/v2/agents/skills'],
        ['updateSkill', ['plan-the-week', { name: 'Plan the week', description: 'Plans.', instructions: 'List the tasks.' }], 'PUT', '/api/v2/agents/skills/:key'],
        ['retireSkill', ['plan-the-week'], 'DELETE', '/api/v2/agents/skills/:key'],
        ['listTeams', [], 'GET', '/api/v2/agents/teams'],
        ['readyMadeTeams', [], 'GET', '/api/v2/agents/teams/ready-made'],
        ['saveTeam', [{ name: 'Blog team', leadId: ID, helperIds: [] }], 'POST', '/api/v2/agents/teams'],
        ['updateTeam', [ID, { description: 'Writes.' }], 'PUT', '/api/v2/agents/teams/:id'],
        ['masterRules', [], 'GET', '/api/v2/agents/master-rules'],
        ['saveMasterRules', [{ words: 'Be kind.', limits: {} }], 'PUT', '/api/v2/agents/master-rules'],
        ['listApps', [], 'GET', '/api/v2/agents/apps'],
        ['switchApp', [ID, 'slack', true], 'PUT', '/api/v2/agents/:agentId/apps/:appKey'],
        ['listQuestions', [ID], 'GET', '/api/v2/agents/questions'],
    ];

    it.each(CASES)('%s goes to %s %s', async (name, args, method, path) => {
        const calls = await appCalls(name, ...args);
        expect(calls).toHaveLength(1);
        expect(calls[0].method).toBe(method);
        expect(routeFor(all, method, calls[0].url)).toEqual({ method, path });
    });
});

describe('what AlianHub changes reaches the app', () => {
    it('passes on every note AlianHub sends to the owner\'s computer, and a change to the master rules or the skill library', () => {
        expect(NOTES).toEqual(expect.arrayContaining([...Object.keys(PC_NOTES), 'master_rules', 'skills']));
    });
});
