/* CommonJS so tests/epic-list-order.test.js can require it directly. */
const EPIC_STATUSES = Object.freeze(['open', 'in_progress', 'done', 'cancelled']);
const ARCHIVABLE_STATUSES = Object.freeze(['done', 'cancelled']);
const EPIC_SORTS = Object.freeze(['manual', 'name', 'progress', 'due', 'created']);
const NO_OWNER = 'none';

const SORT_STEP = 1000;
const DEFAULT_PREFS = Object.freeze({ sort: 'manual', status: '', owner: '' });

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const time = (value) => {
    const at = value ? new Date(value).getTime() : NaN;
    return Number.isNaN(at) ? null : at;
};

const progressOf = (epic) => {
    const total = Number(epic?.taskCount) || 0;
    if (!total) return 0;
    return Math.min(100, Math.round(((Number(epic.completedCount) || 0) / total) * 100));
};

const isArchivable = (epic) => ARCHIVABLE_STATUSES.includes(epic?.status);

const byManual = (a, b) => {
    const x = isNumber(a.sortIndex) ? a.sortIndex : Infinity;
    const y = isNumber(b.sortIndex) ? b.sortIndex : Infinity;
    if (x !== y) return x < y ? -1 : 1;
    return (time(a.createdAt) || 0) - (time(b.createdAt) || 0);
};

const COMPARE = {
    manual: byManual,
    name: (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }),
    progress: (a, b) => progressOf(b) - progressOf(a),
    due: (a, b) => {
        const x = time(a.dueDate);
        const y = time(b.dueDate);
        if (x === y) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return x - y;
    },
    created: (a, b) => (time(b.createdAt) || 0) - (time(a.createdAt) || 0),
};

/* Ties keep the manual order, so two epics with one due date do not swap places on every reload. */
const sortEpics = (epics, sort) => {
    const compare = COMPARE[sort] || byManual;
    return [...(epics || [])].sort((a, b) => compare(a, b) || byManual(a, b));
};

const filterEpics = (epics, { search = '', status = '', owner = '' } = {}) => {
    const term = String(search).trim().toLowerCase();
    return (epics || []).filter((epic) => {
        if (term && !String(epic.name || '').toLowerCase().includes(term)) return false;
        if (status && (epic.status || 'open') !== status) return false;
        if (owner === NO_OWNER) return !epic.ownerUserId;
        return !owner || String(epic.ownerUserId || '') === owner;
    });
};

/* The sortIndex changes that put `movedId` at `toIndex` of `ordered` (the manual order). One write when the
 * neighbours leave room; otherwise the whole list is numbered again, which also orders epics stored before the
 * manual order existed. */
const placeAt = (ordered, movedId, toIndex) => {
    const list = [...(ordered || [])];
    const from = list.findIndex((epic) => String(epic._id) === String(movedId));
    if (from === -1) return [];
    const [moved] = list.splice(from, 1);
    const at = Math.max(0, Math.min(toIndex, list.length));
    list.splice(at, 0, moved);
    if (at === from) return [];
    const prev = list[at - 1];
    const next = list[at + 1];
    const prevAt = prev ? prev.sortIndex : undefined;
    const nextAt = next ? next.sortIndex : undefined;
    let place = null;
    if (prev && next && isNumber(prevAt) && isNumber(nextAt) && nextAt - prevAt > 1e-6) place = (prevAt + nextAt) / 2;
    else if (!prev && next && isNumber(nextAt)) place = nextAt - SORT_STEP;
    else if (prev && isNumber(prevAt) && (!next || !isNumber(nextAt))) place = prevAt + SORT_STEP;
    if (place !== null) return [{ _id: String(moved._id), sortIndex: place }];
    return list
        .map((epic, index) => ({ _id: String(epic._id), sortIndex: (index + 1) * SORT_STEP, was: epic.sortIndex }))
        .filter((row) => row.was !== row.sortIndex)
        .map(({ _id, sortIndex }) => ({ _id, sortIndex }));
};

const prefsKey = (userId, projectId) => `epics.view.${userId || ''}.${projectId || ''}`;

const readPrefs = (storage, key) => {
    try {
        const saved = JSON.parse(storage.getItem(key) || '{}') || {};
        return {
            sort: EPIC_SORTS.includes(saved.sort) ? saved.sort : DEFAULT_PREFS.sort,
            status: EPIC_STATUSES.includes(saved.status) ? saved.status : DEFAULT_PREFS.status,
            owner: typeof saved.owner === 'string' ? saved.owner : DEFAULT_PREFS.owner,
        };
    } catch (error) {
        return { ...DEFAULT_PREFS };
    }
};

const writePrefs = (storage, key, prefs) => {
    try {
        storage.setItem(key, JSON.stringify({ sort: prefs.sort, status: prefs.status, owner: prefs.owner }));
    } catch (error) {
        // A full or blocked storage only loses the remembered choice.
    }
};

module.exports = {
    EPIC_STATUSES,
    ARCHIVABLE_STATUSES,
    EPIC_SORTS,
    NO_OWNER,
    progressOf,
    isArchivable,
    sortEpics,
    filterEpics,
    placeAt,
    prefsKey,
    readPrefs,
    writePrefs,
};
