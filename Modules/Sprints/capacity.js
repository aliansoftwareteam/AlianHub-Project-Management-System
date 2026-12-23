const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { dbCollections } = require('../../Config/collections');
const { ACTIVE_SEAT } = require('../../Config/seatStatus');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { getRoleType, isPrivileged, isWritable, evaluatePermission } = require('../../Config/permissionGuard');
const { PRIVATE_PROJECTS, seesEveryPrivateProject } = require('../../Config/rulePermissions');
const { PROJECT_ACCESS_FIELDS } = require('../../Config/projectAccess');
const { TEAM_PREFIX } = require('../../Config/companyMembers');
const { weekOfProject } = require('../Company/helpers/companyWeek');
const { safeTimeZone, grantsEveryone, SHEET_PERMISSION } = require('../TimeSheet/helpers/timeScope');
const { namesTimeOff } = require('../TimeSheet/helpers/planVisibility');
const { mayListTasksIn } = require('../Tasks/helpers/taskListProjects');
const logger = require('../../Config/loggerConfig');
const rules = require('./capacityRules');
const { deriveState, STATE_CLOSED } = require('./scrumRules');
const { namedPeopleRefusal } = require('../../Config/projectPeople');
const { announceList } = require('./helpers/listEvents');

const SPRINT_LEAD = 'project.project_sprint_create';
const TRASHED = 1;
const START_WAIT_MS = 2000;
const CLOSED_REFUSAL = 'A completed sprint cannot be edited.';

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const people = (ids) => ids.filter((id) => rules.OBJECT_ID.test(id));

const sprintOf = (companyId, sprintId) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.SPRINTS, data: [{ _id: oid(sprintId), deletedStatusKey: { $ne: TRASHED } }],
}, 'findOne');

const projectOf = (companyId, projectId) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.PROJECTS, data: [{ _id: oid(projectId) }, { ...PROJECT_ACCESS_FIELDS, workingDays: 1 }],
}, 'findOne');

const tasksOf = (companyId, sprintId) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.TASKS,
    data: [
        { sprintId: oid(sprintId), deletedStatusKey: { $in: [0, 2, undefined] }, mainChat: { $ne: true } },
        '_id TaskKey TaskName statusType totalEstimatedTime AssigneeUserId ParentTaskId',
    ],
}, 'find');

const plannedByTask = async (companyId, taskIds) => {
    if (!taskIds.length) return {};
    const groups = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.ESTIMATES_TIME,
        data: [[
            { $match: { TaskId: { $in: taskIds } } },
            { $group: { _id: { taskId: '$TaskId', userId: '$UserId' }, minutes: { $sum: '$EstimatedTime' } } },
        ]],
    }, 'aggregate');
    const planned = {};
    (groups || []).forEach(({ _id, minutes }) => {
        if (!_id || !_id.userId) return;
        (planned[String(_id.taskId)] = planned[String(_id.taskId)] || {})[String(_id.userId)] = Number(minutes) || 0;
    });
    return planned;
};

const byId = (rows, key) => Object.fromEntries((rows || []).map((row) => [String(row[key]), row]));

const usersOf = async (userIds) => byId(userIds.length ? await MongoDbCrudOpration(dbCollections.GLOBAL, {
    type: SCHEMA_TYPE.USERS,
    data: [{ _id: { $in: userIds.map(oid) } }, { Employee_Name: 1, Employee_Email: 1, Employee_profileImageURL: 1, workingHours: 1 }],
}, 'find') : [], '_id');

const seatsOf = async (companyId, userIds) => byId(userIds.length ? await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.COMPANY_USERS, data: [{ ...ACTIVE_SEAT, userId: { $in: userIds } }, { userId: 1, roleType: 1 }],
}, 'find') : [], 'userId');

const timeOffOf = async (companyId, userIds, days) => {
    const rows = userIds.length && days.length ? await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PTO_ENTRIES,
        data: [{
            userId: { $in: userIds },
            status: 'approved',
            deletedStatusKey: { $ne: TRASHED },
            startDate: { $lte: new Date(`${days[days.length - 1]}T23:59:59.999Z`) },
            endDate: { $gte: new Date(`${days[0]}T00:00:00.000Z`) },
        }, { userId: 1, status: 1, startDate: 1, endDate: 1, hoursPerDay: 1 }],
    }, 'find') : [];
    const byUser = {};
    (rows || []).forEach((row) => { (byUser[String(row.userId)] = byUser[String(row.userId)] || []).push(row); });
    return byUser;
};

