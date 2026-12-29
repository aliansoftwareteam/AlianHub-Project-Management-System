export const CUSTOM = 0;
export const DURATIONS = [
    { days: 7, label: 'Scrum.one_week' },
    { days: 14, label: 'Scrum.two_weeks' },
    { days: 21, label: 'Scrum.three_weeks' },
    { days: 28, label: 'Scrum.four_weeks' },
    { days: CUSTOM, label: 'Scrum.custom' },
];

const DAY_MS = 86400000;

// <input type="date"> speaks YYYY-MM-DD in the viewer's own calendar, which is
// what a sprint box means. Going through toISOString() would shift the day for
// anyone east or west of UTC.
export const toInputDate = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const fromInputDate = (value, endOfDay) => {
    if (!value) return null;
    const [y, m, d] = String(value).split('-').map(Number);
    if (!y || !m || !d) return null;
    return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d, 0, 0, 0, 0);
};

export const addDays = (value, days) => {
    const d = new Date(value);
    d.setDate(d.getDate() + days);
    return d;
};

const midnight = (value) => new Date(value).setHours(0, 0, 0, 0);

/* Whole calendar days from today to the day `end` falls on: 0 on that day, negative after it. */
export const calendarDaysLeft = (end, now = Date.now()) => Math.round((midnight(end) - midnight(now)) / DAY_MS);

/* The first day a sprint may start: `from`, or today, or the next `weekday` (0 is Sunday) when the project has one. A
 * `from` inside a day, set in another time zone, leaves only the day after it free. */
export const firstDay = (from, weekday = null) => {
    const at = from ? new Date(from) : new Date();
    const day = from && midnight(at) !== at.getTime() ? addDays(at, 1) : at;
    return weekday === null ? day : addDays(day, (weekday - day.getDay() + 7) % 7);
};

/* The preset that covers both dates, or CUSTOM. */
export const presetFor = (startDate, endDate, whenUnreadable = 7) => {
    const from = fromInputDate(startDate);
    const to = fromInputDate(endDate);
    if (!from || !to) return whenUnreadable;
    const span = Math.round((to - from) / DAY_MS) + 1;
    return DURATIONS.some((option) => option.days === span) ? span : CUSTOM;
};

/* The locale key of what is wrong with the two dates, or ''. */
export const dateProblem = (startDate, endDate) => {
    if (!startDate || !endDate) return 'Scrum.need_both_dates';
    const from = fromInputDate(startDate);
    const to = fromInputDate(endDate, true);
    if (!from || !to) return 'Scrum.dates_unreadable';
    return to.getTime() <= from.getTime() ? 'Scrum.end_after_start' : '';
};
