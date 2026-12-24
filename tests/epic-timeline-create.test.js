const { newEpicDates } = require('../frontend/src/views/Projects/EpicsView/epicTimeline');

describe('the dates of an epic made on the timeline', () => {
    it('runs two weeks from today, today included', () => {
        expect(newEpicDates(Date.UTC(2026, 11, 21, 23, 30))).toEqual({ startDate: '2026-12-21', dueDate: '2027-01-03' });
    });
});
