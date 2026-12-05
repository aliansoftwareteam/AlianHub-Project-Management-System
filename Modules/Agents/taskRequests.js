const mongoose = require('mongoose');
const { DateTime, IANAZone } = require('luxon');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { dbCollections } = require('../../Config/collections');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { nonMembersOf, NOT_A_MEMBER } = require('../../Config/companyMembers');
const { idForms } = require('../../utils/mongo-handler/objectIdKeys');
const socketEmitter = require('../../event/socketEventEmitter');
const tools = require('../Automations/engine/tools');
const permissions = require('./permissions');
const { runAs, byline, markOf } = require('./actingAgent');
const { descriptionBlockFrom } = require('../Tasks/helpers/descriptionBlock');

// Task changes an agent makes the way a person makes them: each goes through the task routes' own
// preparation (Modules/Tasks/helpers/taskWriteFields) and handler (taskMongo), as the person behind
// the agent, so the write guard, the history, the notifications and the counters are the web app's.
// The handlers pull in most of the task domain, so they are loaded on first use.

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const PRIORITIES = Object.freeze(['URGENT', 'HIGH', 'MEDIUM', 'LOW']);
const PRIORITY_NAMES = Object.freeze({ URGENT: 'Urgent', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' });
const TITLE_MAX = 250;
const DESCRIPTION_MAX = 20000;
const ESTIMATE_MAX_MINUTES = 100000;
const ASSIGNEES_MAX = 20;
const LIVE = 0;
const TRASHED = 1;
const ARCHIVED = 2;
const ARCHIVED_WITH_PARENT = 3;
const ASSIGN_MODES = Object.freeze(['set', 'add', 'remove']);
const LINK_KINDS = Object.freeze(['pr', 'branch', 'doc', 'url']);
const LINKS_MAX = 10;
const NO_KEY = '--';
const KEY_READS = 10;
const KEY_WAIT_MS = 30;
const CANNOT_OPEN_PROJECT = 'Someone named here cannot open this project. Pick people who are on the project, or ask the person to add them first.';
const SUBTASK_MOVES_WITH_PARENT = 'A subtask moves with its parent: move the top-level task instead.';

const refuse = (message) => new tools.DeterministicError(message);
const idOf = (value) => (value === undefined || value === null ? '' : String(value));
const oid = (value) => new mongoose.Types.ObjectId(String(value));

const personOf = (actor) => {
    const uid = idOf(actor && actor.userId);
    if (!OBJECT_ID.test(uid)) throw refuse('This change has to be made for a person. Ask the person to connect you again.');
    return uid;
};

/* Who a change is made as, and the agent it was made through: the activity log names both. `mark` is what the
 * history rows and the events of that change carry; `depth` is the depth of the event the agent answered. */
const whoOf = (actor, depth = 0) => {
    const uid = personOf(actor);
    if (!actor || actor.kind !== 'agent') return { uid, via: '', mark: null };
    const mark = markOf(actor, uid, depth);
    return { uid, via: mark.agentName, mark };
};

/* The person's name arrives escaped from the route's own preparation; the agent's is escaped here. */
const namedWith = (who, person, escapeText) => ({ ...person, Employee_Name: byline(escapeText(who.via), person.Employee_Name) });

const liveTask = async (companyId, taskId) => {
    const task = await tools.getTask(companyId, taskId);
    if (Number(task.deletedStatusKey) === TRASHED) throw refuse(`Task ${taskId} was not found. Check the id, or ask the person which task they mean.`);
    return task;
};

const storedProject = async (companyId, projectId) => {
    const project = OBJECT_ID.test(idOf(projectId))
        ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PROJECTS, data: [{ _id: oid(projectId), deletedStatusKey: { $nin: [1] } }] }, 'findOne')
        : null;
    if (!project) throw refuse('That project was not found. Ask the person which project they mean.');
    return project;
};

const zoneOf = async (uid) => {
    const user = await Promise.resolve(MongoDbCrudOpration(dbCollections.GLOBAL, { type: SCHEMA_TYPE.USERS, data: [{ _id: oid(uid) }, { Time_Zone: 1 }] }, 'findOne')).catch(() => null);
    return user && user.Time_Zone && IANAZone.isValidZone(user.Time_Zone) ? user.Time_Zone : 'UTC';
};

/* A day is its start in the zone of the person the change is made as, as the date picker stores a picked day. */
const instantOf = (value, zone) => {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return null;
    const at = ISO_DAY.test(text) ? DateTime.fromISO(text, { zone }).startOf('day') : DateTime.fromISO(text, { setZone: true });
    return at.isValid ? at.toUTC().toISO() : null;
};

const sameInstant = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

/* One task action as `who.uid`: the body the web app sends, the route's preparation, then its handler.
 * `beside` is what the handler takes from the server alone, never from a body. */
