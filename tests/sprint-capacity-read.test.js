const verified = require('./fixtures/verifiedRequest');
const fakeMongo = require('./fixtures/fakeMongo');

let mockDb;
const mockReads = [];
jest.mock('../utils/mongo-handler/mongoQueries', () => ({
    MongoDbCrudOpration: (company, query, method) => { mockReads.push({ type: query.type, method }); return mockDb.crud(company, query, method); },
    validateObjectId: (id) => /^[a-f0-9]{24}$/i.test(String(id)),
}));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../Modules/Tasks/helpers/helper', () => ({ HandleHistory: jest.fn(() => Promise.resolve()) }));

const mongoose = require('mongoose');
const { myCache } = require('../Config/config');
const { SCHEMA_TYPE } = require('../Config/schemaType');

const C = 'c00000000000000000000001';
const OWNER = 'a00000000000000000000001';
const LEAD = 'a00000000000000000000002';
const PLANNER = 'a00000000000000000000003';
const RAVI = 'a00000000000000000000004';
const NEHA = 'a00000000000000000000005';
const GONE = 'a00000000000000000000006';
const ROLES = { [OWNER]: 1, [LEAD]: 4, [PLANNER]: 5, [RAVI]: 3, [NEHA]: 3 };
const HOUR = 60;
const CAPACITY = 'GET /api/v2/sprints/capacity';

const oid = () => new mongoose.Types.ObjectId().toString();

const routes = () => {
    const table = {};
    const register = (method) => (path, ...handlers) => { table[`${method} ${path}`] = handlers.flat(); };
    require('../Modules/Sprints/routes').init({ get: register('GET'), post: register('POST'), put: register('PUT'), patch: register('PATCH'), delete: register('DELETE'), use: register('USE') });
    return table;
};

const run = async (route, uid, { query = {}, body = {} } = {}) => {
    const res = { statusCode: 200, body: undefined };
    res.status = jest.fn((code) => { res.statusCode = code; return res; });
    res.json = jest.fn((payload) => { res.body = payload; return res; });
    res.send = res.json;
    const req = verified({ uid, params: {}, query, body, headers: { companyid: C } });
    for (const handler of routes()[route]) {
        let advanced = false;
        await handler(req, res, () => { advanced = true; });
        if (!advanced) break;
    }
    return res;
};

const read = (uid, sprintId = sprint, timeZone = 'UTC') => run(CAPACITY, uid, { query: { sprintId, timeZone } });

const seedRules = () => {
    const rule = (parent, key, roles) => mockDb.seed(SCHEMA_TYPE.RULES, { _id: oid(), key, name: key, parentId: parent, roles: Object.entries(roles).map(([role, permission]) => ({ key: Number(role), permission })) });
    const group = (key) => mockDb.seed(SCHEMA_TYPE.RULES, { _id: oid(), key, name: key, isParent: true, roles: [] })._id;
    rule(group('project'), 'project_sprint_create', { 3: null, 4: true, 5: null });
    rule(group('sheet_settings'), 'workload_timesheet', { 3: 1, 4: 1, 5: 2 });
    rule(group('task'), 'task_list', { 3: true, 4: true, 5: true });
};

const taskFor = (over) => mockDb.seed(SCHEMA_TYPE.TASKS, { _id: oid(), TaskKey: 'T-1', TaskName: 'Work', ProjectID: project, sprintId: sprint, deletedStatusKey: 0, statusType: 'default_active', AssigneeUserId: [], ...over });
const sprintWith = (over = {}) => String(mockDb.seed(SCHEMA_TYPE.SPRINTS, {
    _id: oid(), projectId: project, name: 'Sprint 8', isScrum: true, state: 'planned', private: false, AssigneeUserId: [], deletedStatusKey: 0,
    startDate: new Date('2026-01-05T00:00:00Z'), endDate: new Date('2026-01-16T23:59:59.999Z'), ...over,
})._id);