/* Config/projectAccess.js decides this for one person at a time; a sprint asks it of its whole team, so it is
 * answered here from one read of the seats, one of the teams on a private project, and the rules of each role. */
const belongsTo = async (companyId, project, seats) => {
    const seated = (id) => Boolean(seats[id]);
    if (project.isPersonal === true) return (id) => seated(id) && String(project.personalOwner) === id;
    if (project.isPrivateSpace !== true) return seated;

    const named = (project.AssigneeUserId || []).map(String);
    const teamIds = named.filter((id) => id.startsWith(TEAM_PREFIX)).map((id) => id.slice(TEAM_PREFIX.length)).filter((id) => rules.OBJECT_ID.test(id));
    const teams = teamIds.length ? await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.TEAMS_MANAGEMENT, data: [{ _id: { $in: teamIds.map(oid) } }, { assigneeUsersArray: 1 }],
    }, 'find') : [];
    const onProject = new Set([...named, ...(teams || []).flatMap((team) => (team.assigneeUsersArray || []).map(String))]);

    const roleHolders = new Map(Object.values(seats).filter((seat) => !isPrivileged(seat.roleType)).map((seat) => [seat.roleType, String(seat.userId)]));
    const openRoles = new Set();
    await Promise.all([...roleHolders].map(async ([roleType, userId]) => {
        if (seesEveryPrivateProject(await evaluatePermission(companyId, userId, PRIVATE_PROJECTS))) openRoles.add(roleType);
    }));
    return (id) => seated(id) && (isPrivileged(seats[id].roleType) || onProject.has(id) || openRoles.has(seats[id].roleType));
};

const daysOf = (sprint, timeZone) => (sprint.startDate && sprint.endDate
    ? rules.sprintDays(sprint.startDate, sprint.endDate, safeTimeZone(timeZone))
    : []);

/* The whole team's capacity, for no one in particular: whoever answers a person with it narrows it first. */
const teamCapacity = async (companyId, sprint, days) => {
    const [project, tasks] = await Promise.all([projectOf(companyId, sprint.projectId), tasksOf(companyId, sprint._id)]);
    if (!project) throw new Error('The project of this sprint could not be read.');
    const chosen = rules.chosenPeople(sprint);
    const userIds = people([...new Set([
        ...(tasks || []).flatMap((task) => (task.AssigneeUserId || []).map(String)),
        ...chosen.map((entry) => String(entry.userId)),
    ])]);
    const [week, planned, users, seats, timeOff] = await Promise.all([
        weekOfProject(companyId, project),
        plannedByTask(companyId, (tasks || []).map((task) => String(task._id))),
        usersOf(userIds),
        seatsOf(companyId, userIds),
        timeOffOf(companyId, userIds, days),
    ]);
    const belongs = await belongsTo(companyId, project, seats);
    return rules.capacityOf({ days, week, tasks: tasks || [], plannedByTask: planned, chosen, users, timeOff, belongs });
};

const seesTeamOf = async (companyId, uid, projectId) => isPrivileged(await getRoleType(companyId, uid))
    || isWritable(await evaluatePermission(companyId, uid, SPRINT_LEAD, { projectId: String(projectId) }))
    || grantsEveryone(companyId, uid, SHEET_PERMISSION.workload);

const rightsOf = async (companyId, uid, projectId) => {
    const companyWide = isPrivileged(await getRoleType(companyId, uid));
    if (companyWide) return { uid, companyWide, isLead: true, seesTeam: true, listsTasks: true };
    const [lead, everyone, listsTasks] = await Promise.all([
        evaluatePermission(companyId, uid, SPRINT_LEAD, { projectId: String(projectId) }),
        grantsEveryone(companyId, uid, SHEET_PERMISSION.workload),
        mayListTasksIn(companyId, uid, projectId),
    ]);
    return { uid, companyWide, isLead: isWritable(lead), seesTeam: isWritable(lead) || everyone, listsTasks };
};

const personFor = (rights) => ({ unavailableMinutes, tasks, ...person }) => ({
    ...person,
    unavailableMinutes,
    isTimeOff: unavailableMinutes > 0 && namesTimeOff(rights, person.userId),
    tasks: rights.listsTasks ? tasks : [],
});

const narrowed = (capacity, rights) => {
    if (rights.seesTeam) return { ...capacity, scope: 'team', people: capacity.people.map(personFor(rights)) };
    return {
        workingDays: capacity.workingDays,
        scope: 'self',
        team: null,
        unassignedMinutes: null,
        withoutEstimate: null,
        people: capacity.people.filter((person) => person.userId === rights.uid).map(personFor(rights)),
    };
};

