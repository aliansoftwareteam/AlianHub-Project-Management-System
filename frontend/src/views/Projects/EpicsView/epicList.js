/* CommonJS so tests/epic-list-order.test.js can require it directly. */
const EPIC_STATUSES = Object.freeze(['open', 'in_progress', 'done', 'cancelled']);
const ARCHIVABLE_STATUSES = Object.freeze(['done', 'cancelled']);
const EPIC_SORTS = Object.freeze(['manual', 'name', 'progress', 'due', 'created']);
const NO_OWNER = 'none';
const EPIC_MODES = Object.freeze(['list', 'timeline']);
const EPIC_ZOOMS = Object.freeze(['week', 'month']);
const PRIORITY_CHIPS = Object.freeze({ low: 'ah-chip--automation', medium: 'ah-chip--brand', high: 'ah-chip--danger' });

const SORT_STEP = 1000;
const DEFAULT_PREFS = Object.freeze({ sort: 'manual', status: '', owner: '', mode: 'list', zoom: 'month' });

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

const dayLabel = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
};
const datesOf = (epic, t) => {
    const start = dayLabel(epic?.startDate);
    const due = dayLabel(epic?.dueDate);
    if (start && due) return t('Epics.date_range', { start, due });
    if (due) return t('Epics.due_on', { due });
    if (start) return t('Epics.starts_on', { start });
    return '';
};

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

const renumbered = (list) => list
    .map((epic, index) => ({ _id: String(epic._id), sortIndex: (index + 1) * SORT_STEP, was: epic.sortIndex }))
    .filter((row) => row.was !== row.sortIndex)
    .map(({ _id, sortIndex }) => ({ _id, sortIndex }));

/* The sortIndex changes that put `movedId` at `toIndex` of `ordered` (the manual order). Epics stored before the
 * manual order existed have no number and sort last, so only those above the drop point get one: a first move in
 * an old project writes a few rows, not the whole list. Neighbours with no room left number the list again. */
const placeAt = (ordered, movedId, toIndex) => {
    const list = [...(ordered || [])];
    const from = list.findIndex((epic) => String(epic._id) === String(movedId));
    if (from === -1) return [];
    const [moved] = list.splice(from, 1);
    const at = Math.max(0, Math.min(toIndex, list.length));
    list.splice(at, 0, moved);
    if (at === from) return [];
    const changes = [];
    let prevAt;
    list.slice(0, at).forEach((epic) => {
        if (isNumber(epic.sortIndex)) {
            prevAt = epic.sortIndex;
            return;
        }
        prevAt = (prevAt ?? 0) + SORT_STEP;
        changes.push({ _id: String(epic._id), sortIndex: prevAt });
    });
    const nextAt = list[at + 1] ? list[at + 1].sortIndex : undefined;
    let place = null;
    if (prevAt === undefined) place = (isNumber(nextAt) ? nextAt : 0) - SORT_STEP;
    else if (!isNumber(nextAt)) place = prevAt + SORT_STEP;
    else if (nextAt - prevAt > 1e-6) place = (prevAt + nextAt) / 2;
    if (place === null) return renumbered(list);
    return [...changes, { _id: String(moved._id), sortIndex: place }];
};

/* A new epic right above `belowId` of `ordered`: its own sortIndex, and the changes its neighbours need for that place to hold. */
const placeNewAbove = (ordered, belowId) => {
    const NEW = 'new';
    const at = (ordered || []).findIndex((epic) => String(epic._id) === String(belowId));
    if (at === -1) return { sortIndex: undefined, changes: [] };
    const placed = placeAt([...ordered, { _id: NEW }], NEW, at);
    return { sortIndex: placed.find((row) => row._id === NEW).sortIndex, changes: placed.filter((row) => row._id !== NEW) };
};

const prefsKey = (userId, projectId) => `epics.view.${userId || ''}.${projectId || ''}`;

const readPrefs = (storage, key) => {
    try {
        const saved = JSON.parse(storage.getItem(key) || '{}') || {};
        return {
            sort: EPIC_SORTS.includes(saved.sort) ? saved.sort : DEFAULT_PREFS.sort,
            status: EPIC_STATUSES.includes(saved.status) ? saved.status : DEFAULT_PREFS.status,
            owner: typeof saved.owner === 'string' ? saved.owner : DEFAULT_PREFS.owner,
            mode: EPIC_MODES.includes(saved.mode) ? saved.mode : DEFAULT_PREFS.mode,
            zoom: EPIC_ZOOMS.includes(saved.zoom) ? saved.zoom : DEFAULT_PREFS.zoom,
        };
    } catch (error) {
        return { ...DEFAULT_PREFS };
    }
};

const writePrefs = (storage, key, prefs) => {
    try {
        storage.setItem(key, JSON.stringify({ sort: prefs.sort, status: prefs.status, owner: prefs.owner, mode: prefs.mode, zoom: prefs.zoom }));
    } catch (error) {
        // A full or blocked storage only loses the remembered choice.
    }
};

module.exports = {
    EPIC_STATUSES,
    ARCHIVABLE_STATUSES,
    EPIC_SORTS,
    EPIC_MODES,
    EPIC_ZOOMS,
    PRIORITY_CHIPS,
    NO_OWNER,
    progressOf,
    isArchivable,
    datesOf,
    sortEpics,
    filterEpics,
    placeAt,
    placeNewAbove,
    prefsKey,
    readPrefs,
    writePrefs,
};
