const { assigneeLanes, cellItem, cellsByTask, countCells, currentCounts, drawnLanes, epicLanes, lanesOf, peopleAfterDrop, placeInLanes, priorityLanes } = require('../frontend/src/views/Projects/composables/boardLanes');
const { inEpicGroup } = require('../frontend/src/views/Projects/composables/epicGroups');

/* The rule of ListView/listFilter.js `taskInGroup` for the three fields a row can be; frontend/tests/unit/kanbanLanes.spec.js runs the real one. */
const inGroup = (task, item) => {
    if (item.epicGroup) return inEpicGroup(task, item);
    if (item.searchKey === 'AssigneeUserId') {
        const ids = task.AssigneeUserId || [];
        return item.value ? ids.some((id) => [item.value, ...item.teamIds].includes(id)) : ids.length === 0;
    }
    return task[item.searchKey] === item.searchValue;
};
const conditionOf = (value, teamIds = []) => (value ? { AssigneeUserId: { $in: [value, ...teamIds] } } : { AssigneeUserId: { $in: [null, []] } });
const words = { unassigned: 'Unassigned', otherAssignees: 'Other assignees', noPriority: 'No priority' };
const NAMES = { me: 'Zoya', ravi: 'Ravi', neha: 'Neha', amit: 'Amit', gone: 'gone@x.test' };

const people = (over = {}) => assigneeLanes({
    me: 'me', memberIds: ['ravi', 'neha'], activeIds: ['me', 'ravi', 'neha', 'amit'], teams: [{ _id: 't1', assigneeUsersArray: ['neha'] }, { _id: 'empty', assigneeUsersArray: [] }],
    held: [], personOf: (id) => ({ name: NAMES[id] || id }), conditionOf, words, ...over,
});
const task = (id, over) => ({ _id: id, statusKey: 1, AssigneeUserId: [], ...over });
const namesOf = (lanes) => lanes.map((lane) => lane.name);

describe('rows by assignee', () => {
    test('you first, then members A to Z, then Unassigned; a member with no task has a row', () => {
        expect(namesOf(drawnLanes(people(), [], inGroup))).toEqual(['Zoya', 'Neha', 'Ravi', 'Unassigned']);
    });

    test('someone outside the project gets a row while they hold a task here', () => {
        const held = [task('a', { AssigneeUserId: ['amit'] })];
        expect(namesOf(drawnLanes(people({ held }), held, inGroup))).toEqual(['Zoya', 'Amit', 'Neha', 'Ravi', 'Unassigned']);
    });

    test('a person who left is an extra row that takes no drops', () => {
        const held = [task('a', { AssigneeUserId: ['gone'] })];
        const lanes = drawnLanes(people({ held }), held, inGroup);
        expect(lanes.find((lane) => lane.name === 'gone@x.test')).toMatchObject({ extra: true });
    });

    test('a project team counts as its people', () => {
        expect(namesOf(drawnLanes(people({ memberIds: ['tId_t1'] }), [], inGroup))).toEqual(['Zoya', 'Neha', 'Unassigned']);
    });

    test('a shared task is in the row of each of its people, a team task in its members\' rows', () => {
        const lanes = people();
        expect(namesOf(lanesOf(task('a', { AssigneeUserId: ['ravi', 'neha'] }), lanes, inGroup))).toEqual(['Neha', 'Ravi']);
        expect(namesOf(lanesOf(task('b', { AssigneeUserId: ['tId_t1'] }), lanes, inGroup))).toEqual(['Neha']);
    });

    test('a task given only to an empty or removed team is not lost', () => {
        const held = [task('a', { AssigneeUserId: ['tId_empty'] }), task('b', { AssigneeUserId: ['tId_removed'] })];
        const lanes = people({ held });
        held.forEach((row) => expect(namesOf(lanesOf(row, lanes, inGroup))).toEqual(['Other assignees']));
        expect(namesOf(drawnLanes(lanes, held, inGroup))).toContain('Other assignees');
        expect(namesOf(drawnLanes(people(), [], inGroup))).not.toContain('Other assignees');
    });
});

describe('rows by epic', () => {
    const lanes = epicLanes({ live: [{ _id: 'e2', name: 'Second' }, { _id: 'e1', name: 'First' }], archived: [{ _id: 'e9', name: 'Old' }], t: (key, params) => (params ? `${params.name} (archived)` : key) });

    test('only epics with a task here, in manual order, then No epic', () => {
        const held = [task('a', { epicId: 'e1' }), task('b', { epicId: 'e2' })];
        expect(namesOf(drawnLanes(lanes, held, inGroup))).toEqual(['Second', 'First', 'Epics.no_epic']);
        expect(namesOf(drawnLanes(lanes, [], inGroup))).toEqual(['Epics.no_epic']);
    });

    test('an archived and an unknown epic each keep their task in an extra row', () => {
        const held = [task('a', { epicId: 'e9' }), task('b', { epicId: 'elsewhere' })];
        const drawn = drawnLanes(lanes, held, inGroup);
        expect(drawn.filter((lane) => lane.extra).map((lane) => lane.name)).toEqual(['Old (archived)', 'Epics.other_epics']);
    });
});

