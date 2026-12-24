/* CommonJS so tests/epic-panel.test.js can require it directly. */
const { EPIC_FIELD, EPIC_FILTER_OPTION, NO_EPIC } = require('../../../views/Projects/composables/epicFilter');
const { epicFilterRow } = require('../../../views/Projects/EpicsView/epicDetail');

const PANEL_TABS = Object.freeze(['ProjectListView', 'ProjectKanban']);
const SEARCH_FROM = 8;

const panelKey = (userId, projectId) => `epics.panel.${userId || ''}.${projectId || ''}`;

function readPanelOpen(storage, key) {
    try {
        return Boolean(storage && storage.getItem(key) === '1');
    } catch {
        return false;
    }
}

function writePanelOpen(storage, key, open) {
    try {
        if (!storage) return;
        if (open) storage.setItem(key, '1');
        else storage.removeItem(key);
    } catch {
        /* storage may be unavailable */
    }
}

const isEpicRow = (row) => Boolean(row && row.name && (row.name.value === EPIC_FIELD || row.name.filterOn === EPIC_FIELD));

/* The epic the panel shows as chosen: the one value of a lone "is" row on the epic, else ''. */
function chosenEpic(rows) {
    const epicRows = (rows || []).filter(isEpicRow);
    if (epicRows.length !== 1) return '';
    const [row] = epicRows;
    const values = Array.isArray(row.values) ? row.values : [];
    return row.comparison && row.comparison.value === ':' && values.length === 1 ? String(values[0]) : '';
}

/* The filter rows after choosing `value` (an epic id or NO_EPIC) in the panel, or '' to show every task:
 * any epic row goes, the other rows stay. */
function withEpicFilter(rows, value) {
    const others = (rows || []).filter((row) => !isEpicRow(row));
    return value ? [...others, epicFilterRow(value, EPIC_FILTER_OPTION)] : others;
}

/* The tasks a drop of `draggedId` moves: the ticked ones when the dragged task is among them. */
function droppedTaskIds(draggedId, selectedIds = []) {
    const id = draggedId ? String(draggedId) : '';
    if (!id) return [];
    const ticked = (selectedIds || []).map(String);
    return ticked.length > 1 && ticked.includes(id) ? ticked : [id];
}

function searchEpics(epics, search) {
    const text = String(search || '').trim().toLowerCase();
    return text ? (epics || []).filter((epic) => String(epic.name || '').toLowerCase().includes(text)) : (epics || []);
}

const showsSearch = (epics) => (epics || []).length > SEARCH_FROM;

/* Where a dragged List row or Board card lies in its own list; vuedraggable marks each item it can drag. */
function homeOf(element) {
    const item = element && element.closest && element.closest('[data-draggable]');
    const list = item && item.parentElement;
    return list ? { item, list, index: [...list.children].indexOf(item) } : null;
}

/* The drag library moves the item into every group it crosses and leaves it in the last one when it is let go outside them.
 * Back at the index it started from, the library sees no move and reports none. */
function returnHome({ item, list, index }) {
    const next = [...list.children].filter((child) => child !== item)[index] || null;
    if (item.parentElement !== list || item.nextElementSibling !== next) list.insertBefore(item, next);
}

module.exports = { PANEL_TABS, NO_EPIC, panelKey, readPanelOpen, writePanelOpen, chosenEpic, withEpicFilter, droppedTaskIds, searchEpics, showsSearch, isEpicRow, homeOf, returnHome };
