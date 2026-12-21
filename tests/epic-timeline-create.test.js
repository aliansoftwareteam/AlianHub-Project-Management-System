const { newEpicDates, sortIndexBetween } = require('../frontend/src/views/Projects/EpicsView/epicTimeline');

describe('the dates of an epic made on the timeline', () => {
    it('runs two weeks from today, today included', () => {
        expect(newEpicDates(Date.UTC(2026, 11, 21, 23, 30))).toEqual({ startDate: '2026-12-21', dueDate: '2027-01-03' });
    });
});

describe('the place of an epic put between two rows', () => {
    const at = (sortIndex) => ({ sortIndex });

    it('is halfway between its neighbours', () => {
        expect(sortIndexBetween(at(1000), at(2000))).toBe(1500);
        expect(sortIndexBetween(at(-1000), at(-999))).toBe(-999.5);
    });

    it('is a step past the last row, or before the first', () => {
        expect(sortIndexBetween(at(3000), undefined)).toBe(4000);
        expect(sortIndexBetween(undefined, at(1000))).toBe(0);
    });

    it('is left to the server when a neighbour has no place yet', () => {
        expect(sortIndexBetween(at(1000), {})).toBeUndefined();
        expect(sortIndexBetween(undefined, undefined)).toBeUndefined();
    });
});