const asRoute = async (companyId, who, action, body, beside = {}) => {
    const { prepareTaskRequest, TASK_ACTION_FIELDS, TaskWriteRefusal, escapeText } = require('../Tasks/helpers/taskWriteFields');
    const { taskMongo } = require('../Tasks/helpers/task_class_Mongo');
    const request = { uid: who.uid, aud: String(companyId), headers: { companyid: String(companyId) }, body: { action, ...body } };
    try {
        const { payload } = await prepareTaskRequest(request, TASK_ACTION_FIELDS[action], action);
        if (who.via) {
            ['userData', 'user'].filter((key) => payload[key]).forEach((key) => { payload[key] = namedWith(who, payload[key], escapeText); });
        }
        const out = await runAs(who.mark, () => taskMongo[action]({ ...payload, ...beside }));
        if (out && out.status === false) throw refuse(out.statusText || out.message || `That change did not do anything. Read the task again, then try once more or tell the person.`);
        return out;
    } catch (error) {
        if (error instanceof TaskWriteRefusal) throw refuse(error.message);
        throw error;
    }
};

const taskRef = (task) => ({ _id: idOf(task._id), TaskName: task.TaskName || '', sprintId: idOf(task.sprintId), folderObjId: idOf(task.folderObjId) });

const { reasonOf } = require('../Tasks/helpers/taskFlag');

const EDITS = Object.freeze({
    TaskName: {
        clean: (value) => {
            const title = typeof value === 'string' ? value.trim() : '';
            if (!title || title.length > TITLE_MAX) throw refuse(`The title must be between 1 and ${TITLE_MAX} characters. Shorten it and try again.`);
            return title;
        },
        same: (task, value) => task.TaskName === value,
        previous: (task) => ({ TaskName: task.TaskName }),
        write: ({ companyId, who, task, value }) => asRoute(companyId, who, 'updateTaskName', { firebaseObj: { TaskName: value }, projectData: {}, taskData: taskRef(task), obj: {} }),
    },
    rawDescription: {
        clean: (value) => {
            if (typeof value !== 'string' || value.length > DESCRIPTION_MAX) throw refuse(`The description can be at most ${DESCRIPTION_MAX} characters. Shorten it and try again.`);
            return value;
        },
        same: (task, value) => (task.rawDescription || '') === value,
        previous: (task) => ({ rawDescription: task.rawDescription === undefined ? null : task.rawDescription, descriptionBlock: task.descriptionBlock === undefined ? null : task.descriptionBlock }),
        write: ({ companyId, who, task, value }) => {
            return asRoute(companyId, who, 'updateDescription', { companyId, task: { _id: idOf(task._id) }, text: { blocks: descriptionBlockFrom(value), text: value } });
        },
    },
    Task_Priority: {
        clean: (value) => {
            const priority = String(value || '').toUpperCase();
            if (!PRIORITIES.includes(priority)) throw refuse(`The priority must be one of ${PRIORITIES.join(', ')}. Pick one and try again.`);
            return priority;
        },
        same: (task, value) => task.Task_Priority === value,
        previous: (task) => ({ Task_Priority: task.Task_Priority === undefined ? null : task.Task_Priority }),
        write: ({ companyId, who, task, value }) => asRoute(companyId, who, 'updatePriority', {
            firebaseObj: { Task_Priority: value }, projectData: {}, taskData: taskRef(task), isUpdateTask: true,
            priorityObj: { priorityName: PRIORITY_NAMES[task.Task_Priority] || '', newPriorityName: PRIORITY_NAMES[value] },
        }),
    },
    DueDate: {
        clean: (value, zone) => {
            if (value === null) return null;
            const due = instantOf(value, zone);
            if (!due) throw refuse('The due date must be a day as YYYY-MM-DD, or a day and time. To clear it, send null.');
            return due;
        },
        same: (task, value) => sameInstant(task.DueDate, value),
        previous: (task) => ({ DueDate: task.DueDate || null, dueDateDeadLine: task.dueDateDeadLine || null }),
        write: ({ companyId, who, task, value, zone }) => {
            const earlier = (Array.isArray(task.dueDateDeadLine) ? task.dueDateDeadLine : []).filter((row) => row && row.date).map((row) => ({ date: new Date(row.date).toISOString() }));
            return asRoute(companyId, who, 'updateDueDate', {
                firebaseObj: { DueDate: value, dueDateDeadLine: value ? [...earlier, { date: value }] : earlier },
                project: {}, task: taskRef(task), obj: { notify: true }, timeZone: zone, isUpdateTask: true,
            });
        },
    },
    startDate: {
        clean: (value, zone) => {
            const start = instantOf(value, zone);
            if (!start) throw refuse('The start date must be a day as YYYY-MM-DD, or a day and time.');
            return start;
        },
        same: (task, value) => sameInstant(task.startDate, value),
        previous: (task) => ({ startDate: task.startDate || null }),
        write: ({ companyId, who, task, value, zone }) => asRoute(companyId, who, 'updateStartDate', {
            firebaseObj: { startDate: value }, project: {}, task: taskRef(task), obj: { notify: true }, timeZone: zone, isUpdateTask: true,
        }),
    },
    totalEstimatedTime: {
        clean: (value) => {
            if (!Number.isInteger(value) || value < 0 || value > ESTIMATE_MAX_MINUTES) throw refuse(`The estimate must be a whole number of minutes from 0 to ${ESTIMATE_MAX_MINUTES}.`);
            return value;
        },
        same: (task, value) => (Number(task.totalEstimatedTime) || 0) === value,
        previous: (task) => ({ totalEstimatedTime: task.totalEstimatedTime === undefined ? null : task.totalEstimatedTime }),
        write: ({ companyId, who, task, value, note }) => asRoute(companyId, who, 'updateTaskTotalEstimate', {
            firebaseObj: { totalEstimatedTime: value }, projectData: {}, taskData: taskRef(task), obj: note ? { reason: note } : {},
        }),
    },
    flagged: {
        clean: (value) => {
            const given = value !== null && typeof value === 'object' ? value : { flagged: value };
            if (typeof given.flagged !== 'boolean') throw refuse('Say true to mark the task for attention, or false to clear the mark.');
            return { flagged: given.flagged, reason: given.flagged ? reasonOf(given.reason) : '' };
        },
        same: (task, value) => (task.flagged === true) === value.flagged && (!value.flagged || (task.flagReason || '') === value.reason),
        previous: (task) => ({ flagged: task.flagged === true, flagReason: task.flagReason || null, flaggedBy: task.flaggedBy || null, flaggedAt: task.flaggedAt || null }),
        write: ({ companyId, who, task, value }) => asRoute(companyId, who, 'updateFlag', { companyId, taskId: idOf(task._id), flagged: value.flagged, reason: value.reason }),
    },
});

