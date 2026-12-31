const { createList, createProject, createTask, loginAs, readState, uniqueSuffix } = require('../../e2e/support/fixtures');
const { newMember } = require('../../e2e/support/twoPeople');

const state = readState();

jest.setTimeout(90000);

const HOUR = 60;
const DATES = { startDate: '2026-01-05T00:00:00.000Z', endDate: '2026-01-16T23:59:59.999Z' };

const ok = (res, what) => {
    expect([what, res.status, res.body && res.body.status]).toEqual([what, res.status, true]);
    expect(res.status).toBeLessThan(400);
    return res.body.data;
};
const read = (session, sprintId, timeZone = 'UTC') => session.api.get('/api/v2/sprints/capacity', { query: { sprintId, timeZone } });
const capacityFor = async (session, sprintId) => ok(await read(session, sprintId), 'capacity');
const rowOf = (capacity, uid) => capacity.people.find((person) => person.userId === String(uid));

let owner;
let ravi;
let neha;
let project;

const sprintOf = async (dates = DATES) => {
    const list = await createList(owner.api, { project, name: `Sprint ${uniqueSuffix()}`, user: { id: owner.uid, Employee_Name: 'Owner' } });
    const id = String(list._id || list.id);
    ok(await owner.api.post('/api/v2/sprints/scrum', { sprintId: id, isScrum: true, ...dates }), 'scrum');
    return { ...list, _id: id };
};

const work = async (sprint, assignees, hours) => {
    const task = await createTask(owner.api, { project, sprint, user: state.users.owner, companyOwnerId: owner.uid, assigneeIds: assignees.map((person) => person.uid) });
    if (hours) await estimate(task, hours);
    return task;
};

const estimate = async (task, hours) => ok(await owner.api.patch('/api/v2/tasks', {
    action: 'updateTaskTotalEstimate',
    firebaseObj: { totalEstimatedTime: hours * HOUR },
    projectData: { _id: String(project._id), CompanyId: state.companyId },
    taskData: { _id: String(task._id), sprintId: task.sprintId },
    obj: {},
    userData: { id: owner.uid, Employee_Name: 'Owner', companyOwnerId: owner.uid },
}), 'estimate');

const person = async (firstName) => {
    const { member, api } = await newMember({ state, loginAs, firstName });
    return { uid: String(member.userId), api };
};

beforeAll(async () => {
    owner = await loginAs('owner');
    ravi = await person('Ravi');
    neha = await person('Neha');
    project = await createProject(owner.api, { name: `Capacity ${uniqueSuffix()}`, assigneeIds: [owner.uid, ravi.uid, neha.uid], createdBy: owner.uid });
    ok(await owner.api.post('/api/v1/pto', { userId: ravi.uid, status: 'approved', startDate: '2026-01-07', endDate: '2026-01-08', hoursPerDay: 9 }), 'time off');
});

describe('GET /api/v2/sprints/capacity', () => {
    it('tells the example of the feature: 75 hours of work in 64 hours of time is 11 over', async () => {
        const sprint = await sprintOf();
        await work(sprint, [ravi], 75);
        await work(sprint, [neha], 60);
        await work(sprint, [ravi, neha], 0);
        const capacity = await capacityFor(owner, sprint._id);
        expect(capacity).toMatchObject({ reason: '', scope: 'team', canEdit: true, workingDays: 10, withoutEstimate: 1, unassignedMinutes: 0, team: { peopleOver: 1 } });
        expect(rowOf(capacity, ravi.uid)).toMatchObject({ availableMinutes: 64 * HOUR, assignedMinutes: 75 * HOUR, overMinutes: 11 * HOUR, status: 'over', isTimeOff: true });
        expect(rowOf(capacity, neha.uid)).toMatchObject({ availableMinutes: 80 * HOUR, assignedMinutes: 60 * HOUR, status: 'free' });
    });

    it('gives a member their own row, with nothing of anybody else', async () => {
        const sprint = await sprintOf();
        await work(sprint, [ravi], 5);
        await work(sprint, [neha], 6);
        const capacity = await capacityFor(neha, sprint._id);
        expect(capacity).toMatchObject({ scope: 'self', canEdit: false, team: null, unassignedMinutes: null, withoutEstimate: null });
        expect(capacity.people.map((row) => row.userId)).toEqual([neha.uid]);
        expect(JSON.stringify(capacity)).not.toContain(ravi.uid);
    });

    it('follows the zone of the reader, and answers a sprint without dates', async () => {
        const inIndia = await sprintOf({ startDate: '2026-01-05T18:30:00.000Z', endDate: '2026-01-09T18:29:59.999Z' });
        expect(ok(await read(owner, inIndia._id, 'Asia/Kolkata'), 'India').workingDays).toBe(4);
        const undated = await sprintOf({});
        expect(await capacityFor(owner, undated._id)).toMatchObject({ reason: 'no_dates', team: null, people: [] });
    });

    it('refuses a bad id and a sprint that is not there', async () => {
        expect((await read(owner, 'nope')).status).toBe(400);
        expect((await read(owner, '0123456789abcdef01234567')).status).toBe(404);
    });
});

