const R = require('../Modules/Sprints/capacityRules');

const RAVI = 'a00000000000000000000001';
const NEHA = 'a00000000000000000000002';
const TEAM = 'tId_b00000000000000000000001';
const WEEK = [1, 2, 3, 4, 5];
const TEN_DAYS = R.sprintDays('2026-01-05T00:00:00Z', '2026-01-16T23:59:59.999Z', 'UTC');

const HOUR = 60;
let next = 0;
const task = (over = {}) => {
    next += 1;
    return { _id: String(next).padStart(24, 'f'), TaskKey: `T-${next}`, TaskName: `Task ${next}`, AssigneeUserId: [RAVI], ...over };
};
const off = (startDate, endDate, over = {}) => ({ userId: RAVI, status: 'approved', hoursPerDay: 9, startDate: new Date(startDate), endDate: new Date(endDate), ...over });
const available = (timeOff = [], over = {}) => R.personAvailability({ days: TEN_DAYS, week: WEEK, hoursPerDay: 8, ownHoursPerDay: 8, timeOff, ...over });
const capacity = (over = {}) => R.capacityOf({ days: TEN_DAYS, week: WEEK, tasks: [], plannedByTask: {}, ...over });
const rowOf = (result, userId) => result.people.find((person) => person.userId === userId);

describe('available hours', () => {
    it('ten working days of 8 hours less two days off are 64 hours, and 75 hours of work is 11 over', () => {
        const result = capacity({
            tasks: [task({ totalEstimatedTime: 75 * HOUR })],
            timeOff: { [RAVI]: [off('2026-01-07', '2026-01-08')] },
        });
        expect(rowOf(result, RAVI)).toMatchObject({
            workingDays: 10, unavailableDays: 2, unavailableMinutes: 16 * HOUR, availableMinutes: 64 * HOUR,
            assignedMinutes: 75 * HOUR, overMinutes: 11 * HOUR, status: 'over',
        });
        expect(result.team).toMatchObject({ overMinutes: 11 * HOUR, peopleOver: 1, status: 'over' });
    });

    it.each([
        ['half a day', [off('2026-01-07', '2026-01-07', { hoursPerDay: 4.5 })], 0.5],
        ['a day of the person\'s own hours', [off('2026-01-07', '2026-01-07', { hoursPerDay: 8 })], 1],
        ['two entries on the same day', [off('2026-01-07', '2026-01-08'), off('2026-01-08', '2026-01-09')], 3],
        ['two halves of one day', [off('2026-01-07', '2026-01-07', { hoursPerDay: 4.5 }), off('2026-01-07', '2026-01-07', { hoursPerDay: 4.5 })], 1],
        ['a pending entry', [off('2026-01-07', '2026-01-07', { status: 'pending' })], 0],
        ['a rejected entry', [off('2026-01-07', '2026-01-07', { status: 'rejected' })], 0],
        ['a weekend inside an entry', [off('2026-01-09', '2026-01-12')], 2],
        ['days outside the sprint', [off('2026-01-01', '2026-01-05')], 1],
    ])('%s', (label, entries, days) => {
        expect(available(entries)).toMatchObject({ unavailableDays: days, availableMinutes: (10 - days) * 8 * HOUR });
    });

    it('a whole day off takes the whole of a shorter day set for the sprint', () => {
        expect(available([off('2026-01-07', '2026-01-07')], { hoursPerDay: 4 })).toMatchObject({ availableMinutes: 36 * HOUR });
    });

    it('someone away for the whole sprint has nothing available, so any work is too much', () => {
        const result = capacity({ tasks: [task({ totalEstimatedTime: HOUR })], timeOff: { [RAVI]: [off('2026-01-01', '2026-02-01')] } });
        expect(rowOf(result, RAVI)).toMatchObject({ availableMinutes: 0, overMinutes: HOUR, status: 'over' });
    });

    it('a person\'s own hours and days are used, then the week given for the project', () => {
        const users = { [RAVI]: { workingHours: { capacity: 6, days: [1, 2, 3] } }, [NEHA]: {} };
        const result = capacity({ tasks: [task({ AssigneeUserId: [RAVI, NEHA] })], users });
        expect(rowOf(result, RAVI)).toMatchObject({ ownHoursPerDay: 6, workingDays: 6, availableMinutes: 36 * HOUR });
        expect(rowOf(result, NEHA)).toMatchObject({ ownHoursPerDay: 8, workingDays: 10, availableMinutes: 80 * HOUR });
    });
});

