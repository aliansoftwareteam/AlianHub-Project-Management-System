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
