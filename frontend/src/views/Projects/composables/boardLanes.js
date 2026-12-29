/* The Board's rows ("swimlanes"): which rows there are, which row a card sits in, and how many tasks each cell holds.
 * CommonJS so tests/board-lanes.test.js can require it directly; the rule that places a task (`taskInGroup`) and the
 * assignee condition live in ES modules and are passed in. */
const { groupCondition } = require('../../../store/ProjectData/taskQueries');
const { epicGroups } = require('./epicGroups');

const TEAM_PREFIX = 'tId_';

const cellKey = (columnValue, laneId) => `${columnValue}|${laneId}`;

const namesOf = (task) => {
    const ids = task?.AssigneeUserId;
    if (Array.isArray(ids)) return ids.map(String);
    return ids ? [String(ids)] : [];
};

const isTeam = (id) => id.startsWith(TEAM_PREFIX);

/* You first, then the project's members and whoever holds a task here, A to Z, then "Unassigned". A person who left is an
 * extra row of their own, and what no row takes (a team that was removed, or has nobody in it) is one more. */
function assigneeLanes({ me = '', memberIds = [], activeIds = [], teams = [], held = [], personOf, conditionOf, words }) {
    const active = new Set(activeIds.map(String));
    const teamMembers = new Map(teams.map((team) => [`${TEAM_PREFIX}${team._id}`, (team.assigneeUsersArray || []).map(String)]));
    const peopleIn = (ids) => ids.flatMap((id) => (isTeam(id) ? teamMembers.get(id) || [] : [id]));
    const teamsOf = (id) => [...teamMembers].filter(([, users]) => users.includes(id)).map(([teamId]) => teamId);
    const holders = [...new Set(held.flatMap(namesOf))];

    const lane = (id, extra) => {
        const teamIds = extra ? [] : teamsOf(id);
        const person = personOf(id);
        return { id: `assignee:${id}`, searchKey: 'AssigneeUserId', value: id, teamIds, name: person.name, image: person.image, person: true, condition: conditionOf(id, teamIds), ...(extra ? { extra: true, hideEmpty: true } : {}) };
    };

    const mine = String(me || '');
    const people = [...new Set([...peopleIn(memberIds.map(String)), ...peopleIn(holders)])]
        .filter((id) => id !== mine && active.has(id))
        .map((id) => lane(id))
        .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
    const left = holders.filter((id) => !isTeam(id) && id !== mine && !active.has(id)).map((id) => lane(id, true));
    const lanes = [...(mine ? [lane(mine)] : []), ...people, ...left];
    const known = [...new Set(lanes.flatMap((row) => [row.value, ...row.teamIds]))];

    return [
        ...lanes,
        { id: 'assignee:rest', searchKey: 'AssigneeUserId', rest: true, extra: true, hideEmpty: true, name: words.otherAssignees, condition: { $nor: [{ AssigneeUserId: { $in: known } }, conditionOf('')] } },
        { id: 'assignee:', searchKey: 'AssigneeUserId', value: '', teamIds: [], none: true, name: words.unassigned, condition: conditionOf('') },
    ];
}

/* The groups of "Group by epic", drawn only while they hold a task; "No epic" always is. */
function epicLanes({ live = [], archived = [], t }) {
    return epicGroups({ live, archived }, t).map((group) => ({
        ...group,
        id: `epic:${group.searchValue}`,
        color: group.textColor || '',
        condition: group.conditions[0],
        hideEmpty: !group.noEpic,
        ...(group.known ? { rest: true } : {}),
        ...(group.noEpic ? { none: true } : {}),
        ...(group.dropDisabled ? { extra: true } : {}),
    }));
}

function priorityLanes({ priorities = [], words }) {
    const values = priorities.map((priority) => priority.value);
    return [
        ...priorities.map((priority) => ({
            id: `priority:${priority.value}`, searchKey: 'Task_Priority', searchValue: priority.value, value: priority.value,
            name: priority.name, icon: priority.statusImage || '', condition: { Task_Priority: { $in: [priority.value] } },
        })),
        { id: 'priority:/rest', searchKey: 'Task_Priority', rest: true, extra: true, hideEmpty: true, name: words.noPriority, condition: { Task_Priority: { $nin: values } } },
    ];
}