const NOTHING_YET = { workingDays: 0, team: null, unassignedMinutes: null, withoutEstimate: null, people: [] };

const refuse = (res, statusCode, statusText) => res.status(statusCode).json({ status: false, statusText });

/* GET /api/v2/sprints/capacity?sprintId=&timeZone= */
exports.getSprintCapacity = async (req, res) => {
    try {
        const companyId = String(req.headers['companyid'] || '');
        const { sprintId, timeZone } = req.query || {};
        if (!companyId || !rules.OBJECT_ID.test(String(sprintId || ''))) return refuse(res, 400, 'companyId and a valid sprintId are required.');
        const sprint = await sprintOf(companyId, sprintId);
        if (!sprint) return refuse(res, 404, 'Sprint not found.');

        const rights = await rightsOf(companyId, String(req.uid || ''), sprint.projectId);
        const days = daysOf(sprint, timeZone);
        const capacity = days.length
            ? narrowed(await teamCapacity(companyId, sprint, days), rights)
            : { ...NOTHING_YET, scope: rights.seesTeam ? 'team' : 'self' };
        return res.status(200).json({
            status: true,
            statusText: 'Sprint capacity',
            data: {
                sprintId: String(sprint._id),
                startDate: sprint.startDate || null,
                endDate: sprint.endDate || null,
                reason: days.length ? '' : 'no_dates',
                canEdit: rights.isLead && deriveState(sprint) !== STATE_CLOSED,
                ...capacity,
            },
        });
    } catch (error) {
        logger.error(`getSprintCapacity: ${(error && error.message) || error}`);
        return refuse(res, 500, 'The sprint capacity could not be worked out.');
    }
};

/* The figures kept when the sprint started, for those who may see the team's; null for anybody else and for a sprint that kept none. */
exports.keptCapacity = async (companyId, uid, sprint) => {
    const kept = (sprint.commitment && sprint.commitment.capacity) || null;
    return kept && await seesTeamOf(companyId, uid, sprint.projectId) ? kept : null;
};

/* What a sprint that starts now keeps of its capacity, or null when it cannot be told in time: a start never waits on it. */
exports.capacityAtStart = async (companyId, sprint, timeZone) => {
    let timer;
    const tooLate = new Promise((resolve) => { timer = setTimeout(() => resolve(null), START_WAIT_MS); });
    try {
        const capacity = await Promise.race([teamCapacity(companyId, sprint, daysOf(sprint, timeZone)), tooLate]);
        return capacity && rules.commitmentCapacity(capacity);
    } catch (error) {
        logger.error(`capacityAtStart: ${(error && error.message) || error}`);
        return null;
    } finally {
        clearTimeout(timer);
    }
};

/* PUT /api/v2/sprints/capacity   body: { sprintId, people: [{ userId, hoursPerDay }] } */
exports.setSprintCapacity = async (req, res) => {
    try {
        const companyId = String(req.headers['companyid'] || '');
        const { sprintId, people: wanted } = req.body || {};
        if (!companyId || !rules.OBJECT_ID.test(String(sprintId || ''))) return refuse(res, 400, 'companyId and a valid sprintId are required.');
        const { people: chosen, error } = rules.peopleFrom(wanted);
        if (error) return refuse(res, 400, error);

        const sprint = await sprintOf(companyId, sprintId);
        if (!sprint) return refuse(res, 404, 'Sprint not found.');
        if (sprint.isScrum !== true) return refuse(res, 400, 'That list is not a sprint.');
        if (deriveState(sprint) === STATE_CLOSED) return refuse(res, 400, CLOSED_REFUSAL);

        // Someone who left since they were added must not stop the lead from saving the others.
        const known = new Set(rules.chosenPeople(sprint).map((entry) => String(entry.userId)));
        const refusal = await namedPeopleRefusal(companyId, String(sprint.projectId), chosen.map((entry) => entry.userId).filter((id) => !known.has(id)));
        if (refusal) return refuse(res, 400, refusal);

        const saved = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.SPRINTS,
            data: [{ _id: sprint._id, state: { $ne: STATE_CLOSED } }, { $set: { capacity: { people: chosen } } }, { returnDocument: 'after' }],
        }, 'findOneAndUpdate');
        if (!saved) return refuse(res, 400, CLOSED_REFUSAL);
        announceList('update', companyId, saved);
        return res.status(200).json({ status: true, statusText: 'Sprint capacity saved.', data: saved });
    } catch (error) {
        logger.error(`setSprintCapacity: ${(error && error.message) || error}`);
        return refuse(res, 500, 'The sprint capacity could not be saved.');
    }
};
