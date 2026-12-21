/* CommonJS so tests/epic-timeline.test.js can require it directly. */
const DAY = 86400000;
const MONDAY = 4 * DAY;
const MAX_TICKS = 600;
const PX_PER_DAY = Object.freeze({ week: 20, month: 3 });

const dayOf = (value) => {
    const at = value ? new Date(value).getTime() : NaN;
    return Number.isNaN(at) ? null : Math.floor(at / DAY) * DAY;
};

const monthStart = (ms) => {
    const date = new Date(ms);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
};
const nextMonth = (ms) => {
    const date = new Date(ms);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
};
const firstMonday = (ms) => MONDAY + Math.ceil((ms - MONDAY) / (7 * DAY)) * 7 * DAY;

const ticksOf = (from, to, zoom) => {
    const ticks = [];
    if (zoom === 'week') for (let week = firstMonday(from); week < to; week += 7 * DAY) ticks.push(week);
    else for (let month = from; month < to; month = nextMonth(month)) ticks.push(month);
    // A mistyped year stretches the chart over centuries; drawing every line of it would freeze the tab.
    const step = Math.ceil(ticks.length / MAX_TICKS);
    return step > 1 ? ticks.filter((_, index) => index % step === 0) : ticks;
};

/* A bar on a chart that starts at `from` and is `days` long, in percent. */
const placeOf = ({ start, due }, { from, days }) => ({
    left: ((start - from) / (days * DAY)) * 100,
    width: ((due + DAY - start) / (days * DAY)) * 100,
});

/* The dates after moving a whole bar, or one end of it, by whole days. An end stops at the other end's day. */
const shiftDates = ({ start, due }, edge, days) => {
    const by = days * DAY;
    if (edge === 'start') return { start: Math.min(start + by, due), due };
    if (edge === 'end') return { start, due: Math.max(due + by, start) };
    return { start: start + by, due: due + by };
};

const toDateInput = (ms) => new Date(ms).toISOString().slice(0, 10);

const NEW_EPIC_DAYS = 13;
const SORT_STEP = 1000;

/* An epic made on the timeline would otherwise land in the "No dates" tray, out of sight (D-9).
 * `localNow` is the person's own clock shifted to UTC, as the chart reads it. */
const newEpicDates = (localNow) => {
    const today = dayOf(localNow);
    return { startDate: toDateInput(today), dueDate: toDateInput(today + NEW_EPIC_DAYS * DAY) };
};

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/* The sortIndex of an epic put between two rows of the manual order; undefined puts it on top as usual. */
const sortIndexBetween = (before, after) => {
    const above = before && before.sortIndex;
    const below = after && after.sortIndex;
    if (isNumber(above) && isNumber(below)) return (above + below) / 2;
    if (isNumber(above) && !after) return above + SORT_STEP;
    if (isNumber(below) && !before) return below - SORT_STEP;
    return undefined;
};

/* Where each epic sits on a chart of whole months that always holds today. A due date is a whole day, so a bar
 * runs to the end of it. Epics without both dates are kept apart, in the order they came. */
const timelineOf = (epics, now = Date.now(), zoom = 'month') => {
    const rows = [];
    const unscheduled = [];
    (epics || []).forEach((epic) => {
        const start = dayOf(epic.startDate);
        const due = dayOf(epic.dueDate);
        if (start === null || due === null || due < start) unscheduled.push(epic);
        else rows.push({ epic, start, due });
    });
    if (!rows.length) return { rows: [], unscheduled, ticks: [], today: null };

    const today = dayOf(now);
    const from = monthStart(Math.min(today, ...rows.map((row) => row.start)));
    const to = nextMonth(Math.max(today, ...rows.map((row) => row.due)));
    const scale = { from, days: (to - from) / DAY };
    const at = (ms) => ((ms - from) / (to - from)) * 100;

    return {
        ...scale,
        rows: rows.map((row) => ({ ...row, ...placeOf(row, scale) })),
        unscheduled,
        ticks: ticksOf(from, to, zoom).map((ms) => ({ at: ms, left: at(ms) })),
        today: at(today),
    };
};

module.exports = { DAY, PX_PER_DAY, timelineOf, placeOf, shiftDates, toDateInput, newEpicDates, sortIndexBetween };