describe('the days of a sprint', () => {
    it.each([
        ['Asia/Kolkata', '2026-01-05T18:30:00.000Z', '2026-01-09T18:29:59.999Z'],
        ['UTC', '2026-01-06T00:00:00.000Z', '2026-01-09T23:59:59.999Z'],
        ['America/New_York', '2026-01-06T05:00:00.000Z', '2026-01-10T04:59:59.999Z'],
    ])('Tuesday to Friday is four days in %s', (zone, start, end) => {
        expect(R.sprintDays(start, end, zone)).toEqual(['2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09']);
    });

    it('no day is lost or repeated when the clocks change', () => {
        expect(R.sprintDays('2026-10-30T04:00:00.000Z', '2026-11-03T04:59:59.999Z', 'America/New_York')).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
    });
});

describe('assigned hours', () => {
    it('a shared task is split evenly and counted once', () => {
        const result = capacity({ tasks: [task({ AssigneeUserId: [RAVI, NEHA], totalEstimatedTime: 10 * HOUR })] });
        expect(rowOf(result, RAVI).assignedMinutes).toBe(5 * HOUR);
        expect(rowOf(result, NEHA).assignedMinutes).toBe(5 * HOUR);
        expect(result.team.assignedMinutes).toBe(10 * HOUR);
    });

    it('minutes that do not divide evenly are neither lost nor counted twice', () => {
        const CARA = 'a00000000000000000000003';
        [[RAVI, NEHA], [RAVI, NEHA, CARA]].forEach((AssigneeUserId) => [100, 101, 47].forEach((totalEstimatedTime) => {
            const result = capacity({ tasks: [task({ AssigneeUserId, totalEstimatedTime }), task({ AssigneeUserId, totalEstimatedTime })] });
            const each = result.people.map((person) => person.assignedMinutes);
            expect(each.reduce((sum, minutes) => sum + minutes, 0)).toBe(2 * totalEstimatedTime);
            expect(each.every(Number.isInteger)).toBe(true);
            result.people.forEach((person) => expect(person.tasks.reduce((sum, entry) => sum + entry.minutes, 0)).toBe(person.assignedMinutes));
        }));
    });

    it('a shared task follows the hours each assignee has planned, and nobody else\'s', () => {
        const shared = task({ AssigneeUserId: [RAVI, NEHA], totalEstimatedTime: 12 * HOUR });
        const plannedByTask = { [shared._id]: { [RAVI]: 180, [NEHA]: 60, a00000000000000000000009: 600 } };
        const result = capacity({ tasks: [shared], plannedByTask });
        expect(rowOf(result, RAVI).assignedMinutes).toBe(9 * HOUR);
        expect(rowOf(result, NEHA).assignedMinutes).toBe(3 * HOUR);
    });

    it('a parent adds only what is above its subtasks, however deep they go', () => {
        const parent = task({ totalEstimatedTime: 10 * HOUR });
        const child = task({ ParentTaskId: parent._id, AssigneeUserId: [NEHA], totalEstimatedTime: 6 * HOUR });
        const grandchild = task({ ParentTaskId: child._id, AssigneeUserId: [NEHA], totalEstimatedTime: 8 * HOUR });
        const result = capacity({ tasks: [parent, child, grandchild] });
        expect(rowOf(result, RAVI).assignedMinutes).toBe(2 * HOUR);
        expect(rowOf(result, NEHA).assignedMinutes).toBe(8 * HOUR);
        expect(result.team.assignedMinutes).toBe(10 * HOUR);
    });

    it('a subtask whose parent is not in the sprint counts on its own', () => {
        expect(capacity({ tasks: [task({ ParentTaskId: 'e'.repeat(24), totalEstimatedTime: HOUR })] }).team.assignedMinutes).toBe(HOUR);
    });

    it('parents stored in a circle are still counted, once each', () => {
        const a = task({ totalEstimatedTime: HOUR });
        const b = task({ totalEstimatedTime: HOUR, ParentTaskId: a._id });
        a.ParentTaskId = b._id;
        expect(capacity({ tasks: [a, b] }).team.assignedMinutes).toBe(HOUR);
    });

    it('a task without an estimate uses its planned hours', () => {
        const planned = task();
        expect(capacity({ tasks: [planned], plannedByTask: { [planned._id]: { [RAVI]: 90 } } })).toMatchObject({ withoutEstimate: 0, team: { assignedMinutes: 90 } });
    });

    it('work of nobody and of a team is not assigned, and counts in the team\'s total', () => {
        const result = capacity({ tasks: [
            task({ AssigneeUserId: [], totalEstimatedTime: 3 * HOUR }),
            task({ AssigneeUserId: [TEAM], totalEstimatedTime: 2 * HOUR }),
            task({ AssigneeUserId: [RAVI, TEAM], totalEstimatedTime: 4 * HOUR }),
        ] });
        expect(result).toMatchObject({ unassignedMinutes: 7 * HOUR, team: { assignedMinutes: 9 * HOUR } });
        expect(result.people.map((person) => person.userId)).toEqual([RAVI]);
    });

    it('says how many tasks have no estimate, leaving out the ones their parent or subtasks speak for', () => {
        const estimated = task({ totalEstimatedTime: HOUR });
        const bare = task();
        const result = capacity({ tasks: [
            task({ AssigneeUserId: [] }), task(),
            estimated, task({ ParentTaskId: estimated._id }),
            bare, task({ ParentTaskId: bare._id, totalEstimatedTime: HOUR }),
        ] });
        expect(result.withoutEstimate).toBe(2);
    });
});

