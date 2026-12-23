const { filterEpics, placeAt, placeNewAbove, prefsKey, readPrefs, sortEpics, writePrefs, NO_OWNER } = require('../frontend/src/views/Projects/EpicsView/epicList');

const epic = (name, extra = {}) => ({ _id: name, name, status: 'open', createdAt: '2026-01-01', ...extra });
const names = (list) => list.map((row) => row.name);

describe('sorting epics', () => {
    const list = [
        epic('Billing', { sortIndex: 2000, taskCount: 4, completedCount: 1, dueDate: '2026-05-01', createdAt: '2026-01-03' }),
        epic('audit', { sortIndex: 1000, taskCount: 2, completedCount: 2, createdAt: '2026-01-01' }),
        epic('Checkout', { taskCount: 0, dueDate: '2026-03-01', createdAt: '2026-01-02' }),
    ];

    it.each([
        ['manual', ['audit', 'Billing', 'Checkout']],
        ['name', ['audit', 'Billing', 'Checkout']],
        ['progress', ['audit', 'Billing', 'Checkout']],
        ['due', ['Checkout', 'Billing', 'audit']],
        ['created', ['Billing', 'Checkout', 'audit']],
    ])('by %s', (sort, expected) => {
        expect(names(sortEpics(list, sort))).toEqual(expected);
    });

    it('puts an epic stored before the manual order after the ordered ones, oldest first', () => {
        const mixed = [epic('Old', { createdAt: '2025-01-01' }), epic('Older', { createdAt: '2024-01-01' }), epic('Placed', { sortIndex: 5 })];
        expect(names(sortEpics(mixed, 'manual'))).toEqual(['Placed', 'Older', 'Old']);
    });
});

describe('filtering epics', () => {
    const list = [epic('Checkout', { ownerUserId: 'u1', status: 'done' }), epic('Search', { ownerUserId: 'u2' }), epic('Billing')];

    it('by name, status and owner together', () => {
        expect(names(filterEpics(list, { search: 'CHECK' }))).toEqual(['Checkout']);
        expect(names(filterEpics(list, { status: 'open' }))).toEqual(['Search', 'Billing']);
        expect(names(filterEpics(list, { owner: 'u2' }))).toEqual(['Search']);
        expect(names(filterEpics(list, { owner: NO_OWNER }))).toEqual(['Billing']);
        expect(names(filterEpics(list, { status: 'open', owner: 'u1' }))).toEqual([]);
    });
});

describe('placing an epic in the manual order', () => {
    const ordered = [epic('A', { sortIndex: 1000 }), epic('B', { sortIndex: 2000 }), epic('C', { sortIndex: 3000 })];

    it('writes one epic between its new neighbours', () => {
        expect(placeAt(ordered, 'C', 1)).toEqual([{ _id: 'C', sortIndex: 1500 }]);
        expect(placeAt(ordered, 'A', 2)).toEqual([{ _id: 'A', sortIndex: 4000 }]);
        expect(placeAt(ordered, 'C', 0)).toEqual([{ _id: 'C', sortIndex: 0 }]);
    });

    it('writes nothing when the epic stays where it is', () => {
        expect(placeAt(ordered, 'B', 1)).toEqual([]);
        expect(placeAt(ordered, 'missing', 0)).toEqual([]);
    });

    it('numbers the list again when the neighbours leave no room, and old epics moved past', () => {
        const tight = [epic('A', { sortIndex: 1 }), epic('B', { sortIndex: 1 }), epic('C', { sortIndex: 1 })];
        expect(placeAt(tight, 'C', 1)).toEqual([{ _id: 'A', sortIndex: 1000 }, { _id: 'C', sortIndex: 2000 }, { _id: 'B', sortIndex: 3000 }]);
        const legacy = [epic('A', { sortIndex: 1000 }), epic('B'), epic('C')];
        expect(placeAt(legacy, 'A', 2)).toEqual([{ _id: 'B', sortIndex: 1000 }, { _id: 'C', sortIndex: 2000 }, { _id: 'A', sortIndex: 3000 }]);
    });

    it('numbers only the unnumbered epics above the drop point in an old project', () => {
        const old = ['A', 'B', 'C', 'D', 'E'].map((name, i) => epic(name, { createdAt: `2026-01-0${i + 1}` }));
        expect(placeAt(old, 'E', 0)).toEqual([{ _id: 'E', sortIndex: -1000 }]);
        expect(placeAt(old, 'E', 2)).toEqual([{ _id: 'A', sortIndex: 1000 }, { _id: 'B', sortIndex: 2000 }, { _id: 'E', sortIndex: 3000 }]);
        const mixed = [epic('A', { sortIndex: 500 }), ...old.slice(1)];
        expect(placeAt(mixed, 'E', 1)).toEqual([{ _id: 'E', sortIndex: 1500 }]);
    });

    it.each([['E', 0], ['E', 2], ['A', 4], ['C', 1]])('leaves an old project in the shown order after moving %s to %i', (id, to) => {
        const old = ['A', 'B', 'C', 'D', 'E'].map((name, i) => epic(name, { createdAt: `2026-01-0${i + 1}` }));
        const changes = new Map(placeAt(old, id, to).map((row) => [row._id, row.sortIndex]));
        const after = old.map((row) => (changes.has(row._id) ? { ...row, sortIndex: changes.get(row._id) } : row));
        const expected = names(old).filter((name) => name !== id);
        expected.splice(to, 0, id);
        expect(names(sortEpics(after, 'manual'))).toEqual(expected);
    });

    it('gives the order the list shows after the writes', () => {
        const legacy = [epic('A', { sortIndex: 1000 }), epic('B', { createdAt: '2026-01-01' }), epic('C', { createdAt: '2026-01-02' })];
        const changes = new Map(placeAt(legacy, 'C', 1).map((row) => [row._id, row.sortIndex]));
        const after = legacy.map((row) => (changes.has(row._id) ? { ...row, sortIndex: changes.get(row._id) } : row));
        expect(names(sortEpics(after, 'manual'))).toEqual(['A', 'C', 'B']);
    });
});

