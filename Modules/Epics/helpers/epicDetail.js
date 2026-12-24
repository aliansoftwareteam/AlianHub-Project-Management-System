const { safeHref } = require('../../CustomField/fieldTypes/url');
const { CLOSED_STATUS_TYPES, isClosedTask } = require('../../Tasks/helpers/taskSignals');

const MAX_LINKS = 50;
const MAX_MEMBERS = 50;
const MAX_LINK_TITLE = 120;
const MAX_URL_LENGTH = 2000;
const PAGE_SIZE = 50;
const NONE = 'none';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const NOT_A_LINK = 'A link must start with http:// or https://.';

/* { link: { title, url } } or { reason }. The stored url is the parsed href, so what is kept is what a browser would open. */
const linkFrom = ({ title, url } = {}) => {
    if (typeof url !== 'string' || !url.trim()) return { reason: 'url is required.' };
    if (url.trim().length > MAX_URL_LENGTH) return { reason: `url must be at most ${MAX_URL_LENGTH} characters.` };
    const href = safeHref(url);
    if (!href) return { reason: NOT_A_LINK };
    if (title !== undefined && title !== null && typeof title !== 'string') return { reason: 'title must be text.' };
    const label = String(title || '').trim();
    if (label.length > MAX_LINK_TITLE) return { reason: `title must be at most ${MAX_LINK_TITLE} characters.` };
    return { link: { title: label, url: href } };
};

const membersFrom = (value) => {
    if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !id.trim())) return { reason: 'memberIds must be a list of member ids.' };
    const memberIds = [...new Set(value.map((id) => id.trim()))];
    if (memberIds.length > MAX_MEMBERS) return { reason: `At most ${MAX_MEMBERS} members.` };
    return { memberIds };
};

const open = { statusType: { $nin: CLOSED_STATUS_TYPES } };
const emptyList = (field) => ({ $or: [{ [field]: null }, { [field]: { $size: 0 } }] });
const overdueMatch = (todayStart) => ({ DueDate: { $lt: todayStart }, ...open });
const blockedMatch = () => ({ relations: { $elemMatch: { type: 'blocked_by' } }, ...open });

/* The clauses a task page adds to the epic's own match, or { reason } for a value that cannot be one. */
const taskFilterFrom = (query = {}, todayStart) => {
    const clauses = [];
    const asked = (key) => query[key] !== undefined && query[key] !== '';
    if (asked('statusKey')) {
        const statusKey = Number(query.statusKey);
        if (!Number.isFinite(statusKey)) return { reason: 'statusKey must be a number.' };
        clauses.push({ statusKey });
    }
    if (asked('assignee')) clauses.push(query.assignee === NONE ? emptyList('AssigneeUserId') : { AssigneeUserId: String(query.assignee) });
    if (asked('tag')) clauses.push(query.tag === NONE ? emptyList('tagsArray') : { tagsArray: String(query.tag) });
    if (String(query.overdue || '') === '1') clauses.push(overdueMatch(todayStart));
    if (String(query.blocked || '') === '1') clauses.push(blockedMatch());
    if (asked('cursor') && !OBJECT_ID.test(String(query.cursor))) return { reason: 'cursor is not valid.' };
    return { clauses, cursor: asked('cursor') ? String(query.cursor) : '' };
};

const counted = (groups) => {
    const byKey = new Map();
    (groups || []).forEach((group) => {
        const key = group._id === null || group._id === undefined ? '' : String(group._id);
        byKey.set(key, (byKey.get(key) || 0) + (Number(group.n) || 0));
    });
    return [...byKey].map(([key, count]) => ({ key, count }));
};
const mostFirst = (a, b) => b.count - a.count || String(a.key ?? '').localeCompare(String(b.key ?? ''), 'en', { numeric: true });
const openCount = (groups) => (groups || []).reduce((sum, group) => (isClosedTask({ statusType: group._id }) ? sum : sum + (Number(group.n) || 0)), 0);