describe('the team', () => {
    it('is the people with work and the ones added, the most overloaded first', () => {
        const result = capacity({ tasks: [task({ totalEstimatedTime: 90 * HOUR })], chosen: [{ userId: NEHA, hoursPerDay: 4 }] });
        expect(result.people.map((person) => person.userId)).toEqual([RAVI, NEHA]);
        expect(rowOf(result, NEHA)).toMatchObject({ hoursPerDay: 4, ownHoursPerDay: 8, isAdded: true, availableMinutes: 40 * HOUR, status: 'free' });
        expect(result.team).toMatchObject({ availableMinutes: 120 * HOUR, assignedMinutes: 90 * HOUR, overMinutes: 0, peopleOver: 1 });
    });

    it('zero hours a day is kept as zero, and null means the person\'s own', () => {
        expect(rowOf(capacity({ chosen: [{ userId: NEHA, hoursPerDay: 0 }] }), NEHA).availableMinutes).toBe(0);
        expect(rowOf(capacity({ chosen: [{ userId: NEHA, hoursPerDay: null }] }), NEHA).availableMinutes).toBe(80 * HOUR);
    });

    it('someone who left keeps a row with nothing available while they hold work, and none after', () => {
        const belongs = (id) => id !== RAVI;
        expect(rowOf(capacity({ tasks: [task({ totalEstimatedTime: HOUR })], belongs }), RAVI)).toMatchObject({ hasLeft: true, availableMinutes: 0, overMinutes: HOUR });
        expect(capacity({ chosen: [{ userId: RAVI, hoursPerDay: 8 }], belongs }).people).toEqual([]);
    });

    it.each([[63, 'free'], [64, 'full'], [80, 'full'], [81, 'over']])('%i of 80 hours is %s', (hours, status) => {
        expect(rowOf(capacity({ tasks: [task({ totalEstimatedTime: hours * HOUR })] }), RAVI).status).toBe(status);
    });
});

describe('the people a lead may store', () => {
    it.each([
        ['no list', undefined],
        ['a bad id', [{ userId: 'ravi' }]],
        ['the same person twice', [{ userId: RAVI }, { userId: RAVI }]],
        ['more hours than a day has', [{ userId: RAVI, hoursPerDay: 24.5 }]],
        ['less than none', [{ userId: RAVI, hoursPerDay: -1 }]],
        ['a finer step than half an hour', [{ userId: RAVI, hoursPerDay: 4.25 }]],
        ['hours as text', [{ userId: RAVI, hoursPerDay: '4' }]],
    ])('refuses %s', (label, raw) => {
        expect(R.peopleFrom(raw).error).toEqual(expect.any(String));
    });

    it('keeps the id and the hours, and nothing else of what was sent', () => {
        expect(R.peopleFrom([{ userId: RAVI, hoursPerDay: 4.5, name: 'Ravi' }, { userId: NEHA }])).toEqual({ people: [{ userId: RAVI, hoursPerDay: 4.5 }, { userId: NEHA, hoursPerDay: null }] });
    });
});
