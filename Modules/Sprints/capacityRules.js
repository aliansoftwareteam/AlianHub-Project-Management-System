const { DateTime } = require('luxon');
const { userUtilization } = require('../CapacityPlanning/helpers/capacityRules');
const { pointShares } = require('../TimeSheet/helpers/workloadUnits');
const { DEFAULT_HOURS_PER_DAY: FULL_DAY_OFF_HOURS } = require('../Pto/helpers/ptoRules');
const { workingDaysFor } = require('../Company/helpers/workingDays');
const { DONE_STATUS_TYPE } = require('./scrumRules');

const DEFAULT_OWN_HOURS = 8;
const MAX_HOURS_PER_DAY = 24;
const HOURS_STEP = 0.5;
const MAX_PEOPLE = 200;
const MAX_SPRINT_DAYS = 1100;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const positive = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

/* 'YYYY-MM-DD' of every day from the first to the last, as the calendar of `zone` reads the two moments. */
const sprintDays = (startDate, endDate, zone) => {
    const first = DateTime.fromJSDate(new Date(startDate), { zone }).startOf('day');
    const last = DateTime.fromJSDate(new Date(endDate), { zone }).startOf('day');
    if (!first.isValid || !last.isValid) return [];
    const days = [];
    for (let day = first; day <= last && days.length < MAX_SPRINT_DAYS; day = day.plus({ days: 1 })) days.push(day.toISODate());
    return days;
};

const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const workingOnly = (days, week) => days.filter((day) => week.includes(weekdayOf(day)));

/* Time off is stored as whole days at UTC midnight, whatever the zone of the person who asked for it. */
const isoDay = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const ownHoursOf = (user) => positive(user && user.workingHours && user.workingHours.capacity) || DEFAULT_OWN_HOURS;

const ownWeekOf = (user, week) => workingDaysFor({ workingDays: week }, {
    workingDays: ((user && user.workingHours && user.workingHours.days) || []).map(Number),
});

/* The part of a working day one entry takes: a full day is entered as 9 hours whatever the person's own day is. */
const partTakenBy = (entry, ownHours) => {
    const hours = positive(entry.hoursPerDay) || FULL_DAY_OFF_HOURS;
    return hours >= Math.min(FULL_DAY_OFF_HOURS, ownHours) ? 1 : hours / FULL_DAY_OFF_HOURS;
};

const partOffOn = (day, entries, ownHours) => Math.min(1, entries
    .filter((entry) => isoDay(entry.startDate) <= day && day <= isoDay(entry.endDate))
    .reduce((sum, entry) => sum + partTakenBy(entry, ownHours), 0));

const personAvailability = ({ days, week, hoursPerDay, ownHoursPerDay, timeOff = [] }) => {
    const approved = timeOff.filter((entry) => entry && entry.status === 'approved');
    const working = workingOnly(days, week);
    const daysOff = working.reduce((sum, day) => sum + partOffOn(day, approved, ownHoursPerDay), 0);
    const totalMinutes = Math.round(working.length * hoursPerDay * 60);
    const unavailableMinutes = Math.round(daysOff * hoursPerDay * 60);
    return {
        workingDays: working.length,
        unavailableDays: Math.round(daysOff * 100) / 100,
        unavailableMinutes,
        availableMinutes: totalMinutes - unavailableMinutes,
    };
};

const totalOf = (minutesByUser) => Object.values(minutesByUser || {}).reduce((sum, minutes) => sum + positive(minutes), 0);

/* What each task adds to the sprint. A task's estimate and its subtasks' are the same work told twice, so the larger
 * of the two counts: the subtasks keep theirs and the parent adds only what is above their sum. A task whose own work
 * is told by its subtasks or by its parent is not one "without an estimate". */