const cannotOpen = async (companyId, projectId, userIds) => {
    const { canReadProject } = require('../../Config/projectAccess');
    for (const id of userIds) {
        if (!(await canReadProject(companyId, id, projectId)).allowed) return true;
    }
    return false;
};

/* The ids a write names as assignees, once each is an active member who can open the project. `held` stay nameable. */
const assignable = async (companyId, projectId, userIds, held = []) => {
    const named = Array.isArray(userIds) ? [...new Set(userIds.map(idOf))] : null;
    if (!named || named.length > ASSIGNEES_MAX || named.some((id) => !OBJECT_ID.test(id))) throw refuse(`Name at most ${ASSIGNEES_MAX} people, each by member id. Find ids with members.list.`);
    const added = named.filter((id) => !held.includes(id));
    if ((await nonMembersOf(companyId, added)).length) throw refuse(NOT_A_MEMBER);
    if (await cannotOpen(companyId, projectId, added)) throw refuse(CANNOT_OPEN_PROJECT);
    return named;
};

const peopleWhoOpen = async (companyId, projectId, userIds) => {
    const { canReadProject } = require('../../Config/projectAccess');
    const kept = [];
    for (const id of userIds) {
        if ((await canReadProject(companyId, id, projectId)).allowed) kept.push(id);
    }
    return kept;
};

const flatStatus = (row) => (row && row.convertStatus ? row.convertStatus : row);

/* The source project's statuses and task types, each with the destination's it becomes: the mapping a
 * person picks in the move dialog, chosen here by name, then by kind, then the destination's first. */
const mappedForMove = (source, destination) => {
    const statuses = (Array.isArray(destination.taskStatusData) ? destination.taskStatusData : []).map(flatStatus).filter(Boolean);
    const types = (Array.isArray(destination.taskTypeCounts) ? destination.taskTypeCounts : []).filter(Boolean);
    const named = (list, name, field) => list.find((row) => String(row[field] || '').trim().toLowerCase() === String(name || '').trim().toLowerCase());
    const statusFor = (from) => named(statuses, from.name, 'name') || statuses.find((row) => row.type === from.type) || statuses.find((row) => row.type === 'default_active') || statuses[0];
    const typeFor = (from) => named(types, from.value, 'value') || named(types, from.name, 'name') || types[0];
    return {
        taskStatusData: (Array.isArray(source.taskStatusData) ? source.taskStatusData : []).map(flatStatus).filter(Boolean).map((from) => {
            const to = statusFor(from);
            return { key: from.key, name: from.name, type: from.type, convertStatus: to ? { key: to.key, name: to.name, type: to.type } : undefined };
        }),
        taskTypeCounts: (Array.isArray(source.taskTypeCounts) ? source.taskTypeCounts : []).filter(Boolean).map((from) => {
            const to = typeFor(from);
            return { key: from.key, name: from.name, value: from.value, convertType: to ? { key: to.key, value: to.value } : undefined };
        }),
    };
};

/* The move handler reads each row's status and type out of this mapping after it has taken the row off
 * its list, so a row the mapping does not cover is refused before anything is written. */
const coveredByMapping = (rows, mapping) => rows.every((row) => {
    const status = mapping.taskStatusData.find((entry) => entry.key === row.statusKey);
    const type = mapping.taskTypeCounts.find((entry) => entry.value === row.TaskType);
    return Boolean(status && status.convertStatus && type && type.convertType);
});

const sprintRef = async (companyId, sprint) => {
    const { sprintPlacementOf } = require('../Tasks/helpers/sprintPlacement');
    const { sprintArray } = (await sprintPlacementOf(companyId, sprint)).set;
    return {
        id: idOf(sprintArray.id), name: sprintArray.name,
        ...(sprintArray.folderId ? { folderId: idOf(sprintArray.folderId), folderName: sprintArray.folderName || '' } : {}),
    };
};