/* Who holds a task after its card moves between rows: the row's person is swapped and nobody else is touched. Someone who
 * holds it only through a team cannot be swapped, so the team is named instead. "Unassigned" takes everyone off. */
function peopleAfterDrop(task, from, to) {
    const held = namesOf(task);
    if (to.none) return { people: [] };
    if (!from.none && !from.rest && !held.includes(from.value)) return { team: held.find((id) => from.teamIds.includes(id)) || held.find(isTeam) || '' };
    const people = held.includes(from.value) ? held.map((id) => (id === from.value ? to.value : id)) : [...held, to.value];
    return { people: [...new Set(people)] };
}

/* Every row a task sits in: a shared task is in the row of each of its people. What no row takes goes to the one marked `rest`. */
function lanesOf(task, lanes, inGroup) {
    const hits = lanes.filter((lane) => !lane.rest && inGroup(task, lane));
    return hits.length ? hits : lanes.filter((lane) => lane.rest);
}

/* An extra row, and an epic's, is drawn only while it holds a task; `held` are the tasks on screen and the server's counts. */
function drawnLanes(lanes, held, inGroup) {
    const used = new Set();
    held.forEach((row) => { if (row.count !== 0) lanesOf(row, lanes, inGroup).forEach((lane) => used.add(lane.id)); });
    return lanes.filter((lane) => !lane.hideEmpty || used.has(lane.id));
}

function placeInLanes(tasks, lanes, inGroup) {
    const placed = Object.fromEntries(lanes.map((lane) => [lane.id, []]));
    (tasks || []).forEach((task) => lanesOf(task, lanes, inGroup).forEach((lane) => placed[lane.id].push(task)));
    return placed;
}

/* The server's counts by column and row value, placed by the rule the cards are placed by. */
function countCells(rows, lanes, inGroup) {
    const cells = {};
    (rows || []).forEach((row) => {
        lanesOf(row, lanes, inGroup).forEach((lane) => {
            const key = cellKey(row.column, lane.id);
            cells[key] = (cells[key] || 0) + row.count;
        });
    });
    return cells;
}

/* Which cells each loaded task sits in. `placed` is what placeInLanes gave for each column. */
function cellsByTask(placed) {
    const cells = new Map();
    Object.entries(placed).forEach(([columnValue, lanes]) => Object.entries(lanes).forEach(([laneId, tasks]) => tasks.forEach((task) => {
        const id = String(task._id);
        cells.set(id, [...(cells.get(id) || []), cellKey(columnValue, laneId)]);
    })));
    return cells;
}

/* The server's counts are as old as its last answer. The tasks held then and now say which cards moved since, so a
 * dropped card is counted at once; a task loaded since then was already counted. */
function currentCounts(counts, before, now) {
    const cells = { ...counts };
    before.forEach((old, id) => {
        const next = now.get(id) || [];
        old.filter((key) => !next.includes(key)).forEach((key) => { cells[key] = Math.max(0, (cells[key] || 0) - 1); });
        next.filter((key) => !old.includes(key)).forEach((key) => { cells[key] = (cells[key] || 0) + 1; });
    });
    return cells;
}

/* A column's own rows are kept in order by its value; a custom field, an epic and an agent's work keep none. */
const keepsOrder = (column) => !column.customFieldId && !column.epicGroup && !column.agentWork;

/* A range of days or numbers is no value to give a card, save a due date, which takes the first day of its range. */
const takesCards = (column) => !column.dropDisabled && (column.searchKey !== 'DueDate' || column.operation === 'range');

/* What the task store is asked for to load one cell. `cell` keeps its page out of the column's own requests. */
const cellItem = (column, lane) => ({
    cell: true,
    key: cellKey(column.key, lane.id),
    searchKey: 'cell',
    searchValue: cellKey(column.searchValue, lane.id),
    indexName: column.indexName,
    conditions: [{ $and: [groupCondition(column), lane.condition] }],
});

module.exports = { TEAM_PREFIX, cellKey, assigneeLanes, epicLanes, priorityLanes, peopleAfterDrop, lanesOf, drawnLanes, placeInLanes, countCells, cellsByTask, currentCounts, cellItem, keepsOrder, takesCards };