describe('rows by priority', () => {
    const lanes = priorityLanes({ priorities: [{ value: 'HIGH', name: 'High' }, { value: 'LOW', name: 'Low' }], words });

    test('every priority in the company\'s order, and one for an empty or removed one', () => {
        expect(namesOf(drawnLanes(lanes, [], inGroup))).toEqual(['High', 'Low']);
        const held = [task('a'), task('b', { Task_Priority: 'REMOVED' })];
        held.forEach((row) => expect(namesOf(lanesOf(row, lanes, inGroup))).toEqual(['No priority']));
        expect(namesOf(drawnLanes(lanes, held, inGroup))).toEqual(['High', 'Low', 'No priority']);
    });
});

describe('cards and counts', () => {
    const lanes = people();
    const rows = [
        { statusKey: 1, AssigneeUserId: ['ravi', 'neha'], count: 3 },
        { statusKey: 1, AssigneeUserId: ['neha', 'ravi'], count: 1 },
        { statusKey: 2, AssigneeUserId: ['tId_t1'], count: 2 },
        { statusKey: 2, count: 5 },
        { statusKey: 99, AssigneeUserId: ['ravi'], count: 7 },
    ];

    test('a cell counts shared and team tasks by the rule the cards are placed by, and no status without a column', () => {
        expect(countCells(rows, lanes, [1, 2], inGroup)).toEqual({
            '1|assignee:ravi': 4, '1|assignee:neha': 4, '2|assignee:neha': 2, '2|assignee:': 5,
        });
    });

    test('placing the counted tasks as cards gives the same numbers', () => {
        const cards = rows.filter((row) => row.statusKey !== 99).flatMap((row, at) => Array.from({ length: row.count }, (_, n) => task(`${at}-${n}`, row)));
        const counts = countCells(rows, lanes, [1, 2], inGroup);
        [1, 2].forEach((statusKey) => Object.entries(placeInLanes(cards.filter((card) => card.statusKey === statusKey), lanes, inGroup))
            .forEach(([laneId, placed]) => expect(placed.length).toBe(counts[`${statusKey}|${laneId}`] || 0)));
    });

    test('a card moved since the last answer is counted where it is now; a card loaded since is not counted twice', () => {
        const at = (tasks) => cellsByTask({ 1: placeInLanes(tasks, lanes, inGroup) });
        const before = at([task('a', { AssigneeUserId: ['ravi'] })]);
        const now = at([task('a', { AssigneeUserId: ['neha'] }), task('b', { AssigneeUserId: ['ravi'] })]);
        expect(currentCounts({ '1|assignee:ravi': 9, '1|assignee:neha': 1 }, before, now)).toEqual({ '1|assignee:ravi': 8, '1|assignee:neha': 2 });
    });

    test('a cell asks for its status and its row, under a key of its own', () => {
        const column = { key: '0_1_Doing', searchKey: 'statusKey', searchValue: 2, indexName: 'groupByStatusIndex', conditions: [{ statusKey: { $eq: 2 } }] };
        const item = cellItem(column, lanes.find((lane) => lane.value === 'neha'));
        expect(item).toMatchObject({ cell: true, searchKey: 'cell', searchValue: '2|assignee:neha', indexName: 'groupByStatusIndex' });
        expect(item.conditions).toEqual([{ $and: [{ statusKey: { $eq: 2 } }, { AssigneeUserId: { $in: ['neha', 'tId_t1'] } }] }]);
    });
});

describe('who holds a task after its card changes rows', () => {
    const lanes = people();
    const row = (name) => lanes.find((lane) => lane.name === name);
    const after = (ids, from, to) => peopleAfterDrop(task('a', { AssigneeUserId: ids }), row(from), row(to));

    test('only the row\'s person is swapped', () => {
        expect(after(['ravi', 'neha'], 'Ravi', 'Zoya')).toEqual({ people: ['me', 'neha'] });
        expect(after(['ravi'], 'Ravi', 'Neha')).toEqual({ people: ['neha'] });
    });

    test('a person who already holds it is not named twice', () => {
        expect(after(['ravi', 'neha'], 'Ravi', 'Neha')).toEqual({ people: ['neha'] });
    });

    test('Unassigned takes everyone off, and from Unassigned the row\'s person takes it', () => {
        expect(after(['ravi', 'neha'], 'Ravi', 'Unassigned')).toEqual({ people: [] });
        expect(after([], 'Unassigned', 'Neha')).toEqual({ people: ['neha'] });
    });

    test('someone who holds it only through a team is not swapped; the team is named', () => {
        expect(after(['tId_t1'], 'Neha', 'Ravi')).toEqual({ team: 'tId_t1' });
        expect(after(['tId_t1', 'neha'], 'Neha', 'Ravi')).toEqual({ people: ['tId_t1', 'ravi'] });
    });

    test('a team nobody is in stays on the task when a person takes it', () => {
        expect(after(['tId_empty'], 'Other assignees', 'Ravi')).toEqual({ people: ['tId_empty', 'ravi'] });
    });
});
