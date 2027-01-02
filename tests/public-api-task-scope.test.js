const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (...args) => mockDb.crud(...args),
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const MEMBER = 'a00000000000000000000003';
const MEMBER_ROLE = 3;

const oid = () => new mongoose.Types.ObjectId().toString();

const routesOf = (modulePath) => {
    const table = {};
    const register = (method) => (path, ...handlers) => { table[`${method} ${path}`] = handlers; };
    const app = { get: register('GET'), post: register('POST'), put: register('PUT'), delete: register('DELETE'), use: register('USE') };
    require(modulePath).init(app);
    return table;
};

const response = () => {
    const res = { statusCode: 200, body: undefined };
    res.status = jest.fn((code) => { res.statusCode = code; return res; });
    res.json = jest.fn((body) => { res.body = body; return res; });
    res.send = res.json;
    res.set = jest.fn(() => res);
    res.on = jest.fn(() => res);
    return res;
};

/* The token middleware is exercised by its own suite; these cases start from a verified
 * token so they can say what a verified token may read. */
const call = async (path, uid, { params = {}, query = {} } = {}) => {
    const handlers = routesOf('../Modules/ApiTokens/publicApi')[path].slice(1);
    const req = {
        params, query, body: {}, headers: { companyid: C },
        apiCompanyId: C,
        apiToken: { _id: 'tok', userId: uid, scopes: ['read'], active: true },
    };
    const res = response();
    for (const handler of handlers) {
        let advanced = false;
        await handler(req, res, () => { advanced = true; });
        if (!advanced) break;
    }
    await new Promise((resolve) => setImmediate(resolve));
    return res;
};

const seedRules = (grants = {}) => {
    const parents = {};
    const parentOf = (section) => {
        if (!parents[section]) parents[section] = mockDb.seed(SCHEMA_TYPE.RULES, { key: section, isParent: true, roles: [{ key: MEMBER_ROLE, permission: true }] });
        return parents[section];
    };
    Object.entries(grants).forEach(([path, permission]) => {
        const [section, key] = path.split('.');
        mockDb.seed(SCHEMA_TYPE.RULES, { key, isParent: false, parentId: String(parentOf(section)._id), roles: [{ key: MEMBER_ROLE, permission }] });
    });
};

let hidden;
let mine;
beforeEach(() => {
    myCache.flushAll();
    mockDb = fakeMongo.create();
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: OWNER, roleType: 1, status: 2, isDelete: false });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: MEMBER, roleType: MEMBER_ROLE, status: 2, isDelete: false });
    seedRules({ 'project.private_projects': 1, 'task.task_list': true });
    hidden = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Secret', isPrivateSpace: true, AssigneeUserId: [OWNER] });
    mine = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Mine', isPrivateSpace: false, AssigneeUserId: [MEMBER] });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: 'AH-1', TaskName: 'Secret task', ProjectID: String(hidden._id), deletedStatusKey: 0 });
    mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: 'AH-2', TaskName: 'My task', ProjectID: String(mine._id), deletedStatusKey: 0 });
});

describe('GET /api/public-v1/tasks/:key answers for the token owner', () => {
    it('does not hand over a task in a project the token owner cannot open', async () => {
        const res = await call('GET /api/public-v1/tasks/:key', MEMBER, { params: { key: 'AH-1' } });
        expect(res.statusCode).toBe(404);
        expect(res.body).toMatchObject({ status: false });
    });

    it('still returns a task in a project they can open', async () => {
        const res = await call('GET /api/public-v1/tasks/:key', MEMBER, { params: { key: 'AH-2' } });
        expect(res.body).toMatchObject({ status: true, data: { TaskName: 'My task' } });
    });

    it('lets an owner read across the company', async () => {
        const res = await call('GET /api/public-v1/tasks/:key', OWNER, { params: { key: 'AH-1' } });
        expect(res.body).toMatchObject({ status: true, data: { TaskName: 'Secret task' } });
    });

    it('leaves a personal list to its owner, for a task read by key and for a task listing', async () => {
        const list = mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Personal', isPrivateSpace: true, isPersonal: true, personalOwner: MEMBER, AssigneeUserId: [MEMBER] });
        mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: 'ME-1', TaskName: 'Personal task', ProjectID: String(list._id), deletedStatusKey: 0 });

        expect((await call('GET /api/public-v1/tasks/:key', OWNER, { params: { key: 'ME-1' } })).statusCode).toBe(404);
        const listing = await call('GET /api/public-v1/tasks', OWNER, { query: { projectId: String(list._id) } });
        expect(JSON.stringify(listing.body)).not.toContain('Personal task');

        expect((await call('GET /api/public-v1/tasks/:key', MEMBER, { params: { key: 'ME-1' } })).body).toMatchObject({ status: true, data: { TaskName: 'Personal task' } });
        const own = await call('GET /api/public-v1/tasks', MEMBER, { query: { projectId: String(list._id) } });
        expect(own.body.data.map((task) => task.TaskName)).toEqual(['Personal task']);
    });
});