/* A subtask lives in its parent's list. The stored row holds the list's ids as ObjectIds (the task schema's
 * setter), and the route's preparation takes a list only as the plain ids a client sends. */
const placementUnder = (parent) => {
    const list = parent.sprintArray || {};
    const sprintId = idOf(parent.sprintId || list.id);
    const folderId = idOf(list.folderId || parent.folderObjId);
    return {
        sprintId,
        sprintArray: { id: sprintId, name: list.name || '', ...(folderId ? { folderId, folderName: list.folderName || '' } : {}) },
        ...(folderId ? { folderObjId: folderId } : {}),
    };
};

const destinationOf = async ({ companyId, actor, uid, params }) => {
    const { canReadProject } = require('../../Config/projectAccess');
    const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
    const { canSeeSprintById } = require('../Sprints/helpers/sprintVisibility');
    const projectId = idOf(params.projectId);
    const sprintId = idOf(params.sprintId);
    const sprint = OBJECT_ID.test(sprintId) && OBJECT_ID.test(projectId)
        ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.SPRINTS, data: [{ _id: oid(sprintId), deletedStatusKey: { $nin: [1] } }] }, 'findOne')
        : null;
    if (!sprint || idOf(sprint.projectId) !== projectId) throw refuse('That list was not found in that project. Check sprints.list or ask the person which list they mean.');
    if (!(await canReadProject(companyId, uid, projectId)).allowed) throw refuse('That project was not found. Ask the person which project they mean.');
    if (!isPrivileged(await getRoleType(companyId, uid)) && !(await canSeeSprintById(companyId, uid, sprintId))) throw refuse('That list was not found in that project. Check sprints.list or ask the person which list they mean.');
    // A move is held to the key in the project it leaves and in the one it enters, as the task route holds it.
    for (const where of [{ taskId: idOf(params.taskId) }, { projectId }]) {
        const may = await permissions.holderMay(companyId, actor, 'task.move', where);
        if (!may.allowed) throw refuse(may.reason);
    }
    return { project: await storedProject(companyId, projectId), sprint };
};

const setArchived = async ({ companyId, who, taskId, to }) => {
    const task = await liveTask(companyId, taskId);
    const from = Number(task.deletedStatusKey) || LIVE;
    if (to === ARCHIVED && from !== LIVE) throw refuse('This task is already archived.');
    if (to === LIVE && from === ARCHIVED_WITH_PARENT) throw refuse('This subtask was archived with its parent. Restore the parent task instead.');
    if (to === LIVE && from !== ARCHIVED) throw refuse('This task is not archived, so there is nothing to restore.');
    const project = await storedProject(companyId, task.ProjectID);
    await asRoute(companyId, who, 'updateArchiveDelete', {
        companyId, projectData: { ProjectName: project.ProjectName || '' }, sprintId: idOf(task.sprintId), task: { _id: idOf(task._id) }, deletedStatusKey: to,
    });
    return { task, from };
};

const flatStatuses = (project) => (Array.isArray(project.taskStatusData) ? project.taskStatusData : []).map(flatStatus).filter(Boolean);

/* An agent's status change writes the Done record itself: the work is its own, the close its person's, and nobody has checked it. */
const recordAgentStatus = async (companyId, task, from, patch, agent) => {
    const completionStore = require('../Tasks/helpers/completionStore');
    const { addWork } = require('../Tasks/helpers/completion');
    const outcome = await completionStore.forStatusChange(companyId, task._id, { toStatus: { statusType: patch.statusType, name: patch.status.text }, fromStatus: from, actor: agent });
    if (!outcome || outcome.error || !outcome.completion) return;
    const saved = await completionStore.save(companyId, task._id, addWork(outcome.completion, agent));
    if (saved) socketEmitter.emit('update', { type: 'update', data: saved, updatedFields: { completion: saved.completion }, module: 'task', companyId });
};

/* One status change through the task route, to any status the task's project defines. `agent` is the work entry of an agent making it for `who`. */
const setStatus = async ({ companyId, who, taskId, name, agent = null }) => {
    const task = await liveTask(companyId, taskId);
    const patch = await tools.resolveStatus(companyId, task.ProjectID, name);
    const from = { name: (task.status && task.status.text) || '', statusType: task.statusType || '' };
    if (patch.statusKey === task.statusKey) return { task, from, patch, changed: false };
    const rows = flatStatuses(await storedProject(companyId, task.ProjectID));
    const current = rows.find((row) => row.key === task.statusKey) || {};
    const next = rows.find((row) => row.key === patch.statusKey) || {};
    await asRoute(companyId, who, 'updateStatus', {
        newStatus: patch,
        prevStatus: { backColor: current.bgColor || '', color: current.textColor || '', statusName: current.name || from.name, bgColor: next.bgColor || '', textColor: next.textColor || '', updatedTaskName: patch.status.text },
        projectData: {}, task: { ...taskRef(task), statusType: task.statusType || '', status: task.status || {} }, isUpdateTask: true,
    }, agent ? { recordsCompletion: false } : {});
    if (agent) await runAs(who.mark, () => recordAgentStatus(companyId, task, from, patch, { ...agent, onBehalfOf: who.uid }));
    return { task, from, patch, changed: true };
};