/* A task is counted once under each value of its list, and under null when the list is missing or empty, which is what the task page's filters match. */
const perValue = (field) => [
    { $unwind: { path: `$${field}`, preserveNullAndEmptyArrays: true } },
    { $group: { _id: { task: '$_id', value: `$${field}` } } },
    { $group: { _id: '$_id.value', n: { $sum: 1 } } },
];

const summaryFacets = (todayStart) => ({
    byStatus: [{ $group: { _id: { statusKey: '$statusKey', statusType: '$statusType' }, n: { $sum: 1 } } }],
    byAssignee: perValue('AssigneeUserId'),
    byTag: perValue('tagsArray'),
    overdue: [{ $match: { DueDate: { $lt: todayStart } } }, { $group: { _id: '$statusType', n: { $sum: 1 } } }],
    blocked: [{ $match: { relations: { $elemMatch: { type: 'blocked_by' } } } }, { $group: { _id: '$statusType', n: { $sum: 1 } } }],
});

const summaryFrom = (facets = {}) => {
    const statuses = new Map();
    let total = 0;
    let done = 0;
    (facets.byStatus || []).forEach((group) => {
        const n = Number(group.n) || 0;
        const { statusKey, statusType } = group._id || {};
        total += n;
        if (isClosedTask({ statusType })) done += n;
        statuses.set(statusKey, (statuses.get(statusKey) || 0) + n);
    });
    return {
        total,
        done,
        byStatus: [...statuses].map(([key, count]) => ({ key, count })).sort(mostFirst).map(({ key, count }) => ({ statusKey: key ?? null, count })),
        byAssignee: counted(facets.byAssignee).sort(mostFirst).map(({ key, count }) => ({ userId: key, count })),
        byTag: counted(facets.byTag).sort(mostFirst).map(({ key, count }) => ({ tagId: key, count })),
        overdue: openCount(facets.overdue),
        blocked: openCount(facets.blocked),
    };
};

const TASK_LITE_FIELDS = Object.freeze({
    TaskKey: 1, TaskName: 1, status: 1, statusKey: 1, statusType: 1, AssigneeUserId: 1, DueDate: 1, sprintId: 1, sprintArray: 1, folderObjId: 1, ProjectID: 1, tagsArray: 1,
});

/* The same rule as overdueMatch, so a row is marked late exactly when the Overdue count includes it. */
const isOverdue = (task, todayStart) => task.DueDate instanceof Date && task.DueDate < todayStart && !CLOSED_STATUS_TYPES.includes(task.statusType);

/* What someone who may not list the project's tasks is told: the progress the epic's row already shows, and no breakdown. */
const totalsOnly = ({ total, done }) => ({ total, done, byStatus: [], byAssignee: [], byTag: [], overdue: 0, blocked: 0 });

const taskLite = (task, todayStart) => {
    const list = task.sprintArray || {};
    return {
        _id: String(task._id),
        TaskKey: task.TaskKey || '',
        TaskName: task.TaskName || '',
        statusKey: task.statusKey ?? null,
        statusType: task.statusType || '',
        statusText: String((task.status && (task.status.text || task.status.value)) || ''),
        AssigneeUserId: Array.isArray(task.AssigneeUserId) ? task.AssigneeUserId.map(String) : [],
        DueDate: task.DueDate || null,
        overdue: isOverdue(task, todayStart),
        ProjectID: String(task.ProjectID || ''),
        sprintId: String(task.sprintId || list.id || ''),
        folderId: String(list.folderId || task.folderObjId || ''),
        listName: String(list.name || ''),
        tagsArray: Array.isArray(task.tagsArray) ? task.tagsArray.map(String) : [],
    };
};

module.exports = {
    MAX_LINKS,
    MAX_MEMBERS,
    MAX_LINK_TITLE,
    MAX_URL_LENGTH,
    PAGE_SIZE,
    NONE,
    NOT_A_LINK,
    linkFrom,
    membersFrom,
    taskFilterFrom,
    summaryFacets,
    summaryFrom,
    TASK_LITE_FIELDS,
    taskLite,
    totalsOnly,
};