let project;
let sprint;
beforeEach(() => {
    myCache.flushAll();
    mockReads.length = 0;
    mockDb = fakeMongo.create();
    seedRules();
    mockDb.seed(SCHEMA_TYPE.COMPANIES, { _id: C, Cst_CompanyName: 'Acme' });
    Object.entries(ROLES).forEach(([userId, roleType]) => {
        mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType, status: 2, isDelete: false });
        mockDb.seed(SCHEMA_TYPE.USERS, { _id: userId, Employee_Name: { [RAVI]: 'Ravi', [NEHA]: 'Neha' }[userId] || 'Someone' });
    });
    mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId: GONE, roleType: 3, status: 2, isDelete: true });
    project = String(mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Launch', isPrivateSpace: false, AssigneeUserId: [] })._id);
    sprint = sprintWith();
    mockDb.seed(SCHEMA_TYPE.PTO_ENTRIES, { userId: RAVI, status: 'approved', hoursPerDay: 9, startDate: new Date('2026-01-07T00:00:00Z'), endDate: new Date('2026-01-08T00:00:00Z'), deletedStatusKey: 0 });
    taskFor({ AssigneeUserId: [RAVI], totalEstimatedTime: 75 * HOUR, TaskName: 'Ravi work' });
    taskFor({ AssigneeUserId: [NEHA], totalEstimatedTime: 64 * HOUR, TaskName: 'Neha work' });
});

const names = (res) => res.body.data.people.map((person) => person.name);

describe('who reads a sprint\'s capacity', () => {
    it.each([['an owner', OWNER], ['a sprint lead', LEAD], ['someone who reads everyone\'s workload', PLANNER]])('%s gets the team and every row', async (label, uid) => {
        const { data } = (await read(uid)).body;
        expect(data).toMatchObject({
            sprintId: sprint, reason: '', scope: 'team', workingDays: 10, withoutEstimate: 0, unassignedMinutes: 0,
            team: { availableMinutes: 144 * HOUR, assignedMinutes: 139 * HOUR, overMinutes: 0, peopleOver: 1 },
        });
        expect(data.people.map((person) => [person.name, person.availableMinutes, person.assignedMinutes, person.status])).toEqual([
            ['Ravi', 64 * HOUR, 75 * HOUR, 'over'], ['Neha', 80 * HOUR, 64 * HOUR, 'full'],
        ]);
        expect(data.people[0].tasks).toEqual([expect.objectContaining({ TaskName: 'Ravi work', minutes: 75 * HOUR, done: false })]);
    });

    it('a member gets their own row and nothing of the others', async () => {
        const res = await read(NEHA);
        expect(res.body.data).toMatchObject({ scope: 'self', canEdit: false, team: null, unassignedMinutes: null, withoutEstimate: null });
        expect(names(res)).toEqual(['Neha']);
        expect(JSON.stringify(res.body)).not.toMatch(/Ravi/);
    });

    it('names an absence as time off to the person, owners and admins alone', async () => {
        const said = async (uid) => (await read(uid)).body.data.people.find((person) => person.userId === RAVI);
        expect(await said(OWNER)).toMatchObject({ isTimeOff: true, unavailableDays: 2 });
        expect(await said(RAVI)).toMatchObject({ isTimeOff: true, unavailableDays: 2 });
        expect(await said(LEAD)).toMatchObject({ isTimeOff: false, unavailableDays: 2 });
        expect(await said(PLANNER)).toMatchObject({ isTimeOff: false, unavailableDays: 2 });
    });

    it('only a lead may edit, and nobody once the sprint is closed', async () => {
        expect((await read(LEAD)).body.data.canEdit).toBe(true);
        expect((await read(PLANNER)).body.data.canEdit).toBe(false);
        expect((await read(LEAD, sprintWith({ state: 'closed' }))).body.data.canEdit).toBe(false);
    });
});

describe('what is refused', () => {
    it('a private sprint the caller is not on reads as missing, and opens for the people it is shared with', async () => {
        const hidden = sprintWith({ private: true, AssigneeUserId: [NEHA] });
        expect(await read(RAVI, hidden)).toMatchObject({ statusCode: 404, body: { statusText: 'Sprint not found.' } });
        expect((await read(NEHA, hidden)).statusCode).toBe(200);
        expect((await read(OWNER, hidden)).statusCode).toBe(200);
    });

    it('a sprint that is not there, and an id that is not one', async () => {
        expect(await read(OWNER, oid())).toMatchObject({ statusCode: 404, body: { statusText: 'Sprint not found.' } });
        expect((await read(OWNER, 'nope')).statusCode).toBe(400);
        expect((await read(OWNER, '')).statusCode).toBe(400);
    });

    it('a sprint without dates says so, and is no error', async () => {
        const res = await read(LEAD, sprintWith({ startDate: null, endDate: null }));
        expect(res.statusCode).toBe(200);
        expect(res.body.data).toMatchObject({ reason: 'no_dates', canEdit: true, team: null, people: [] });
    });
});

