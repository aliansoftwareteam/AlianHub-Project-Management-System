const { DateTime } = require('luxon');
const { isClosedTask } = require('../Tasks/helpers/taskSignals');

const MAX_DAYS = 365;
const RATE_WINDOW = 14;
const STATUS_KEY = 'Task_Status';
const EPIC_KEY = 'Task_Epic';

const dayIn = (zone, value) => (value ? DateTime.fromJSDate(new Date(value)).setZone(zone).toISODate() : null);
const plusDays = (zone, day, n) => DateTime.fromISO(day, { zone }).plus({ days: n }).toISODate();
const daysBetween = (zone, from, to) => Math.round(DateTime.fromISO(to, { zone }).diff(DateTime.fromISO(from, { zone }), 'days').days);
const createdOf = (task) => {
    if (task.createdAt) return new Date(task.createdAt);
    const id = String(task._id || '');
    return /^[0-9a-f]{24}$/i.test(id) ? new Date(parseInt(id.slice(0, 8), 16) * 1000) : null;
};
/* An epic's start and due are calendar days, stored as the UTC midnight of that day (parseEpicDates). */
const calendarDay = (value) => {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};
const later = (a, b) => (!a ? b : !b ? a : (a > b ? a : b));

const latestByTask = (history) => {
    const latest = { [STATUS_KEY]: new Map(), [EPIC_KEY]: new Map() };
    (history || []).forEach((row) => {
        const byTask = latest[row && row.Key];
        if (!byTask || !row.createdAt) return;
        const key = String(row.TaskId);
        const at = new Date(row.createdAt);
        if (!byTask.has(key) || at > byTask.get(key)) byTask.set(key, at);
    });
    return latest;
};

/* Past membership cannot be rebuilt from `Task_Epic` lines (they carry names), so scope is the tasks in the epic now,
 * each counted from the later of its creation and its latest move into an epic (D-11). */
const taskDays = (tasks, history, zone) => {
    const latest = latestByTask(history);
    return (tasks || []).map((task) => {
        const id = String(task._id);
        const scopeDay = dayIn(zone, later(createdOf(task), latest[EPIC_KEY].get(id) || null));
        const closedAt = isClosedTask(task) ? (latest[STATUS_KEY].get(id) || task.updatedAt || createdOf(task)) : null;
        const doneDay = closedAt ? later(dayIn(zone, closedAt), scopeDay) : null;
        return { scopeDay, doneDay, points: Number(task.points) > 0 ? Number(task.points) : 0 };
    }).filter((task) => task.scopeDay);
};

const rangeOf = ({ epic, rows, zone, today }) => {
    const earliest = rows.reduce((min, row) => (!min || row.scopeDay < min ? row.scopeDay : min), null);
    let from = calendarDay(epic.startDate) || earliest || dayIn(zone, epic.createdAt) || today;
    if (from > today) from = today;
    const due = calendarDay(epic.dueDate);
    let to = due && due > today ? due : today;
    // Past days are cut first, then the far future, so today always stays in the range.
    if (daysBetween(zone, from, to) + 1 > MAX_DAYS) {
        const oldest = plusDays(zone, today, -(MAX_DAYS - 1));
        if (from < oldest) from = oldest;
        const latest = plusDays(zone, from, MAX_DAYS - 1);
        if (to > latest) to = latest;
    }
    return { from, to, due };
};

/* `days` stops at today: later days, up to the due date, are left for the chart's forecast line. */
const buildReport = ({ epic, tasks, history, zone, now = new Date() }) => {
    const today = dayIn(zone, now);
    const rows = taskDays(tasks, history, zone);
    const { from, to, due } = rangeOf({ epic: epic || {}, rows, zone, today });
    const days = [];
    const span = daysBetween(zone, from, to);
    for (let i = 0; i <= span; i += 1) {
        const day = plusDays(zone, from, i);
        if (day > today) {
            days.push({ day, scope: null, done: null, remaining: null, scopePoints: null, donePoints: null });
            continue;
        }
        let scope = 0;
        let done = 0;
        let scopePoints = 0;
        let donePoints = 0;
        rows.forEach((row) => {
            if (row.scopeDay > day) return;
            scope += 1;
            scopePoints += row.points;
            if (row.doneDay && row.doneDay <= day) {
                done += 1;
                donePoints += row.points;
            }
        });
        days.push({ day, scope, done, remaining: scope - done, scopePoints, donePoints });
    }
    const windowStart = plusDays(zone, today, -(RATE_WINDOW - 1));
    const closedLately = rows.filter((row) => row.doneDay && row.doneDay >= windowStart && row.doneDay <= today).length;
    const rate = closedLately / RATE_WINDOW;
    const remaining = rows.filter((row) => !row.doneDay).length;
    const forecast = rate > 0 && remaining > 0 ? plusDays(zone, today, Math.ceil(remaining / rate)) : null;
    return { from, to, today, due, days, rate, remaining, forecast, hasPoints: rows.some((row) => row.points > 0) };
};

const emptyReport = ({ epic, zone, now = new Date() }) => ({ ...buildReport({ epic, tasks: [], history: [], zone, now }), days: [] });

module.exports = { buildReport, emptyReport, MAX_DAYS, RATE_WINDOW, HISTORY_KEYS: [STATUS_KEY, EPIC_KEY] };
