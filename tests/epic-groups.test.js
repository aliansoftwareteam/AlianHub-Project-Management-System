/* Task 081 PR 4: the groups a task view draws when grouped by epic. Their conditions are the epic filter's, which
   tests/epic-filter.test.js sends through the real task-find route. */
const { epicGroups, inEpicGroup, epicOfDrop } = require('../frontend/src/views/Projects/composables/epicGroups');
const { epicCondition, NO_EPIC } = require('../frontend/src/views/Projects/composables/epicFilter');
const { drawsGroup } = require('../frontend/src/views/Projects/composables/agentWorkQuery');
const { groupCountsQuery, readGroupCounts } = require('../frontend/src/store/ProjectData/taskQueries');
const { cleanViewSettings, EPIC_GROUP } = require('../Modules/Project/helpers/viewSettings');

const CHECKOUT = { _id: 'f00000000000000000000001', name: 'Checkout', color: '#3366ff' };
const SEARCH = { _id: 'f00000000000000000000002', name: 'Search', color: '#22aa55' };
const OLD = { _id: 'f00000000000000000000003', name: 'Old launch', color: '#999999' };
const t = (key, values) => (key === 'Epics.archived_name' ? `${values.name} (archived)` : key);
const groups = () => epicGroups({ live: [CHECKOUT, SEARCH], archived: [OLD] }, t);

describe('grouping by epic', () => {
    test('draws the live epics in the order given, each archived one, Other epics, then No epic', () => {
        expect(groups().map((group) => [group.name, group.searchValue, Boolean(group.dropDisabled)])).toEqual([
            ['Checkout', CHECKOUT._id, false],
            ['Search', SEARCH._id, false],
            ['Old launch (archived)', OLD._id, true],
            ['Epics.other_epics', 'other', true],
            ['Epics.no_epic', '', false],
        ]);
    });

    test('fetches each group with the epic filter condition, so the rows are matched as stored ObjectIds', () => {
        const [checkout, , old, , none] = groups();
        expect(checkout.conditions).toEqual([epicCondition([CHECKOUT._id])]);
        expect(old.conditions).toEqual([epicCondition([OLD._id])]);
        expect(none.conditions).toEqual([epicCondition([NO_EPIC])]);
        expect(none.conditions).toEqual([{ epicId: null }]);
    });

    test('keeps no place of its own for a row, and colours a group as its epic', () => {
        groups().forEach((group) => expect([group.searchKey, group.indexName, group.epicGroup]).toEqual(['epicId', 'groupByStatusIndex', true]));
        expect(groups()[0].textColor).toBe(CHECKOUT.color);
    });

    test('a task whose epic is not among those read is in Other epics, never in no group', () => {
        const stranger = { epicId: 'f00000000000000000000009' };
        expect(groups().filter((group) => inEpicGroup(stranger, group)).map((group) => group.name)).toEqual(['Epics.other_epics']);
        const unread = epicGroups({}, t);
        expect(unread.map((group) => [inEpicGroup(stranger, group), inEpicGroup({}, group)])).toEqual([[true, false], [false, true]]);
        expect(unread[0].conditions).toEqual([{ epicId: { $ne: null } }]);
        const other = groups()[3];
        expect(other.conditions).toEqual([{ $and: [{ epicId: { objId: { $nin: [CHECKOUT._id, SEARCH._id, OLD._id] } } }, { epicId: { $ne: null } }] }]);
        expect([epicOfDrop(other), drawsGroup(other, 0), drawsGroup(other, 1)]).toEqual([undefined, false, true]);
    });

    test('puts a task in the group of its epic, and one with none in No epic', () => {
        const [checkout, search, old, , none] = groups();
        expect([checkout, search, old, none].map((group) => inEpicGroup({ epicId: CHECKOUT._id }, group))).toEqual([true, false, false, false]);
        expect([checkout, old, none].map((group) => inEpicGroup({ epicId: OLD._id }, group))).toEqual([false, true, false]);
        expect([checkout, none].map((group) => inEpicGroup({ epicId: null }, group))).toEqual([false, true]);
    });

    test('a drop on a live epic assigns it, on No epic takes the task out, and on an archived epic is not allowed', () => {
        const [checkout, , old, , none] = groups();
        expect([epicOfDrop(checkout), epicOfDrop(none), epicOfDrop(old)]).toEqual([CHECKOUT._id, null, undefined]);
        expect(epicOfDrop({ searchKey: 'statusKey', searchValue: 'open' })).toBeUndefined();
    });

    test('draws an archived epic only while it holds a task, and every other group always', () => {
        const [checkout, , old, , none] = groups();
        expect([drawsGroup(checkout, 0), drawsGroup(none, 0), drawsGroup(old, 0), drawsGroup(old, 2)]).toEqual([true, true, false, true]);
    });

    test('counts each group over the same match its pages use', () => {
        const items = groups();
        const facets = groupCountsQuery({ pid: 'p', sprintId: 's', items }).find((stage) => stage.$facet);
        expect(Object.values(facets.$facet).map(([match]) => match.$match)).toEqual(items.map((group) => group.conditions[0]));
        expect(readGroupCounts(items, { g0: [{ count: 3 }], g4: [{ count: 1 }] })).toEqual({
            [`epicId_${CHECKOUT._id}`]: 3, [`epicId_${SEARCH._id}`]: 0, [`epicId_${OLD._id}`]: 0, epicId_other: 0, epicId_: 1,
        });
    });
});

describe('a saved view grouped by epic', () => {
    test('keeps the grouping', () => {
        expect(cleanViewSettings({ groupBy: EPIC_GROUP }).groupBy).toBe('epic');
    });

    test('drops a grouping that only looks like it', () => {
        expect(cleanViewSettings({ groupBy: 'epic.x' }).groupBy).toBe(0);
    });
});
