const { chosenEpic, droppedTaskIds, panelKey, readPanelOpen, searchEpics, showsSearch, withEpicFilter, writePanelOpen } = require('../frontend/src/components/molecules/Epics/epicsPanel');
const { EPIC_FILTER_OPTION, epicCondition } = require('../frontend/src/views/Projects/composables/epicFilter');

const EPIC = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const OTHER = 'f6e5d4c3b2a1f6e5d4c3b2a1';
const statusRow = { name: { value: 'statusKey', type: 'status' }, comparison: { value: ':', name: 'Is' }, values: [2], condition: '&&', date: '' };
const epicRow = (values, comparison = ':') => ({ name: { ...EPIC_FILTER_OPTION }, comparison: { value: comparison }, values, condition: '&&', date: '' });

describe('clicking an epic in the panel', () => {
    it('adds a one-value Epic row and keeps the other rows', () => {
        const rows = withEpicFilter([statusRow], EPIC);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toBe(statusRow);
        expect(rows[1]).toEqual(expect.objectContaining({ name: expect.objectContaining({ value: 'epicId' }), values: [EPIC], comparison: expect.objectContaining({ value: ':' }) }));
        expect(epicCondition(rows[1].values, ':')).toEqual({ epicId: { objId: { $in: [EPIC] } } });
    });

    it('replaces an Epic row that was there, whatever it held', () => {
        const rows = withEpicFilter([epicRow([OTHER, 'none'], ':!='), statusRow], 'none');
        expect(rows.map((row) => row.values)).toEqual([[2], ['none']]);
    });

    it('takes the Epic row away for "All tasks" or a second click', () => {
        expect(withEpicFilter([statusRow, epicRow([EPIC])], '')).toEqual([statusRow]);
    });

    it('shows as chosen only a lone "is" row with one value', () => {
        expect(chosenEpic([statusRow, epicRow([EPIC])])).toBe(EPIC);
        expect(chosenEpic([epicRow(['none'])])).toBe('none');
        expect(chosenEpic([epicRow([EPIC, OTHER])])).toBe('');
        expect(chosenEpic([epicRow([EPIC], ':!=')])).toBe('');
        expect(chosenEpic([statusRow])).toBe('');
    });
});

describe('dropping tasks on the panel', () => {
    it('moves the dragged task alone when it is not ticked', () => {
        expect(droppedTaskIds('t1', ['t2', 't3'])).toEqual(['t1']);
        expect(droppedTaskIds('t1', [])).toEqual(['t1']);
    });

    it('moves every ticked task when the dragged one is ticked', () => {
        expect(droppedTaskIds('t2', ['t2', 't3', 't4'])).toEqual(['t2', 't3', 't4']);
        expect(droppedTaskIds('t2', ['t2'])).toEqual(['t2']);
    });

    it('moves nothing without a dragged task', () => {
        expect(droppedTaskIds('', ['t2'])).toEqual([]);
    });
});

describe('the panel list and its state', () => {
    it('searches names only past eight epics', () => {
        const epics = ['Checkout', 'Search', 'Billing'].map((name) => ({ name }));
        expect(searchEpics(epics, 'ch').map((epic) => epic.name)).toEqual(['Checkout', 'Search']);
        expect(showsSearch(epics)).toBe(false);
        expect(showsSearch(Array.from({ length: 9 }, (_, i) => ({ name: `E${i}` })))).toBe(true);
    });

    it('remembers open or closed per person and project', () => {
        const store = new Map();
        const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
        const key = panelKey('u1', 'p1');
        expect(key).toBe('epics.panel.u1.p1');
        expect(readPanelOpen(storage, key)).toBe(false);
        writePanelOpen(storage, key, true);
        expect(readPanelOpen(storage, key)).toBe(true);
        expect(readPanelOpen(storage, panelKey('u1', 'p2'))).toBe(false);
        writePanelOpen(storage, key, false);
        expect(readPanelOpen(storage, key)).toBe(false);
    });
});
