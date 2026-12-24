const {
    SUMMARY_TABS, epicIdFrom, sameFilter, tasksPath, summaryRows, percentDone, epicFilterRow,
} = require('../frontend/src/views/Projects/EpicsView/epicDetail');
const { EPIC_FILTER_OPTION, epicCondition } = require('../frontend/src/views/Projects/composables/epicFilter');
const { cleanFilterRow } = require('../Modules/Project/helpers/viewSettings');

const EPIC = 'e00000000000000000000001';

describe('the epic a URL names', () => {
    it.each([
        ['an id', { tab: 'EpicsView', epic: EPIC }, EPIC],
        ['no epic', { tab: 'EpicsView' }, ''],
        ['something that is not an id', { epic: '../settings' }, ''],
        ['two values', { epic: [EPIC, EPIC] }, ''],
        ['no query', undefined, ''],
    ])('is read from %s', (_label, query, expected) => {
        expect(epicIdFrom(query)).toBe(expected);
    });
});

describe('the request for a page of tasks', () => {
    const path = `/api/v2/epics/${EPIC}/tasks`;

    it.each([
        ['no filter', null, '', path],
        ['a status', { kind: 'status', value: 3 }, '', `${path}?statusKey=3`],
        ['an assignee', { kind: 'assignee', value: 'u1' }, '', `${path}?assignee=u1`],
        ['nobody', { kind: 'assignee', value: '' }, '', `${path}?assignee=none`],
        ['a tag', { kind: 'tag', value: 'a b' }, '', `${path}?tag=a%20b`],
        ['no tag', { kind: 'tag', value: '' }, '', `${path}?tag=none`],
        ['overdue', { kind: 'overdue', value: '' }, '', `${path}?overdue=1`],
        ['blocked and a cursor', { kind: 'blocked', value: '' }, 'c1', `${path}?blocked=1&cursor=c1`],
        ['a cursor alone', null, 'c1', `${path}?cursor=c1`],
        ['a filter of no known kind', { kind: 'colour', value: 'red' }, '', path],
    ])('names %s', (_label, filter, cursor, expected) => {
        expect(tasksPath(EPIC, filter, cursor)).toBe(expected);
    });
});

describe('the rows of the summary', () => {
    const summary = {
        total: 4,
        done: 1,
        byStatus: [{ statusKey: 1, count: 2 }, { statusKey: 0, count: 1 }, { statusKey: null, count: 1 }],
        byAssignee: [{ userId: 'u1', count: 3 }, { userId: '', count: 1 }],
        byTag: [{ tagId: '', count: 4 }],
    };

    it('has one tab per breakdown', () => {
        expect(SUMMARY_TABS).toEqual(['status', 'assignee', 'tag']);
    });

    it('gives each row its share of the total and keeps status 0', () => {
        expect(summaryRows(summary, 'status')).toEqual([{ kind: 'status', value: 1, count: 2, share: 50 }, { kind: 'status', value: 0, count: 1, share: 25 }]);
        expect(summaryRows(summary, 'assignee')).toEqual([{ kind: 'assignee', value: 'u1', count: 3, share: 75 }, { kind: 'assignee', value: '', count: 1, share: 25 }]);
        expect(summaryRows(summary, 'tag')).toEqual([{ kind: 'tag', value: '', count: 4, share: 100 }]);
    });

    it('is empty before the summary is read and for an epic with no task', () => {
        expect(summaryRows(null, 'status')).toEqual([]);
        expect(summaryRows({ total: 0, byStatus: [] }, 'status')).toEqual([]);
        expect(percentDone({ total: 0, done: 0 })).toBe(0);
        expect(percentDone(summary)).toBe(25);
    });

    it('knows the row that is the filter in use', () => {
        expect(sameFilter({ kind: 'status', value: 1 }, { kind: 'status', value: '1', label: 'To do' })).toBe(true);
        expect(sameFilter({ kind: 'status', value: 1 }, { kind: 'assignee', value: 1 })).toBe(false);
        expect(sameFilter(null, { kind: 'overdue', value: '' })).toBe(false);
    });
});

describe('"Open in List view"', () => {
    it('is a filter row a saved view keeps, matching the tasks of that epic', () => {
        const row = epicFilterRow(EPIC, EPIC_FILTER_OPTION);
        expect(cleanFilterRow(row)).toEqual(row);
        expect(epicCondition(row.values, row.comparison.value)).toEqual({ epicId: { objId: { $in: [EPIC] } } });
    });
});