const typeNamed = (project, wanted) => {
    const name = String(wanted || '').trim().toLowerCase();
    return (Array.isArray(project.taskTypeCounts) ? project.taskTypeCounts : []).filter(Boolean)
        .find((type) => String(type.value || '').toLowerCase() === name || String(type.name || '').toLowerCase() === name);
};

const linksFrom = (given, actor) => {
    const { attribution } = require('./actor');
    const by = attribution(actor);
    if (!Array.isArray(given) || given.length > LINKS_MAX) throw refuse(`Send at most ${LINKS_MAX} links.`);
    return given.map((link) => {
        const url = String((link && link.url) || '').trim();
        if (!/^https?:\/\//i.test(url) || url.length > 2000) throw refuse('Each link must be a web address starting with http:// or https://.');
        return {
            _id: String(new mongoose.Types.ObjectId()), url,
            kind: LINK_KINDS.includes(link.kind) ? link.kind : (/\/pull\/\d+|\/merge_requests\/\d+/.test(url) ? 'pr' : 'url'),
            label: String(link.label || '').slice(0, 200), addedBy: by.actorId, actorType: by.actorType, agentId: by.agentId || null, addedAt: new Date().toISOString(),
        };
    });
};

/* What a new task is created with beyond its title, each value checked the way the matching change checks it. */
const createFieldsOf = async ({ companyId, actor, who, project, fields }) => {
    const given = fields && typeof fields === 'object' ? fields : {};
    const unknown = Object.keys(given).filter((name) => !require('./registry').CREATE_FIELDS.includes(name));
    if (unknown.length) throw refuse(`${unknown.join(', ')} cannot be set when a task is created. Create the task first, then change it.`);
    const zone = await zoneOf(who.uid);
    const set = {};
    if (given.rawDescription !== undefined) {
        set.rawDescription = EDITS.rawDescription.clean(given.rawDescription);
        set.descriptionBlock = descriptionBlockFrom(set.rawDescription);
    }
    if (given.Task_Priority !== undefined) set.Task_Priority = EDITS.Task_Priority.clean(given.Task_Priority);
    if (given.DueDate !== undefined && given.DueDate !== null) {
        set.DueDate = EDITS.DueDate.clean(given.DueDate, zone);
        set.dueDateDeadLine = [{ date: set.DueDate }];
    }
    if (given.startDate !== undefined) set.startDate = EDITS.startDate.clean(given.startDate, zone);
    if (set.startDate && set.DueDate && new Date(set.startDate) > new Date(set.DueDate)) throw refuse('The start date is after the due date. Check both dates.');
    if (given.totalEstimatedTime !== undefined) set.totalEstimatedTime = EDITS.totalEstimatedTime.clean(given.totalEstimatedTime);
    if (given.AssigneeUserId !== undefined) set.AssigneeUserId = await assignable(companyId, idOf(project._id), given.AssigneeUserId);
    if (given.status !== undefined) Object.assign(set, await tools.resolveStatus(companyId, project._id, given.status));
    if (given.TaskType !== undefined) {
        const type = typeNamed(project, given.TaskType);
        if (!type) throw refuse(`The task type must be one of ${(project.taskTypeCounts || []).map((row) => row && row.name).filter(Boolean).join(', ') || 'the project\'s task types'}. Pick one and try again.`);
        set.TaskType = type.value;
        set.TaskTypeKey = type.key;
    }
    if (given.links !== undefined) set.links = linksFrom(given.links, actor);
    return set;
};

/* The list a new task lands in: the one named, or the project's oldest one the person can see. */
const listFor = async (companyId, uid, project, sprintId) => {
    const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
    const { canSeeSprint, sprintIdentities } = require('../Sprints/helpers/sprintVisibility');
    const projectId = idOf(project._id);
    const filter = sprintId
        ? { _id: OBJECT_ID.test(idOf(sprintId)) ? oid(sprintId) : null, deletedStatusKey: { $nin: [1] } }
        : { projectId: { $in: idForms(projectId) }, deletedStatusKey: { $in: [0, null] } };
    const lists = (await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.SPRINTS, data: [filter, null, { sort: { createdAt: 1 }, limit: 50 }] }, 'find')) || [];
    const seesAll = isPrivileged(await getRoleType(companyId, uid));
    const identities = seesAll ? [] : await sprintIdentities(companyId, uid);
    const list = lists.find((row) => idOf(row.projectId) === projectId && (seesAll || canSeeSprint(row, identities)));
    if (!list) throw refuse(sprintId ? 'That list was not found in that project. Check sprints.list or ask the person which list they mean.' : 'That project has no list to add a task to. Ask the person to create one first.');
    return list;
};