describe('who counts', () => {
    const rowOf = async (userId) => (await read(OWNER)).body.data.people.find((person) => person.userId === userId);

    it('someone who left the company keeps a row with nothing available', async () => {
        taskFor({ AssigneeUserId: [GONE], totalEstimatedTime: HOUR });
        expect(await rowOf(GONE)).toMatchObject({ hasLeft: true, availableMinutes: 0, overMinutes: HOUR });
    });

    it('so does someone taken off a private project, while its people, teams and owners count', async () => {
        const team = String(mockDb.seed(SCHEMA_TYPE.TEAMS_MANAGEMENT, { _id: oid(), name: 'Squad', assigneeUsersArray: [NEHA] })._id);
        project = String(mockDb.seed(SCHEMA_TYPE.PROJECTS, { _id: oid(), ProjectName: 'Secret', isPrivateSpace: true, AssigneeUserId: [`tId_${team}`] })._id);
        sprint = sprintWith();
        [RAVI, NEHA, OWNER].forEach((userId) => taskFor({ AssigneeUserId: [userId], totalEstimatedTime: HOUR }));
        expect(await rowOf(RAVI)).toMatchObject({ hasLeft: true });
        expect(await rowOf(NEHA)).toMatchObject({ hasLeft: false });
        expect(await rowOf(OWNER)).toMatchObject({ hasLeft: false });
    });

    it('chat threads and deleted tasks do not, finished and archived ones do', async () => {
        taskFor({ AssigneeUserId: [NEHA], totalEstimatedTime: HOUR, mainChat: true });
        taskFor({ AssigneeUserId: [NEHA], totalEstimatedTime: HOUR, deletedStatusKey: 1 });
        taskFor({ AssigneeUserId: [NEHA], totalEstimatedTime: 2 * HOUR, statusType: 'close' });
        taskFor({ AssigneeUserId: [NEHA], totalEstimatedTime: 3 * HOUR, deletedStatusKey: 2 });
        expect(await rowOf(NEHA)).toMatchObject({ assignedMinutes: 69 * HOUR });
    });
});

describe('the time zone', () => {
    it('decides which days the sprint has, and one that is not a zone reads as UTC', async () => {
        const inIndia = sprintWith({ startDate: new Date('2026-01-05T18:30:00Z'), endDate: new Date('2026-01-09T18:29:59.999Z') });
        const daysIn = async (zone) => (await read(OWNER, inIndia, zone)).body.data.workingDays;
        expect(await daysIn('Asia/Kolkata')).toBe(4);
        expect(await daysIn('Nowhere/$sum')).toBe(5);
    });
});

it('reads the same number of times however large the team and the sprint are', async () => {
    const readsNow = async () => { await read(OWNER); mockReads.length = 0; await read(OWNER); return mockReads.length; };
    const small = await readsNow();
    for (let i = 0; i < 20; i += 1) {
        const userId = oid();
        mockDb.seed(SCHEMA_TYPE.COMPANY_USERS, { userId, roleType: 3, status: 2, isDelete: false });
        mockDb.seed(SCHEMA_TYPE.USERS, { _id: userId, Employee_Name: `Person ${i}` });
        taskFor({ AssigneeUserId: [userId], totalEstimatedTime: HOUR });
    }
    expect(await readsNow()).toBe(small);
});

