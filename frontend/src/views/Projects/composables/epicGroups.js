/* Groups of a task view grouped by epic. CommonJS so tests/epic-groups.test.js can send their conditions through the
 * server's task query guard. */
const { EPIC_FIELD, epicCondition, NO_EPIC, IS_NOT } = require('./epicFilter');

/* An epic group keeps no place of its own for a row, as a custom field group, so rows sit in status order. */
const groupBase = Object.freeze({ epicGroup: true, searchKey: EPIC_FIELD, indexName: 'groupByStatusIndex', isExpanded: true, tasksArray: [] });

const OTHER = 'other';

const epicGroup = (epic, name, extra = {}) => ({
    ...groupBase,
    name,
    textColor: epic.color || '',
    value: String(epic._id),
    searchValue: String(epic._id),
    conditions: [epicCondition([String(epic._id)])],
    ...extra,
});

/* Live epics in their manual order take dropped tasks. An archived epic takes none, but its tasks keep it, so it is a
 * group of its own, drawn only while it holds a task, rather than a grouping that loses rows. "Other epics" is for a
 * task whose epic is in neither list: the epics are not read yet or could not be, or an old task kept an epic of
 * another project. */
function epicGroups({ live = [], archived = [] } = {}, t = (key) => key) {
    const known = [...live, ...archived].map((epic) => String(epic._id));
    return [
        ...live.map((epic) => epicGroup(epic, epic.name || '')),
        ...archived.map((epic) => epicGroup(epic, t('Epics.archived_name', { name: epic.name || '' }), { archived: true, dropDisabled: true, hideEmpty: true })),
        { ...groupBase, known, name: t('Epics.other_epics'), value: OTHER, searchValue: OTHER, conditions: [epicCondition([...known, NO_EPIC], IS_NOT)], dropDisabled: true, hideEmpty: true },
        { ...groupBase, noEpic: true, name: t('Epics.no_epic'), value: '', searchValue: '', conditions: [epicCondition([NO_EPIC])] },
    ];
}

const inEpicGroup = (task, group) => {
    const epicId = String(task?.[EPIC_FIELD] || '');
    if (group?.known) return Boolean(epicId) && !group.known.includes(epicId);
    return epicId === String(group?.searchValue || '');
};

/* What a task dropped on the group is assigned: the epic, or none. */
const epicOfDrop = (group) => (group?.epicGroup && !group.dropDisabled ? (group.searchValue || null) : undefined);

module.exports = { epicGroups, inEpicGroup, epicOfDrop };
