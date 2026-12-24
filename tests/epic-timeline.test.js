const { timelineOf, placeOf, shiftDates, toDateInput } = require('../frontend/src/views/Projects/EpicsView/epicTimeline');
const { readPrefs, writePrefs } = require('../frontend/src/views/Projects/EpicsView/epicList');

const NOW = Date.UTC(2026, 11, 17, 15, 30);
const epic = (name, startDate, dueDate) => ({ _id: name, name, startDate, dueDate });

describe('where epics sit on the timeline', () => {
    it('keeps epics without both dates beside the chart, in the order they came', () => {
        const chart = timelineOf([epic('Due only', null, '2026-12-20'), epic('Both', '2026-12-01', '2026-12-20'), epic('None'), epic('Start only', '2026-12-01')], NOW);
        expect(chart.rows.map((row) => row.epic.name)).toEqual(['Both']);
        expect(chart.unscheduled.map((row) => row.name)).toEqual(['Due only', 'None', 'Start only']);
    });

    it('draws nothing when no epic has both dates', () => {
        expect(timelineOf([epic('None')], NOW)).toEqual({ rows: [], unscheduled: [expect.objectContaining({ name: 'None' })], ticks: [], today: null });
    });

    it('spans whole months from the earliest start to the latest due date', () => {
        const chart = timelineOf([epic('A', '2026-12-05', '2026-12-10'), epic('B', '2027-01-20', '2027-02-03')], NOW);
        expect(chart.ticks.map((month) => new Date(month.at).toISOString().slice(0, 10))).toEqual(['2026-12-01', '2027-01-01', '2027-02-01']);
        expect(chart.ticks[0].left).toBe(0);
    });

    it('stretches the months to hold today when every epic is in the past or the future', () => {
        const past = timelineOf([epic('Old', '2026-09-01', '2026-09-30')], NOW);
        expect(new Date(past.ticks[0].at).toISOString().slice(0, 7)).toBe('2026-09');
        expect(new Date(past.ticks[past.ticks.length - 1].at).toISOString().slice(0, 7)).toBe('2026-12');
        expect(past.today).toBeGreaterThan(0);
        expect(past.today).toBeLessThan(100);
    });

    it('runs a bar to the end of its due day, so a one-day epic still has a width', () => {
        const chart = timelineOf([epic('Day', '2026-12-17', '2026-12-17')], NOW);
        const [row] = chart.rows;
        expect(row.width).toBeCloseTo(100 / 31, 6);
        expect(row.left).toBeCloseTo((16 / 31) * 100, 6);
        expect(chart.today).toBeCloseTo(row.left, 6);
    });

    it('keeps dates stored with a time of day on their own day', () => {
        const [row] = timelineOf([epic('Timed', '2026-12-01T18:00:00.000Z', '2026-12-02T01:00:00.000Z')], NOW).rows;
        expect(row.left).toBe(0);
        expect(row.width).toBeCloseTo((2 / 31) * 100, 6);
    });

    it('treats a due date before the start as no dates', () => {
        expect(timelineOf([epic('Backwards', '2026-12-10', '2026-12-01')], NOW).unscheduled).toHaveLength(1);
    });
});

describe('zoom', () => {
    it('marks every Monday of the same whole months at week zoom', () => {
        const chart = timelineOf([epic('A', '2026-12-05', '2026-12-10')], NOW, 'week');
        expect(chart.ticks.map((tick) => toDateInput(tick.at))).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
        expect(chart.days).toBe(31);
        expect(chart.ticks[0].left).toBeCloseTo((6 / 31) * 100, 6);
    });

    it('draws a bounded number of lines when a mistyped year stretches the chart', () => {
        const epics = [epic('Typo', '0202-12-05', '2026-12-10')];
        expect(timelineOf(epics, NOW, 'week').ticks.length).toBeLessThanOrEqual(600);
        expect(timelineOf(epics, NOW, 'month').ticks.length).toBeLessThanOrEqual(600);
    });
});

describe('dragging a bar', () => {
    const dates = { start: Date.UTC(2026, 11, 10), due: Date.UTC(2026, 11, 14) };
    const days = (moved) => [toDateInput(moved.start), toDateInput(moved.due)];

    it('moves both dates, across a month too', () => {
        expect(days(shiftDates(dates, 'both', 20))).toEqual(['2026-12-30', '2027-01-03']);
        expect(days(shiftDates(dates, 'both', -10))).toEqual(['2026-11-30', '2026-12-04']);
    });

    it('changes only the date at the dragged end', () => {
        expect(days(shiftDates(dates, 'start', -3))).toEqual(['2026-12-07', '2026-12-14']);
        expect(days(shiftDates(dates, 'end', 3))).toEqual(['2026-12-10', '2026-12-17']);
    });

    it('stops an end at the other end, so a bar is never shorter than its one day', () => {
        expect(days(shiftDates(dates, 'start', 30))).toEqual(['2026-12-14', '2026-12-14']);
        expect(days(shiftDates(dates, 'end', -30))).toEqual(['2026-12-10', '2026-12-10']);
    });

    it('places moved dates on the scale of the chart they were taken from', () => {
        const chart = timelineOf([epic('A', '2026-12-10', '2026-12-14')], NOW);
        expect(placeOf(chart.rows[0], chart)).toEqual({ left: chart.rows[0].left, width: chart.rows[0].width });
        expect(placeOf(shiftDates(chart.rows[0], 'both', -10), chart).left).toBeCloseTo((-1 / 31) * 100, 6);
    });
});

describe('the list or timeline choice', () => {
    const storage = (saved) => ({ value: saved, getItem() { return this.value; }, setItem(key, value) { this.value = value; } });

    it('starts on the list and remembers the timeline', () => {
        const store = storage(null);
        const prefs = readPrefs(store, 'k');
        expect(prefs.mode).toBe('list');
        writePrefs(store, 'k', { ...prefs, mode: 'timeline' });
        expect(readPrefs(store, 'k').mode).toBe('timeline');
    });

    it('opens on months and remembers the zoom', () => {
        const store = storage(JSON.stringify({ zoom: 'decade' }));
        const prefs = readPrefs(store, 'k');
        expect(prefs.zoom).toBe('month');
        writePrefs(store, 'k', { ...prefs, zoom: 'week' });
        expect(readPrefs(store, 'k').zoom).toBe('week');
    });

    it('falls back to the list for a value it does not know', () => {
        expect(readPrefs(storage(JSON.stringify({ mode: 'gantt' })), 'k').mode).toBe('list');
    });
});