describe('PUT /api/v2/sprints/capacity', () => {
    const SET = 'PUT /api/v2/sprints/capacity';
    const set = (uid, people, sprintId = sprint) => run(SET, uid, { body: { sprintId, people } });
    const stored = (sprintId = sprint) => mockDb.store[SCHEMA_TYPE.SPRINTS].find((row) => String(row._id) === sprintId).capacity;

    it('a lead sets who is on the team and their hours, for this sprint', async () => {
        const res = await set(LEAD, [{ userId: RAVI, hoursPerDay: 4 }, { userId: PLANNER, hoursPerDay: null }]);
        expect(res).toMatchObject({ statusCode: 200, body: { status: true } });
        expect(stored()).toEqual({ people: [{ userId: RAVI, hoursPerDay: 4 }, { userId: PLANNER, hoursPerDay: null }] });

        const { people } = (await read(OWNER)).body.data;
        expect(people.find((person) => person.userId === RAVI)).toMatchObject({ hoursPerDay: 4, ownHoursPerDay: 8, availableMinutes: 32 * HOUR, isAdded: true });
        expect(people.find((person) => person.userId === PLANNER)).toMatchObject({ availableMinutes: 80 * HOUR, assignedMinutes: 0 });
        expect((await read(OWNER, sprintWith())).body.data.people).toEqual([]);
    });

    it.each([['a member', NEHA], ['someone who only reads the workload', PLANNER]])('%s may not', async (label, uid) => {
        expect((await set(uid, [])).statusCode).toBe(403);
        expect(stored()).toBeUndefined();
    });

    it('refuses hours a day cannot have, and people who are not in the company', async () => {
        expect((await set(LEAD, [{ userId: RAVI, hoursPerDay: 25 }])).statusCode).toBe(400);
        expect((await set(LEAD, [{ userId: GONE, hoursPerDay: 4 }])).statusCode).toBe(400);
        expect(stored()).toBeUndefined();
    });

    it('keeps someone added before who has left since, so the others can still be saved', async () => {
        const before = sprintWith({ capacity: { people: [{ userId: GONE, hoursPerDay: 4 }] } });
        expect((await set(LEAD, [{ userId: GONE, hoursPerDay: 4 }, { userId: RAVI, hoursPerDay: 6 }], before)).statusCode).toBe(200);
    });

    it('a completed sprint, a plain list and one that is not there are refused', async () => {
        expect(await set(LEAD, [], sprintWith({ state: 'closed' }))).toMatchObject({ statusCode: 400, body: { statusText: 'A completed sprint cannot be edited.' } });
        expect((await set(LEAD, [], sprintWith({ isScrum: false, state: '' }))).statusCode).toBe(400);
        expect((await set(OWNER, [], oid())).statusCode).toBe(404);
    });
});

describe('what a sprint keeps when it starts', () => {
    const START = 'POST /api/v2/sprints/start';
    const report = async (uid = OWNER) => (await run('GET /api/v2/sprints/report', uid, { query: { sprintId: sprint } })).body.data;

    it('the report gives the capacity as it was, also after the estimates change', async () => {
        expect((await report()).capacity).toBeNull();
        expect((await run(START, LEAD, { body: { sprintId: sprint, timeZone: 'UTC' } })).body).toMatchObject({ status: true });
        const kept = { availableMinutes: 144 * HOUR, assignedMinutes: 139 * HOUR, peopleOver: 1 };
        expect((await report()).capacity).toEqual(kept);
        taskFor({ AssigneeUserId: [NEHA], totalEstimatedTime: 50 * HOUR });
        expect((await report()).capacity).toEqual(kept);
    });

    it('the report gives it to those who may see the team, and to a member nothing', async () => {
        await run(START, LEAD, { body: { sprintId: sprint, timeZone: 'UTC' } });
        for (const uid of [OWNER, LEAD, PLANNER]) expect((await report(uid)).capacity).toMatchObject({ peopleOver: 1 });
        const seen = await report(NEHA);
        expect(seen.sprintId).toBe(sprint);
        expect(seen.capacity).toBeNull();
    });

    it('starts all the same when the capacity cannot be worked out', async () => {
        const crud = mockDb.crud;
        mockDb.crud = (company, query, method) => (query.type === SCHEMA_TYPE.PTO_ENTRIES ? Promise.reject(new Error('down')) : crud(company, query, method));
        expect((await run(START, LEAD, { body: { sprintId: sprint } })).body).toMatchObject({ status: true });
        expect((await report()).capacity).toBeNull();
    });
});

it('the lists every member reads do not carry the hours a lead set', async () => {
    mockDb.seed(SCHEMA_TYPE.SPRINTS, { _id: oid(), projectId: new mongoose.Types.ObjectId(project), name: 'Sprint 9', deletedStatusKey: 0, private: false, capacity: { people: [{ userId: RAVI, hoursPerDay: 4 }] }, commitment: { tasks: 3, capacity: { availableMinutes: 60 } } });
    const { getDefaultSprintData } = require('../Modules/Project/controller/getSprintFolder');
    const lists = await getDefaultSprintData(NEHA, {}, C, project, 3);
    expect(lists.map((list) => list.name)).toContain('Sprint 9');
    expect(JSON.stringify(lists)).not.toMatch(/hoursPerDay|availableMinutes/);
    expect(lists.find((list) => list.name === 'Sprint 9').commitment).toEqual({ tasks: 3 });
});