/* The key is assigned just after the create answers, as it is for a person, who sees it arrive a moment later. */
const keyOnceAssigned = async (companyId, taskId) => {
    for (let read = 0; read < KEY_READS; read += 1) {
        const row = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: oid(taskId) }, { TaskKey: 1 }] }, 'findOne');
        if (row && row.TaskKey && row.TaskKey !== NO_KEY) return row.TaskKey;
        await new Promise((resolve) => { setTimeout(resolve, KEY_WAIT_MS); });
    }
    return '';
};

const createThroughRoute = async ({ companyId, who, project, placement, parent, title, set }) => {
    const rows = flatStatuses(project);
    const opening = rows.find((row) => row.type === 'default_active') || rows[0];
    if (!opening) throw refuse('That project has no statuses yet. Ask the person to add one first.');
    const firstType = (Array.isArray(project.taskTypeCounts) && project.taskTypeCounts[0]) || {};
    const assignees = set.AssigneeUserId || [];
    const data = {
        TaskName: title, TaskKey: NO_KEY, AssigneeUserId: assignees, watchers: [...new Set([...assignees, who.uid])], DueDate: '', dueDateDeadLine: [],
        TaskType: parent ? (parent.TaskType || 'task') : (firstType.value || firstType.name || 'task'),
        TaskTypeKey: parent ? (parent.TaskTypeKey || 1) : firstType.key,
        ParentTaskId: parent ? idOf(parent._id) : '', isParentTask: !parent, ProjectID: idOf(project._id), CompanyId: String(companyId),
        status: { text: opening.name, key: opening.key, value: opening.value || '', type: opening.type }, statusType: opening.type, statusKey: opening.key,
        Task_Leader: who.uid, Task_Priority: 'MEDIUM', deletedStatusKey: 0,
        ...placement, ...set,
    };
    const created = await asRoute(companyId, who, 'create', {
        data, user: {},
        projectData: { _id: idOf(project._id), CompanyId: String(companyId), lastTaskId: project.lastTaskId || 0, ProjectName: project.ProjectName || '', ProjectCode: project.ProjectCode || '' },
        indexObj: { indexName: 'groupByStatusIndex', searchKey: 'statusKey', searchValue: data.statusKey },
    });
    if (!created || !created.id) throw refuse('The task could not be created. Tell the person, and try again later.');
    return { taskId: idOf(created.id), key: await keyOnceAssigned(companyId, created.id), title };
};

/* The edits a task.edit names that change something, each cleaned as it is stored. */
const editsOf = (task, params, zone) => {
    const given = params.fields && typeof params.fields === 'object' ? params.fields : {};
    const names = Object.keys(given);
    const unknown = names.filter((name) => !Object.hasOwn(EDITS, name));
    if (unknown.length) throw refuse(`${unknown.join(', ')} cannot be changed with this tool.`);
    if (!names.length) throw refuse('Name at least one detail to change.');
    const wanted = names.map((name) => ({ name, value: EDITS[name].clean(given[name], zone) }));
    const start = wanted.find((change) => change.name === 'startDate');
    const due = wanted.find((change) => change.name === 'DueDate');
    if (start && due && due.value && new Date(start.value) > new Date(due.value)) throw refuse('The start date is after the due date. Check both dates.');
    return wanted.filter(({ name, value }) => !EDITS[name].same(task, value));
};

const waitingPlan = ({ companyId, actor, uid, task, changes, zone, approved, applying }) => {
    const dated = Object.fromEntries(changes.filter(({ name }) => name === 'startDate' || name === 'DueDate').map(({ name, value }) => [name, value]));
    return Object.keys(dated).length ? require('./waitingTasks').plan({ companyId, actor, uid, task, to: dated, zone, approved, applying }) : null;
};

const moveWaiting = async (companyId, who, waiting) => {
    if (!waiting) return { shifted: [], answer: null };
    if (!waiting.rows.length) return { shifted: [], answer: waiting.answer };
    try {
        await asRoute(companyId, who, 'bulkUpdateDates', { companyId: String(companyId), dates: waiting.rows, userData: {} });
        return { shifted: waiting.before, answer: waiting.answer };
    } catch (error) {
        const { answer } = waiting;
        return { shifted: [], answer: { ...answer, moved: [], notMoved: answer.moved.map((entry) => ({ taskId: entry.taskId, title: entry.title })), error: `The waiting tasks were not moved: ${error.message}` } };
    }
};

/* The waiting tasks a task.edit waiting for approval would move once approved, for its card; nothing is counted or written. */
const plannedMoves = async ({ companyId, actor, params }) => {
    const uid = personOf(actor);
    const task = await liveTask(companyId, params.taskId);
    const zone = await zoneOf(uid);
    const waiting = await waitingPlan({ companyId, actor, uid, task, changes: editsOf(task, params, zone), zone, approved: true, applying: false });
    return waiting ? waiting.answer.moved : [];
};

