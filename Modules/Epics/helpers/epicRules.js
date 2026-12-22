const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 10000;
const EPIC_STATUSES = Object.freeze(['open', 'in_progress', 'done', 'cancelled']);
// The permission catalogue has no epic key until task 031, so an epic write needs what creating a
// task needs: a role left read-only in the project (a guest, by default) does not change its epics.
const EPIC_WRITE_PERMISSION = 'task.task_create';
const ARCHIVABLE_STATUSES = Object.freeze(['done', 'cancelled']);
const EPIC_PRIORITIES = Object.freeze(['low', 'medium', 'high']);
const EPIC_STATE = Object.freeze({ LIVE: 0, DELETED: 1, ARCHIVED: 2 });
const SORT_STEP = 1000;
const MAX_ASSIGN_MANY = 200;

const isArchivable = (epic) => Boolean(epic) && ARCHIVABLE_STATUSES.includes(epic.status);
const isSortIndex = (value) => typeof value === 'number' && Number.isFinite(value);

/* A new epic goes on top of the manual order. */
const sortIndexOnTop = (lowest) => (isSortIndex(lowest) ? lowest : 0) - SORT_STEP;

/* Manual order first; an epic stored before the order existed has no sortIndex and follows, oldest first. */
const byManualOrder = (a, b) => {
    const x = isSortIndex(a.sortIndex) ? a.sortIndex : Infinity;
    const y = isSortIndex(b.sortIndex) ? b.sortIndex : Infinity;
    if (x !== y) return x < y ? -1 : 1;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
};

const isObjectIdString = (id) => OBJECT_ID_PATTERN.test(String(id || ''));
const isHexColor = (color) => HEX_COLOR_PATTERN.test(String(color || ''));

const asText = (value) => (['string', 'number'].includes(typeof value) ? String(value) : null);

/* The name and the description as every epic write stores them, or { reason } for a value that cannot be one. */
const nameFrom = (value) => {
    const name = (asText(value) || '').trim();
    return name && name.length <= MAX_NAME_LENGTH ? { name } : { reason: `A name up to ${MAX_NAME_LENGTH} characters is required.` };
};
const descriptionFrom = (value) => {
    const description = value === undefined || value === null ? '' : asText(value);
    return description !== null && description.length <= MAX_DESCRIPTION_LENGTH ? { description } : { reason: `A description up to ${MAX_DESCRIPTION_LENGTH} characters is allowed.` };
};

/* Validate epic creation input. Returns { valid, reason }. */
const validateEpicInput = ({ companyId, name, projectId, color, priority, description }) => {
    if (!companyId) {
        return { valid: false, reason: 'companyId is required.' };
    }
    const reason = nameFrom(name).reason || descriptionFrom(description).reason;
    if (reason) return { valid: false, reason };
    if (!isObjectIdString(projectId)) {
        return { valid: false, reason: 'A valid projectId is required.' };
    }
    if (color !== undefined && color !== '' && !HEX_COLOR_PATTERN.test(String(color))) {
        return { valid: false, reason: 'color must be a #rrggbb hex value.' };
    }
    if (priority !== undefined && priority !== '' && priority !== null && !EPIC_PRIORITIES.includes(String(priority))) {
        return { valid: false, reason: `priority must be one of: ${EPIC_PRIORITIES.join(', ')}.` };
    }
    return { valid: true, reason: '' };
};

/* Validate a task assignment. epicId null/'' means "remove from epic". */
const validateAssignInput = ({ companyId, taskId, epicId }) => {
    if (!companyId) {
        return { valid: false, reason: 'companyId is required.' };
    }
    if (!isObjectIdString(taskId)) {
        return { valid: false, reason: 'A valid taskId is required.' };
    }
    if (epicId !== null && epicId !== '' && epicId !== undefined && !isObjectIdString(epicId)) {
        return { valid: false, reason: 'epicId must be a valid id, or empty to remove.' };
    }
    return { valid: true, reason: '' };
};

const validateAssignManyInput = ({ companyId, taskIds, epicId }) => {
    if (!companyId) return { valid: false, reason: 'companyId is required.' };
    if (!Array.isArray(taskIds) || !taskIds.length) return { valid: false, reason: 'taskIds must list at least one task.' };
    if (taskIds.length > MAX_ASSIGN_MANY) return { valid: false, reason: `At most ${MAX_ASSIGN_MANY} tasks at once.` };
    if (!taskIds.every(isObjectIdString)) return { valid: false, reason: 'Every taskId must be a valid id.' };
    // A missing epicId is a mistake here, not a removal: it would take up to 200 tasks out of their epics.
    if (epicId !== null && epicId !== '' && (typeof epicId !== 'string' || !isObjectIdString(epicId))) {
        return { valid: false, reason: 'epicId must be a valid id, or null to remove.' };
    }
    return { valid: true, reason: '' };
};

/* Counter deltas when a task moves between epics.
 * Returns [{ epicId, inc: { taskCount, completedCount } }] — one entry per
 * affected epic, ready for $inc. */
const countDeltas = ({ oldEpicId, newEpicId, isCompleted }) => {
    const oldId = oldEpicId ? String(oldEpicId) : null;
    const newId = newEpicId ? String(newEpicId) : null;
    if (oldId === newId) return [];
    const completedDelta = isCompleted ? 1 : 0;
    const deltas = [];
    if (oldId) {
        deltas.push({ epicId: oldId, inc: { taskCount: -1, completedCount: -completedDelta } });
    }
    if (newId) {
        deltas.push({ epicId: newId, inc: { taskCount: 1, completedCount: completedDelta } });
    }
    return deltas;
};

/* Parse + validate optional epic dates. Returns { valid, reason, startDate,
 * dueDate } with Date objects (or null). Rejects unparseable dates, and a
 * startDate later than dueDate when both are supplied in the same call. */
const parseEpicDates = ({ startDate, dueDate }) => {
    const toDate = (v) => {
        if (v === null || v === '') return null;
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? false : d;
    };
    const out = { valid: true, reason: '', startDate: undefined, dueDate: undefined };
    if (startDate !== undefined) {
        const d = toDate(startDate);
        if (d === false) return { valid: false, reason: 'startDate is not a valid date.' };
        out.startDate = d;
    }
    if (dueDate !== undefined) {
        const d = toDate(dueDate);
        if (d === false) return { valid: false, reason: 'dueDate is not a valid date.' };
        out.dueDate = d;
    }
    if (out.startDate && out.dueDate && out.startDate.getTime() > out.dueDate.getTime()) {
        return { valid: false, reason: 'startDate must be on or before dueDate.' };
    }
    return out;
};

module.exports = {
    SORT_STEP,
    EPIC_STATUSES,
    EPIC_WRITE_PERMISSION,
    ARCHIVABLE_STATUSES,
    EPIC_STATE,
    isArchivable,
    isSortIndex,
    sortIndexOnTop,
    byManualOrder,
    EPIC_PRIORITIES,
    MAX_NAME_LENGTH,
    MAX_DESCRIPTION_LENGTH,
    isObjectIdString,
    isHexColor,
    nameFrom,
    descriptionFrom,
    validateEpicInput,
    validateAssignInput,
    validateAssignManyInput,
    MAX_ASSIGN_MANY,
    parseEpicDates,
    countDeltas,
};