describe('placing a new epic above another', () => {
    const numbered = (...places) => places.map((sortIndex, i) => epic('ABC'[i], { sortIndex, createdAt: `2026-01-0${i + 1}` }));

    it('takes the room between two numbered epics and moves nothing else', () => {
        expect(placeNewAbove(numbered(1000, 2000, 3000), 'B')).toEqual({ sortIndex: 1500, changes: [] });
        expect(placeNewAbove(numbered(-1000, -999), 'B')).toEqual({ sortIndex: -999.5, changes: [] });
    });

    it.each([
        ['numbered', numbered(1000, 2000, 3000)],
        ['never numbered', numbered(undefined, undefined, undefined)],
        ['numbered alike', numbered(1, 1, 1)],
        ['numbered at the top only', numbered(1000, undefined, undefined)],
    ])('stays right above it in a list that is %s', (_, ordered) => {
        ['A', 'B', 'C'].forEach((below, at) => {
            const { sortIndex, changes } = placeNewAbove(ordered, below);
            const moved = new Map(changes.map((row) => [row._id, row.sortIndex]));
            const after = ordered.map((row) => (moved.has(row._id) ? { ...row, sortIndex: moved.get(row._id) } : row));
            const expected = ['A', 'B', 'C'];
            expected.splice(at, 0, 'New');
            expect(names(sortEpics([...after, epic('New', { sortIndex, createdAt: '2026-06-01' })], 'manual'))).toEqual(expected);
        });
    });

    it('leaves the place to the server when it goes above nothing', () => {
        expect(placeNewAbove(numbered(1000), undefined)).toEqual({ sortIndex: undefined, changes: [] });
        expect(placeNewAbove([], 'A')).toEqual({ sortIndex: undefined, changes: [] });
    });
});

describe('remembered sort, filters and view', () => {
    const storage = () => {
        const kept = {};
        return { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } };
    };

    it('are kept per person and project', () => {
        const store = storage();
        writePrefs(store, prefsKey('u1', 'p1'), { sort: 'due', status: 'done', owner: 'u2', mode: 'timeline', zoom: 'week' });
        expect(readPrefs(store, prefsKey('u1', 'p1'))).toEqual({ sort: 'due', status: 'done', owner: 'u2', mode: 'timeline', zoom: 'week' });
        expect(readPrefs(store, prefsKey('u1', 'p2'))).toEqual({ sort: 'manual', status: '', owner: '', mode: 'list', zoom: 'month' });
        expect(readPrefs(store, prefsKey('u2', 'p1'))).toEqual({ sort: 'manual', status: '', owner: '', mode: 'list', zoom: 'month' });
    });

    it('fall back to the defaults for anything unknown or unreadable', () => {
        const store = storage();
        store.setItem('k', JSON.stringify({ sort: 'random', status: 'archived', owner: 7 }));
        expect(readPrefs(store, 'k')).toEqual({ sort: 'manual', status: '', owner: '', mode: 'list', zoom: 'month' });
        store.setItem('k', '{not json');
        expect(readPrefs(store, 'k')).toEqual({ sort: 'manual', status: '', owner: '', mode: 'list', zoom: 'month' });
    });
});