const executors = {
    async 'task.status.change'({ companyId, actor, params, depth }) {
        const who = whoOf(actor, depth);
        const { workEntry } = require('./actions');
        const name = params.status && (params.status.name || params.status.text);
        const { task, from, patch, changed } = await setStatus({ companyId, who, taskId: params.taskId, name, agent: who.via ? workEntry(actor) : null });
        return {
            result: { status: patch.status.text, statusType: patch.statusType, changed },
            undo: changed ? { kind: 'statusChange', taskId: idOf(task._id), previous: from.name } : null, entityId: task._id, entityName: task.TaskName,
        };
    },

    async 'task.add'({ companyId, actor, params, depth }) {
        const who = whoOf(actor, depth);
        const title = EDITS.TaskName.clean(params.title);
        const project = await storedProject(companyId, params.projectId);
        const list = await sprintRef(companyId, await listFor(companyId, who.uid, project, params.sprintId));
        const set = await createFieldsOf({ companyId, actor, who, project, fields: params.fields });
        const placement = { sprintId: list.id, sprintArray: list, ...(list.folderId ? { folderObjId: list.folderId } : {}) };
        const made = await createThroughRoute({ companyId, who, project, placement, parent: null, title, set });
        return { result: made, undo: { kind: 'task', taskId: made.taskId, projectId: idOf(project._id) }, entityId: made.taskId, entityName: title };
    },

    async 'subtask.add'({ companyId, actor, params, depth }) {
        const who = whoOf(actor, depth);
        const parent = await liveTask(companyId, params.taskId);
        const title = EDITS.TaskName.clean(params.title);
        const project = await storedProject(companyId, parent.ProjectID);
        const set = await createFieldsOf({ companyId, actor, who, project, fields: params.fields });
        const made = await createThroughRoute({ companyId, who, project, placement: placementUnder(parent), parent, title, set });
        return { result: { subtaskId: made.taskId, key: made.key, title }, undo: { kind: 'subtask', subtaskId: made.taskId, parentTaskId: idOf(parent._id) }, entityId: params.taskId };
    },

    async 'task.edit'({ companyId, actor, params, depth, approvedBy }) {
        const who = whoOf(actor, depth);
        const { uid } = who;
        const task = await liveTask(companyId, params.taskId);
        const zone = await zoneOf(uid);
        const changes = editsOf(task, params, zone);
        const waiting = await waitingPlan({ companyId, actor, uid, task, changes, zone, approved: Boolean(approvedBy), applying: true });
        const previous = {};
        try {
            for (const { name, value } of changes) {
                await EDITS[name].write({ companyId, who, task, value, zone, note: String(params.note || '').slice(0, 500) });
                Object.assign(previous, EDITS[name].previous(task));
            }
        } catch (error) {
            if (Object.keys(previous).length) await require('./undo').inverses.update(companyId, { taskId: idOf(task._id), previous }, actor).catch(() => null);
            throw error;
        }
        const { shifted, answer } = await moveWaiting(companyId, who, waiting);
        const changed = changes.map((change) => change.name);
        return {
            result: { changed, ...(answer ? { waitingTasks: answer } : {}) },
            undo: changed.length ? { kind: 'update', taskId: idOf(task._id), previous, ...(shifted.length ? { shifted } : {}) } : null,
            entityId: task._id, entityName: task.TaskName,
        };
    },

    async 'task.assignees.set'({ companyId, actor, params, depth }) {
        const who = whoOf(actor, depth);
        const task = await liveTask(companyId, params.taskId);
        const mode = String(params.mode || '');
        if (!ASSIGN_MODES.includes(mode)) throw refuse(`The mode must be one of ${ASSIGN_MODES.join(', ')}.`);
        const held = (Array.isArray(task.AssigneeUserId) ? task.AssigneeUserId : []).map(String);
        const named = await assignable(companyId, idOf(task.ProjectID), params.userIds, mode === 'remove' && Array.isArray(params.userIds) ? params.userIds.map(idOf) : held);
        if (!named.length && mode !== 'set') throw refuse('Name at least one person by member id.');
        const added = mode === 'remove' ? [] : named.filter((id) => !held.includes(id));
        const removed = mode === 'add' ? [] : held.filter((id) => (mode === 'set' ? !named.includes(id) : named.includes(id)));

        const { employeeNameOf } = require('../Tasks/helpers/taskWriteFields');
        const change = async (id, type) => asRoute(companyId, who, 'updateAssignee', {
            firebaseObj: { AssigneeUserId: id }, projectData: {}, taskData: taskRef(task), employeeName: await employeeNameOf(id), type, isUpdateTask: true,
        });
        for (const id of removed) await change(id, 'assigneRemove');
        for (const id of added) await change(id, 'assigneeAdd');
        const assignees = [...held.filter((id) => !removed.includes(id)), ...added];
        const touched = added.length + removed.length > 0;
        return { result: { assignees, added, removed }, undo: touched ? { kind: 'assign', taskId: idOf(task._id), previous: held } : null, entityId: task._id, entityName: task.TaskName };
    },

    async 'task.field.set'({ companyId, actor, params, depth }) {
        const who = whoOf(actor, depth);
        const { uid } = who;
        const task = await liveTask(companyId, params.taskId);
        const fieldId = idOf(params.fieldId);
        const { fieldAppliesToTask } = require('../CustomField/helpers/fieldTaskTypes');
        const { storedValueOf, isTaskFieldOf } = require('../CustomField/helpers/fieldValueInput');
        const definition = OBJECT_ID.test(fieldId)
            ? await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.CUSTOM_FIELDS, data: [{ _id: oid(fieldId) }] }, 'findOne')
            : null;
        if (!isTaskFieldOf(definition, task.ProjectID)) throw refuse('That custom field does not belong to this task\'s project. Check fields.list.');
        const title = definition.fieldTitle || 'The field';
        if (!fieldAppliesToTask(definition, task)) throw refuse(`${title} does not apply to this type of task.`);
        const read = storedValueOf(definition, params.value, { zone: await zoneOf(uid) });
        if (read.error) throw refuse(`${title} ${read.error}`);

        const held = task.customField && task.customField[fieldId] !== undefined ? task.customField[fieldId] : null;
        await asRoute(companyId, who, 'updateTaskCustomField', { companyId, taskId: idOf(task._id), customFieldId: fieldId, updateDetail: { fieldValue: read.value, _id: fieldId } });
        await require('./computedFields').recompute({ companyId, who, taskIds: [idOf(task._id)] });
        return { result: { fieldId, title: definition.fieldTitle || '' }, undo: { kind: 'update', taskId: idOf(task._id), previous: { [`customField.${fieldId}`]: held } }, entityId: task._id, entityName: task.TaskName };
    },

    async 'task.move'({ companyId, actor, params, depth }) {
        const who = whoOf(actor, depth);
        const { uid } = who;
        const task = await liveTask(companyId, params.taskId);
        if (task.ParentTaskId) throw refuse(SUBTASK_MOVES_WITH_PARENT);
        if ((Number(task.deletedStatusKey) || LIVE) !== LIVE) throw refuse('This task is archived. Restore it first, then move it.');
        const destination = await destinationOf({ companyId, actor, uid, params });
        const destinationId = idOf(destination.project._id);
        if (idOf(task.sprintId) === idOf(destination.sprint._id)) throw refuse('The task is already in that list.');

        const { loadSubtree } = require('../Tasks/helpers/taskTree');
        const subtree = await loadSubtree(companyId, task._id, { filter: { deletedStatusKey: { $nin: [TRASHED] } } });
        const source = await storedProject(companyId, task.ProjectID);
        const sameProject = idOf(source._id) === destinationId;
        const mapping = sameProject ? { taskStatusData: source.taskStatusData || [], taskTypeCounts: source.taskTypeCounts || [] } : mappedForMove(source, destination.project);
        if (!sameProject && !coveredByMapping([task, ...subtree], mapping)) throw refuse('A status or task type on this task does not exist in the other project, so it cannot be moved there. Ask the person to add it there first.');

        const carried = (ids) => (sameProject ? (ids || []).map(String) : peopleWhoOpen(companyId, destinationId, (ids || []).map(String).filter((id) => OBJECT_ID.test(id))));
        const body = {
            companyId,
            projectData: { id: destinationId, ProjectCode: destination.project.ProjectCode || '', ProjectName: destination.project.ProjectName || '' },
            sprintObj: await sprintRef(companyId, destination.sprint),
            oldSprintObj: { id: idOf(task.sprintId), folderId: idOf(task.folderObjId) || null, name: (task.sprintArray && task.sprintArray.name) || '', folderName: (task.sprintArray && task.sprintArray.folderName) || '' },
            oldProject: { id: idOf(source._id), ProjectName: source.ProjectName || '', ...mapping },
            assignee: await carried(task.AssigneeUserId),
            watcher: await carried(task.watchers),
        };
        await asRoute(companyId, who, 'moveTask', { ...body, moveTaskId: idOf(task._id), isSubTask: subtree.length > 0 });

        return { result: { projectId: destinationId, sprintId: idOf(destination.sprint._id), moved: 1 + subtree.length }, undo: null, entityId: task._id, entityName: task.TaskName };
    },

    async 'task.archive'({ companyId, actor, params, depth }) {
        const { task, from } = await setArchived({ companyId, who: whoOf(actor, depth), taskId: params.taskId, to: ARCHIVED });
        return { result: { archived: true }, undo: { kind: 'archive', taskId: idOf(task._id), previous: from }, entityId: task._id, entityName: task.TaskName };
    },

    async 'task.restore'({ companyId, actor, params, depth }) {
        const { task, from } = await setArchived({ companyId, who: whoOf(actor, depth), taskId: params.taskId, to: LIVE });
        return { result: { archived: false }, undo: { kind: 'archive', taskId: idOf(task._id), previous: from }, entityId: task._id, entityName: task.TaskName };
    },
};

module.exports = { executors, plannedMoves, moveWaiting, personOf, setArchived, setStatus, whoOf, zoneOf, asRoute, liveTask, storedProject, assignable, LINK_KINDS, LINKS_MAX, PRIORITIES, ASSIGN_MODES, TITLE_MAX, DESCRIPTION_MAX, ESTIMATE_MAX_MINUTES, ASSIGNEES_MAX, SUBTASK_MOVES_WITH_PARENT, CANNOT_OPEN_PROJECT };
