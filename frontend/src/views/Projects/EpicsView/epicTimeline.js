/* CommonJS so tests/epic-timeline.test.js can require it directly. */
const DAY = 86400000;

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

/* Where each epic sits on a chart of whole months that always holds today. A due date is a whole day, so a bar
 * runs to the end of it. Epics without both dates are kept apart, in the order they came. */
const timelineOf = (epics, now = Date.now()) => {
    const rows = [];
    const unscheduled = [];
    (epics || []).forEach((epic) => {
        const start = dayOf(epic.startDate);
        const due = dayOf(epic.dueDate);
        if (start === null || due === null || due < start) unscheduled.push(epic);
        else rows.push({ epic, start, end: due + DAY });
    });
    if (!rows.length) return { rows: [], unscheduled, months: [], today: null };

    const today = dayOf(now);
    const from = monthStart(Math.min(today, ...rows.map((row) => row.start)));
    const to = nextMonth(Math.max(today, ...rows.map((row) => row.end - DAY)));
    const at = (ms) => ((ms - from) / (to - from)) * 100;

    const months = [];
    for (let month = from; month < to; month = nextMonth(month)) months.push({ at: month, left: at(month) });

    return {
        rows: rows.map(({ epic, start, end }) => ({ epic, left: at(start), width: at(end) - at(start) })),
        unscheduled,
        months,
        today: at(today),
    };
};

module.exports = { timelineOf };