const taskMinutes = (tasks, plannedByTask) => {
    const byId = new Map(tasks.map((task) => [String(task._id), task]));
    const childrenOf = new Map();
    const parentOf = (task) => (byId.has(String(task.ParentTaskId || '')) && String(task.ParentTaskId) !== String(task._id) ? String(task.ParentTaskId) : '');
    tasks.forEach((task) => {
        const parent = parentOf(task);
        if (parent) childrenOf.set(parent, [...(childrenOf.get(parent) || []), String(task._id)]);
    });

    const told = (id) => positive(byId.get(id).totalEstimatedTime) || totalOf(plannedByTask[id]);
    const added = new Map();
    const settle = (id, underEstimate) => {
        const own = told(id);
        added.set(id, { minutes: 0, unestimated: false });
        const below = (childrenOf.get(id) || [])
            .filter((child) => !added.has(child))
            .reduce((sum, child) => sum + settle(child, underEstimate || own > 0), 0);
        added.set(id, { minutes: Math.max(0, own - below), unestimated: !own && !below && !underEstimate });
        return Math.max(own, below);
    };
    tasks.filter((task) => !parentOf(task)).forEach((task) => settle(String(task._id), false));
    // Left over only when stored parents form a circle.
    tasks.filter((task) => !added.has(String(task._id))).forEach((task) => settle(String(task._id), false));
    return added;
};

const isPerson = (id) => OBJECT_ID.test(id);

/* Whole minutes that add up to the task: the minutes lost by cutting each share go to the largest cut parts, so the
 * people of a sprint and what nobody has never add up to more than the team. */
const wholeShares = (shares, minutes) => {
    const cut = Object.entries(shares).map(([id, share]) => ({ id, whole: Math.floor(share), left: share - Math.floor(share) }));
    const missing = minutes - cut.reduce((sum, entry) => sum + entry.whole, 0);
    return Object.fromEntries(cut.sort((a, b) => b.left - a.left).map(({ id, whole }, at) => [id, whole + (at < missing ? 1 : 0)]));
};

/* A share that belongs to nobody in particular, or to a team, is not assigned. */
const assignedWork = (tasks, plannedByTask = {}) => {
    const added = taskMinutes(tasks, plannedByTask);
    const people = {};
    let totalMinutes = 0;
    let unassignedMinutes = 0;
    let withoutEstimate = 0;
    tasks.forEach((task) => {
        const id = String(task._id);
        const { unestimated } = added.get(id);
        const minutes = Math.round(added.get(id).minutes);
        const assignees = [...new Set((task.AssigneeUserId || []).map(String).filter(Boolean))];
        const planned = Object.fromEntries(Object.entries(plannedByTask[id] || {}).filter(([userId]) => assignees.includes(userId)));
        const shares = wholeShares(pointShares({ points: minutes, AssigneeUserId: assignees }, planned), minutes);
        totalMinutes += minutes;
        if (unestimated) withoutEstimate += 1;
        const persons = assignees.filter(isPerson);
        unassignedMinutes += persons.length ? assignees.filter((entry) => !isPerson(entry)).reduce((sum, entry) => sum + (shares[entry] || 0), 0) : minutes;
        persons.forEach((userId) => {
            const person = people[userId] || (people[userId] = { minutes: 0, tasks: [] });
            person.minutes += shares[userId] || 0;
            person.tasks.push({
                _id: id,
                TaskKey: task.TaskKey || '',
                TaskName: task.TaskName || '',
                minutes: shares[userId] || 0,
                unestimated,
                done: String(task.statusType || '') === DONE_STATUS_TYPE,
            });
        });
    });
    return { people, totalMinutes, unassignedMinutes, withoutEstimate };
};

const STATUS = { over: 'over', full: 'full', under: 'free' };

const loadOf = (availableMinutes, assignedMinutes) => ({
    availableMinutes,
    assignedMinutes,
    overMinutes: Math.max(0, assignedMinutes - availableMinutes),
    status: STATUS[userUtilization({ capacityHours: availableMinutes, allocatedHours: assignedMinutes }).status],
});

const freeMinutes = (row) => row.availableMinutes - row.assignedMinutes;

