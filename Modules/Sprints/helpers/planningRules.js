const { deriveState, DONE_STATUS_TYPE, STATE_ACTIVE, STATE_OVERDUE, STATE_CLOSED } = require('../scrumRules');
const { escapeRegex } = require('../../../utils/escapeRegex');

const PAGE_SIZE = 50;
const NONE = 'none';
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const MAX_SEARCH = 200;
const ARCHIVED = 2;
const CLOSED_SPRINT = 'That sprint is already completed. Pick one that is still open.';

const isSprint = (list) => list.isScrum === true;
const isRunning = (state) => state === STATE_ACTIVE || state === STATE_OVERDUE;
const byId = (a, b) => String(a._id).localeCompare(String(b._id));
const timeOf = (value) => {
    const at = value ? new Date(value).getTime() : NaN;
    return Number.isNaN(at) ? null : at;
};

const byPlan = (a, b) => {
    const running = Number(isRunning(b.state)) - Number(isRunning(a.state));
    if (running) return running;
    const at = timeOf(a.startDate) ?? Infinity;
    const bt = timeOf(b.startDate) ?? Infinity;
    return at === bt ? byId(a, b) : at - bt;
};

/* What a section counts. A sprint counts what its commitment counts, finished and archived tasks included; the
 * backlog, or a plain list standing in for it, counts only the work still to be planned. */
const isPlanned = (list, { statusType, deletedStatusKey }) => isSprint(list) || (statusType !== DONE_STATUS_TYPE && deletedStatusKey !== ARCHIVED);

const totalsFor = (list, groups) => {
    const totals = { tasks: 0, points: 0, minutes: 0, done: 0, donePoints: 0, withoutPoints: 0 };
    groups.forEach((group) => {
        const finished = group._id.statusType === DONE_STATUS_TYPE;
        if (finished && (isSprint(list) || group._id.deletedStatusKey !== ARCHIVED)) {
            totals.done += group.tasks;
            totals.donePoints += group.points;
        }
        if (!isPlanned(list, group._id)) return;
        totals.tasks += group.tasks;
        totals.points += group.points;
        totals.minutes += group.minutes;
        totals.withoutPoints += group.withoutPoints;
    });
    return totals;
};

const sectionOf = (list, totals) => ({
    _id: String(list._id),
    name: list.name || '',
    goal: list.goal || '',
    state: deriveState(list),
    startDate: list.startDate || null,
    endDate: list.endDate || null,
    isBacklog: list.isBacklog === true,
    private: list.private === true,
    folderId: list.folderId ? String(list.folderId) : '',
    totals,
});

/* The project's lists as the planning screen shows them. `groups` is null for someone who may not list its tasks. */
const planOf = (lists, groups) => {
    const byList = new Map();
    (groups || []).forEach((group) => {
        const id = String(group._id.sprintId);
        byList.set(id, [...(byList.get(id) || []), group]);
    });
    const section = (list) => sectionOf(list, groups ? totalsFor(list, byList.get(String(list._id)) || []) : null);
    const backlog = lists.filter((list) => list.isBacklog === true && !isSprint(list)).sort(byId)[0];
    return {
        backlog: backlog ? section(backlog) : null,
        sources: lists.filter((list) => !isSprint(list) && list !== backlog).sort(byId).map(section),
        sprints: lists.filter((list) => isSprint(list) && deriveState(list) !== STATE_CLOSED).map(section).sort(byPlan),
    };
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/* The clauses a page of tasks adds to its list's own match, or { reason } for a value that cannot be one. */
const taskFilterFrom = (query = {}, toObjectId = (id) => id) => {
    const clauses = [];
    const search = text(query.search);
    if (search.length > MAX_SEARCH) return { reason: `search must be at most ${MAX_SEARCH} characters.` };
    if (search) {
        const pattern = { $regex: escapeRegex(search), $options: 'i' };
        clauses.push({ $or: [{ TaskName: pattern }, { TaskKey: pattern }] });
    }
    const assignee = text(query.assignee);
    if (assignee === NONE) clauses.push({ $or: [{ AssigneeUserId: null }, { AssigneeUserId: { $size: 0 } }] });
    else if (assignee) clauses.push({ AssigneeUserId: assignee });
    const epic = text(query.epic);
    if (epic === NONE) clauses.push({ epicId: null });
    else if (epic) {
        if (!OBJECT_ID.test(epic)) return { reason: 'epic is not valid.' };
        clauses.push({ epicId: toObjectId(epic) });
    }
    const priority = text(query.priority);
    if (priority) clauses.push({ Task_Priority: priority });
    const type = text(query.type);
    if (type) {
        if (!Number.isFinite(Number(type))) return { reason: 'type must be a number.' };
        clauses.push({ TaskTypeKey: Number(type) });
    }
    const skip = text(query.skip) === '' ? 0 : Number(query.skip);
    if (!Number.isInteger(skip) || skip < 0) return { reason: 'skip must be a whole number.' };
    return { clauses, skip };
};

const TASK_FIELDS = Object.freeze({
    TaskKey: 1, TaskName: 1, TaskType: 1, TaskTypeKey: 1, Task_Priority: 1, epicId: 1, AssigneeUserId: 1, points: 1, totalEstimatedTime: 1,
    status: 1, statusKey: 1, statusType: 1, ProjectID: 1, sprintId: 1, folderObjId: 1, planIndex: 1, deletedStatusKey: 1, relations: 1,
});

const taskLite = (task) => ({
    _id: String(task._id),
    TaskKey: task.TaskKey || '',
    TaskName: task.TaskName || '',
    TaskType: task.TaskType || '',
    TaskTypeKey: task.TaskTypeKey ?? null,
    Task_Priority: task.Task_Priority || '',
    epicId: task.epicId ? String(task.epicId) : '',
    AssigneeUserId: Array.isArray(task.AssigneeUserId) ? task.AssigneeUserId.map(String) : [],
    points: task.points ?? null,
    totalEstimatedTime: Number(task.totalEstimatedTime) || 0,
    statusKey: task.statusKey ?? null,
    statusType: task.statusType || '',
    statusText: String((task.status && (task.status.text || task.status.value)) || ''),
    ProjectID: String(task.ProjectID || ''),
    sprintId: String(task.sprintId || ''),
    folderId: task.folderObjId ? String(task.folderObjId) : '',
    planIndex: task.planIndex ?? null,
    archived: task.deletedStatusKey === ARCHIVED,
    relations: (task.relations || []).filter(({ type }) => type === 'blocked_by').map(({ type }) => ({ type })),
});

module.exports = { PAGE_SIZE, NONE, ARCHIVED, CLOSED_SPRINT, isSprint, timeOf, planOf, taskFilterFrom, TASK_FIELDS, taskLite };