describe('the rest of the namespace answers for the token owner too', () => {
    it('lists only the projects the token owner can open', async () => {
        const res = await call('GET /api/public-v1/projects', MEMBER);
        expect((res.body.data || []).map((p) => p.ProjectName)).toEqual(['Mine']);
    });

    it('refuses a task listing for a project the token owner cannot open', async () => {
        const res = await call('GET /api/public-v1/tasks', MEMBER, { query: { projectId: String(hidden._id) } });
        expect(res.statusCode).toBe(404);
        expect(res.body).toMatchObject({ status: false });
    });
});

describe('GET /api/public-v1/tasks reads a project to its end', () => {
    const LIST = 'GET /api/public-v1/tasks';
    const seedTasks = (count) => {
        for (let i = 0; i < count; i += 1) {
            mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: `BIG-${i}`, TaskName: `Task ${i}`, ProjectID: String(mine._id), deletedStatusKey: 0, updatedAt: new Date(2026, 0, 1, 0, count - i) });
        }
    };
    const walk = async (query, onPage = () => {}) => {
        const names = [];
        let cursor = '';
        for (let pages = 0; cursor !== null && pages < 20; pages += 1) {
            const { body } = await call(LIST, MEMBER, { query: { projectId: String(mine._id), ...query, cursor } });
            names.push(...body.data.map((task) => task.TaskName));
            cursor = body.nextCursor;
            onPage(pages, body);
        }
        return names;
    };

    it('says there are more when it hands over only some of them, in the order it always had', async () => {
        seedTasks(7);
        const some = await call(LIST, MEMBER, { query: { projectId: String(mine._id), limit: '3' } });
        expect(some.body.data.map((task) => task.TaskName)).toEqual(['Task 0', 'Task 1', 'Task 2']);
        expect(some.body.hasMore).toBe(true);
        expect(some.body).not.toHaveProperty('nextCursor');
        const all = await call(LIST, MEMBER, { query: { projectId: String(mine._id), limit: '8' } });
        expect(all.body.data).toHaveLength(8);
        expect(all.body.hasMore).toBe(false);
    });

    it('hands over 500 tasks at most, whatever limit is asked for', async () => {
        seedTasks(501);
        const res = await call(LIST, MEMBER, { query: { projectId: String(mine._id), limit: '5000' } });
        expect(res.body.data).toHaveLength(500);
        expect(res.body.hasMore).toBe(true);
    });

    it('walks every task once by cursor, and ends with a null one', async () => {
        seedTasks(7);
        const more = [];
        const names = await walk({ limit: '3' }, (_page, body) => more.push(body.hasMore));
        expect(more).toEqual([true, true, false]);
        expect([...names].sort()).toEqual(['My task', ...Array.from({ length: 7 }, (_unused, i) => `Task ${i}`)].sort());
    });

    it('ends without an empty page when the tasks fill the last one', async () => {
        seedTasks(5);
        const sizes = [];
        await walk({ limit: '3' }, (_page, body) => sizes.push(body.data.length));
        expect(sizes).toEqual([3, 3]);
    });

    it('neither misses nor repeats a task that is edited during the walk', async () => {
        seedTasks(7);
        const names = await walk({ limit: '3' }, () => {
            mockDb.store[SCHEMA_TYPE.TASKS].forEach((task) => { task.updatedAt = new Date(); });
        });
        expect(names).toHaveLength(8);
        expect(new Set(names).size).toBe(8);
    });

    it('refuses a malformed cursor', async () => {
        for (const cursor of ['nope', { $gt: '' }, ['a', 'b']]) {
            const res = await call(LIST, MEMBER, { query: { projectId: String(mine._id), cursor } });
            expect(res.statusCode).toBe(400);
        }
    });

    it('leaves out of the walk what the token owner cannot see', async () => {
        const secret = mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), projectId: String(mine._id), private: true, AssigneeUserId: [] });
        seedTasks(3);
        mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: 'SEC-1', TaskName: 'Secret', ProjectID: String(mine._id), sprintId: String(secret._id), deletedStatusKey: 0 });
        mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: 'DEL-1', TaskName: 'Deleted', ProjectID: String(mine._id), deletedStatusKey: 1 });
        const names = await walk({ limit: '2' });
        expect(names.sort()).toEqual(['My task', 'Task 0', 'Task 1', 'Task 2']);
    });

    it('answers nothing about a project the token owner cannot open', async () => {
        const res = await call(LIST, MEMBER, { query: { projectId: String(hidden._id), cursor: '' } });
        expect(res.statusCode).toBe(404);
        expect(res.body).not.toHaveProperty('hasMore');
    });
});
