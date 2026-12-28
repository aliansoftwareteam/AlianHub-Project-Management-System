/* The Board's rows ask the server for all their counts in one request. The query is built in the frontend and judged by
   the server's task query guard, so both ends are checked here. */
const { laneCountsQuery, readLaneCounts } = require('../frontend/src/store/ProjectData/taskQueries');
const { assigneeLanes, cellItem, epicLanes, priorityLanes } = require('../frontend/src/views/Projects/composables/boardLanes');
const { validatePipeline, withExtraListRows } = require('../Modules/Tasks/helpers/taskQueryGuard');
const { replaceObjectKey } = require('../Modules/Auth/helper');

const PID = '6aa3b13ed1b2a9fd26131a1e';
const SPRINT = '6aa3b13ed1b2a9fd26131a2f';
const EPIC = '6aa3b13ed1b2a9fd26131a3a';
const BY_STATUS = [1, 2].map((key) => ({ searchKey: 'statusKey', searchValue: key, conditions: [{ statusKey: { $eq: key } }] }));
const COLUMNS = {
    status: BY_STATUS,
    assignee: [{ searchValue: ['u1'], conditions: [{ AssigneeUserId: { $in: ['u1'] } }] }, { searchValue: '[]', conditions: [{ AssigneeUserId: { $in: [null, []] } }] }],
    'due date': [{ searchValue: 5, mongoConditions: [{ DueDate: { dbDate: { $gte: new Date(5000), $lt: new Date(9000) } } }] }],
    epic: epicLanes({ live: [{ _id: EPIC, name: 'E' }], t: (key) => key }),
    'custom field': [{ searchValue: 'red', conditions: [{ 'customField.f1.fieldValue': 'red' }] }],
};
const build = (laneBy, extra = {}) => laneCountsQuery({ pid: PID, sprintId: SPRINT, laneBy, items: BY_STATUS, ...extra });

describe('the row counts query', () => {
    test.each([['assignee', 'AssigneeUserId'], ['epic', 'epicId'], ['priority', 'Task_Priority']])('by %s counts %s in each column, and passes the guard', (laneBy, field) => {
        const query = build(laneBy);
        expect(query).toEqual([
            { $match: { objId: { sprintId: SPRINT, ProjectID: PID }, deletedStatusKey: 0, isParentTask: true } },
            { $facet: Object.fromEntries([1, 2].map((key, at) => [`g${at}`, [
                { $match: { statusKey: { $eq: key } } },
                { $group: { _id: { [field]: `$${field}` }, count: { $sum: 1 } } },
            ]])) },
        ]);
        expect(() => validatePipeline(query)).not.toThrow();
    });

    test.each(Object.keys(COLUMNS))('takes columns by %s through the guard, each with its own condition', (columns) => {
        const items = COLUMNS[columns];
        const [, { $facet }] = replaceObjectKey(validatePipeline(build('priority', { items })), ['objId', 'dbDate']);
        expect(Object.keys($facet)).toHaveLength(items.length);
        expect(Object.values($facet).every(([stage]) => Object.keys(stage.$match).length > 0)).toBe(true);
    });

    test('keeps the restriction of someone who only sees their own tasks', () => {
        expect(build('epic', { showAllTasks: false, userId: 'u1' })[0].$match.AssigneeUserId).toEqual({ $in: ['u1'] });
        expect(build('epic', { showAllTasks: 2, userId: 'u1' })[0].$match.AssigneeUserId).toBeUndefined();
    });

    test('is widened to the tasks added to the list, as the cards are', () => {
        const [match] = withExtraListRows(replaceObjectKey(validatePipeline(build('priority')), ['objId', 'dbDate']), SPRINT);
        expect(match.$match.sprintId).toBeUndefined();
        expect(match.$match.$and[0].$or).toHaveLength(2);
    });

    test('is read back as rows that look like tasks, so the card rule can place them', () => {
        expect(readLaneCounts(BY_STATUS, { g0: [{ _id: { AssigneeUserId: ['u1', 'u2'] }, count: 4 }], g1: [{ _id: {}, count: 1 }] })).toEqual([
            { column: '1', AssigneeUserId: ['u1', 'u2'], count: 4 }, { column: '2', count: 1 },
        ]);
    });
});

describe('the page of one cell', () => {
    const column = { key: 'c', searchKey: 'statusKey', searchValue: 1, indexName: 'groupByStatusIndex', conditions: [{ statusKey: { $eq: 1 } }] };
    const conditionOf = (value, teamIds = []) => (value ? { AssigneeUserId: { $in: [value, ...teamIds] } } : { AssigneeUserId: { $in: [null, []] } });
    const words = { unassigned: 'U', otherAssignees: 'O', noPriority: 'N' };
    const lanes = [
        ...assigneeLanes({ me: 'u1', memberIds: ['u2'], activeIds: ['u1', 'u2'], personOf: (id) => ({ name: id }), conditionOf, words }),
        ...epicLanes({ live: [{ _id: EPIC, name: 'E' }], t: (key) => key }),
        ...priorityLanes({ priorities: [{ value: 'HIGH', name: 'High' }], words }),
    ];

    test.each(lanes.map((lane) => [lane.id, lane]))('row %s passes the guard and keeps its list clause when widened', (_id, lane) => {
        const match = { objId: { sprintId: SPRINT, ProjectID: PID }, deletedStatusKey: 0, isParentTask: true, ...cellItem(column, lane).conditions[0] };
        const [stage] = withExtraListRows(replaceObjectKey(validatePipeline([{ $match: match }]), ['objId', 'dbDate']), SPRINT);
        expect(stage.$match.$and).toHaveLength(3);
        expect(stage.$match.$and[0]).toEqual({ statusKey: { $eq: 1 } });
    });
});