describe('the team of a sprint', () => {
    const set = (session, sprintId, people) => session.api.put('/api/v2/sprints/capacity', { sprintId, people });

    it('is set by a lead for one sprint, and a member may neither set it nor read it from the lists', async () => {
        const sprint = await sprintOf();
        const other = await sprintOf();
        ok(await set(owner, sprint._id, [{ userId: neha.uid, hoursPerDay: 4 }]), 'team');
        expect(rowOf(await capacityFor(owner, sprint._id), neha.uid)).toMatchObject({ hoursPerDay: 4, ownHoursPerDay: 8, availableMinutes: 40 * HOUR });
        expect((await capacityFor(owner, other._id)).people).toEqual([]);

        expect((await set(neha, sprint._id, [])).status).toBe(403);
        const lists = await neha.api.get(`/api/v1/project/sprintFolder/${project._id}`, { query: { collection: 'sprints' } });
        expect(lists.status).toBe(200);
        expect(JSON.stringify(lists.body)).not.toContain('hoursPerDay');
    });

    it('is not a field of the generic list update', async () => {
        const sprint = await sprintOf();
        await owner.api.patch(`/api/v1/sprint/${sprint._id}`, {
            type: 'updateSprint', companyId: state.companyId, projectId: String(project._id), folderId: null, sprintName: sprint.name,
            projectData: { id: String(project._id), ProjectName: project.ProjectName }, updateObject: { $set: { capacity: { people: [{ userId: neha.uid, hoursPerDay: 1 }] } } },
        });
        expect((await capacityFor(owner, sprint._id)).people).toEqual([]);
    });

    it('is refused bad hours, and is kept at the start and by the next sprint', async () => {
        project = await createProject(owner.api, { name: `Capacity ${uniqueSuffix()}`, assigneeIds: [owner.uid, ravi.uid, neha.uid], createdBy: owner.uid });
        const sprint = await sprintOf();
        await work(sprint, [neha], 50);
        expect((await set(owner, sprint._id, [{ userId: neha.uid, hoursPerDay: 25 }])).status).toBe(400);
        ok(await set(owner, sprint._id, [{ userId: neha.uid, hoursPerDay: 4 }]), 'team');
        ok(await owner.api.post('/api/v2/sprints/start', { sprintId: sprint._id, timeZone: 'UTC' }), 'start');

        const report = async () => ok(await owner.api.get('/api/v2/sprints/report', { query: { sprintId: sprint._id } }), 'report');
        const kept = { availableMinutes: 40 * HOUR, assignedMinutes: 50 * HOUR, peopleOver: 1 };
        expect((await report()).capacity).toEqual(kept);
        await work(sprint, [neha], 10);
        expect((await report()).capacity).toEqual(kept);

        ok(await owner.api.post('/api/v2/sprints/complete', { sprintId: sprint._id, incompleteDestination: 'next', userData: { id: owner.uid, Employee_Name: 'Owner' } }), 'complete');
        expect((await set(owner, sprint._id, [])).status).toBe(400);
        const lists = (await owner.api.get(`/api/v1/project/sprintFolder/${project._id}`, { query: { collection: 'sprints' } })).body;
        const next = lists.find((list) => String(list.rolledFrom) === sprint._id);
        expect(rowOf(await capacityFor(owner, String(next._id)), neha.uid)).toMatchObject({ hoursPerDay: 4 });
    });
});

it('hours set for a sprint leave the capacity report as it was', async () => {
    const sprint = await sprintOf();
    await work(sprint, [neha], 8);
    const report = () => owner.api.get('/api/v1/reports/capacity', { query: { from: '2026-01-05', to: '2026-01-16' } });
    const before = await report();
    expect(before.status).toBe(200);
    ok(await owner.api.put('/api/v2/sprints/capacity', { sprintId: sprint._id, people: [{ userId: neha.uid, hoursPerDay: 4 }] }), 'team');
    expect((await report()).body).toEqual(before.body);
});

it('no other answer hands a member the hours of a running sprint: the report, the lists, a star, a task', async () => {
    const own = await createProject(owner.api, { name: `Hours ${uniqueSuffix()}`, assigneeIds: [owner.uid, neha.uid], createdBy: owner.uid });
    const shared = project;
    project = own;
    try {
        const sprint = await sprintOf();
        const task = await work(sprint, [neha], 8);
        ok(await owner.api.put('/api/v2/sprints/capacity', { sprintId: sprint._id, people: [{ userId: neha.uid, hoursPerDay: 3 }] }), 'team');
        ok(await owner.api.post('/api/v2/sprints/start', { sprintId: sprint._id, timeZone: 'UTC' }), 'start');
        const answers = {
            report: await neha.api.get('/api/v2/sprints/report', { query: { sprintId: sprint._id } }),
            lists: await neha.api.get(`/api/v1/project/sprintFolder/${own._id}`, { query: { collection: 'sprints' } }),
            star: await neha.api.put(`/api/v1/project/sprint/${sprint._id}`, { projectId: String(own._id), key: '$addToSet', updateObject: { favouriteTasks: { userId: neha.uid } } }),
            task: await neha.api.get('/api/v1/projectdata/taskData', { query: { taskId: String(task._id), projectId: String(own._id), subTaskLimit: 5 } }),
            // Whoever may rename a list need not be a sprint lead, so even an owner's rename answers without the hours.
            rename: await owner.api.patch(`/api/v1/sprint/${sprint._id}`, { type: 'editSprintName', companyId: state.companyId, projectId: String(own._id), sprintName: 'Renamed' }),
        };
        Object.entries(answers).forEach(([name, { status, body }]) => {
            const said = JSON.stringify(body);
            expect([name, status, said.includes(sprint._id)]).toEqual([name, 200, true]);
            expect([name, /hoursPerDay|availableMinutes/.test(said)]).toEqual([name, false]);
        });
        expect(ok(await owner.api.get('/api/v2/sprints/report', { query: { sprintId: sprint._id } }), 'report').capacity).toMatchObject({ peopleOver: 0 });
    } finally {
        project = shared;
    }
});