/* `users` and `timeOff` are keyed by user id; `belongs` says who still holds a seat and can open the project. */
const capacityOf = ({ days, week, tasks, plannedByTask, chosen = [], users = {}, timeOff = {}, belongs = () => true }) => {
    const work = assignedWork(tasks, plannedByTask);
    const chosenById = new Map(chosen.map((entry) => [String(entry.userId), entry]));
    const added = [...chosenById.keys()].filter((id) => belongs(id));
    const people = [...new Set([...Object.keys(work.people), ...added])].map((userId) => {
        const user = users[userId] || {};
        const entry = chosenById.get(userId);
        const ownHoursPerDay = ownHoursOf(user);
        const isSet = Boolean(entry) && entry.hoursPerDay !== null && entry.hoursPerDay !== undefined;
        const hoursPerDay = isSet ? Number(entry.hoursPerDay) : ownHoursPerDay;
        const hasLeft = !belongs(userId);
        const availability = hasLeft
            ? { workingDays: 0, unavailableDays: 0, unavailableMinutes: 0, availableMinutes: 0 }
            : personAvailability({ days, week: ownWeekOf(user, week), hoursPerDay, ownHoursPerDay, timeOff: timeOff[userId] });
        const assigned = work.people[userId] || { minutes: 0, tasks: [] };
        return {
            userId,
            name: user.Employee_Name || user.Employee_Email || '',
            avatar: user.Employee_profileImageURL || '',
            hoursPerDay,
            ownHoursPerDay,
            hasOwnHours: !isSet,
            isAdded: Boolean(entry),
            hasLeft,
            ...availability,
            ...loadOf(availability.availableMinutes, assigned.minutes),
            tasks: assigned.tasks.sort((a, b) => b.minutes - a.minutes),
        };
    }).sort((a, b) => freeMinutes(a) - freeMinutes(b) || a.name.localeCompare(b.name));

    return {
        workingDays: workingOnly(days, week).length,
        team: {
            ...loadOf(people.reduce((sum, person) => sum + person.availableMinutes, 0), work.totalMinutes),
            peopleOver: people.filter((person) => person.overMinutes > 0).length,
        },
        unassignedMinutes: work.unassignedMinutes,
        withoutEstimate: work.withoutEstimate,
        people,
    };
};

const validHours = (value) => typeof value === 'number' && value >= 0 && value <= MAX_HOURS_PER_DAY && Number.isInteger(value / HOURS_STEP);

/* { people } to store, or { error } to show. */
const peopleFrom = (raw) => {
    if (!Array.isArray(raw)) return { error: 'people must be a list.' };
    if (raw.length > MAX_PEOPLE) return { error: `A sprint takes at most ${MAX_PEOPLE} people.` };
    const people = [];
    const seen = new Set();
    for (const entry of raw) {
        const userId = String((entry && entry.userId) || '').toLowerCase();
        if (!OBJECT_ID.test(userId)) return { error: 'Every person needs a valid userId.' };
        if (seen.has(userId)) return { error: 'A person can be on the sprint only once.' };
        const hoursPerDay = entry.hoursPerDay === undefined ? null : entry.hoursPerDay;
        if (hoursPerDay !== null && !validHours(hoursPerDay)) return { error: `Hours a day must be from 0 to ${MAX_HOURS_PER_DAY}, in steps of ${HOURS_STEP}.` };
        seen.add(userId);
        people.push({ userId, hoursPerDay });
    }
    return { people };
};

const chosenPeople = (sprint) => ((sprint && sprint.capacity && Array.isArray(sprint.capacity.people)) ? sprint.capacity.people : []);

const commitmentCapacity = ({ team }) => ({
    availableMinutes: team.availableMinutes,
    assignedMinutes: team.assignedMinutes,
    peopleOver: team.peopleOver,
});

module.exports = {
    OBJECT_ID,
    sprintDays,
    personAvailability,
    assignedWork,
    capacityOf,
    peopleFrom,
    chosenPeople,
    commitmentCapacity,
};
