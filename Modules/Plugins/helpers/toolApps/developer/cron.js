const { assertTimeZone, wallClock, wallToInstant, pad } = require('./zone');

const MINUTE = 60000;
const DAY = 86400000;
const SEARCH_YEARS = 8;
const MAX_RUNS = 50;

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const FIELDS = [
    { key: 'minute', label: 'minute', min: 0, max: 59 },
    { key: 'hour', label: 'hour', min: 0, max: 23 },
    { key: 'dayOfMonth', label: 'day of month', min: 1, max: 31 },
    { key: 'month', label: 'month', min: 1, max: 12, names: MONTHS, base: 1 },
    { key: 'dayOfWeek', label: 'day of week', min: 0, max: 7, anyMax: 6, names: DAYS, base: 0 },
];

const MACROS = {
    '@yearly': '0 0 1 1 *',
    '@annually': '0 0 1 1 *',
    '@monthly': '0 0 1 * *',
    '@weekly': '0 0 * * 0',
    '@daily': '0 0 * * *',
    '@midnight': '0 0 * * *',
    '@hourly': '0 * * * *',
};

function parseValue(token, field) {
    const upper = token.toUpperCase();
    if (field.names && field.names.includes(upper)) return field.names.indexOf(upper) + field.base;
    if (!/^\d+$/.test(token)) throw new Error(`"${token}" is not a valid ${field.label}.`);
    const value = Number(token);
    if (value < field.min || value > field.max) throw new Error(`${field.label[0].toUpperCase()}${field.label.slice(1)} ${value} is out of range (${field.min}-${field.max}).`);
    return value;
}

function parseField(text, field) {
    const values = new Set();
    const parts = text.split(',').map((part) => {
        if (!part) throw new Error(`The ${field.label} field has an empty list item.`);
        const pieces = part.split('/');
        if (pieces.length > 2) throw new Error(`"${part}" has more than one step.`);
        const [rangeText, stepText] = pieces;
        let step = 1;
        if (stepText !== undefined) {
            if (!/^\d+$/.test(stepText) || Number(stepText) < 1) throw new Error(`"${stepText}" is not a valid step in the ${field.label} field.`);
            step = Number(stepText);
        }
        const any = rangeText === '*' || rangeText === '?';
        let from;
        let to;
        if (any) {
            from = field.min;
            to = field.anyMax ?? field.max;
        } else if (rangeText.includes('-')) {
            const [a, b, extra] = rangeText.split('-');
            if (extra !== undefined || !a || !b) throw new Error(`"${rangeText}" is not a valid range.`);
            from = parseValue(a, field);
            to = parseValue(b, field);
            if (from > to) throw new Error(`The range "${rangeText}" runs backwards.`);
        } else {
            from = parseValue(rangeText, field);
            to = stepText !== undefined ? (field.anyMax ?? field.max) : from;
        }
        for (let v = from; v <= to; v += step) values.add(field.key === 'dayOfWeek' ? v % 7 : v);
        return { from, to, step, any };
    });
    return {
        text,
        values: Array.from(values).sort((a, b) => a - b),
        any: parts.length === 1 && parts[0].any && parts[0].step === 1,
        restricted: !/^[*?]/.test(text),
        parts,
    };
}

function parseCron(expression) {
    const raw = String(expression === undefined || expression === null ? '' : expression).trim();
    if (!raw) throw new Error('Enter a cron expression, for example "*/15 9-17 * * 1-5".');
    const expanded = MACROS[raw.toLowerCase()] || raw;
    if (expanded.startsWith('@')) throw new Error(`"${raw}" is not a known shortcut. Use @yearly, @monthly, @weekly, @daily or @hourly.`);
    const tokens = expanded.split(/\s+/);
    if (tokens.length !== 5) throw new Error(`A cron expression has five fields (minute hour day-of-month month day-of-week); this one has ${tokens.length}.`);
    const fields = {};
    FIELDS.forEach((field, i) => { fields[field.key] = parseField(tokens[i], field); });
    return { expression: expanded, fields };
}

/* Vixie cron: when both day fields are restricted a day matching either runs; otherwise both must match. */
function dayMatches(fields, day, weekday) {
    const dom = fields.dayOfMonth;
    const dow = fields.dayOfWeek;
    const domHit = dom.values.includes(day);
    const dowHit = dow.values.includes(weekday);
    if (dom.restricted && dow.restricted) return domHit || dowHit;
    return domHit && dowHit;
}

function nextRuns(expression, { from = Date.now(), count = 5, timeZone = 'UTC' } = {}) {
    assertTimeZone(timeZone);
    const { fields } = parseCron(expression);
    const wanted = Math.max(1, Math.min(MAX_RUNS, Math.floor(Number(count)) || 5));
    const start = Math.floor(from / MINUTE) * MINUTE + MINUTE;
    const w = wallClock(start, timeZone);
    let v = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
    const limit = v + SEARCH_YEARS * 366 * DAY;
    const runs = [];
    let last = null;
    while (runs.length < wanted && v <= limit) {
        const d = new Date(v);
        const year = d.getUTCFullYear();
        const month = d.getUTCMonth() + 1;
        const day = d.getUTCDate();
        const hour = d.getUTCHours();
        const minute = d.getUTCMinutes();
        if (!fields.month.values.includes(month)) { v = Date.UTC(year, month, 1); continue; }
        if (!dayMatches(fields, day, d.getUTCDay())) { v = Date.UTC(year, month - 1, day + 1); continue; }
        if (!fields.hour.values.includes(hour)) { v = Date.UTC(year, month - 1, day, hour + 1); continue; }
        const nextMinute = fields.minute.values.find((m) => m >= minute);
        if (nextMinute === undefined) { v = Date.UTC(year, month - 1, day, hour + 1); continue; }
        if (nextMinute !== minute) { v = Date.UTC(year, month - 1, day, hour, nextMinute); continue; }
        const instant = wallToInstant({ year, month, day, hour, minute }, timeZone);
        if (instant >= start && instant !== last) {
            runs.push(new Date(instant).toISOString());
            last = instant;
        }
        v += MINUTE;
    }
    return runs;
}

const EN = {
    at_times: 'At {times}',
    every_minute: 'Every minute',
    every_n_minutes: 'Every {n} minutes',
    at_minutes: 'At minute {list}',
    minutes_range: 'Every minute from {from} through {to}',
    every_n_hours: 'every {n} hours',
    at_hours: 'past hour {list}',
    hours_range: 'from hour {from} through {to}',
    on_days: 'on day {list} of the month',
    every_n_days: 'every {n} days of the month',
    days_range: 'on days {from} through {to} of the month',
    in_months: 'in {list}',
    every_n_months: 'every {n} months',
    months_range: 'from {from} through {to}',
    on_weekdays: 'on {list}',
    every_n_weekdays: 'every {n} days of the week',
    weekdays_range: 'on {from} through {to}',
    either: '{a}, or {b}',
};
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const english = (key, params = {}) => EN[key].replace(/\{(\w+)\}/g, (_, name) => String(params[name]));

function shapeOf(field) {
    if (field.any) return { type: 'any' };
    if (field.parts.length === 1) {
        const part = field.parts[0];
        if (part.any && part.step > 1) return { type: 'step', step: part.step };
        if (!part.any && part.from !== part.to && part.step === 1) return { type: 'range', from: part.from, to: part.to };
    }
    return { type: 'list', values: field.values };
}

/* `t` renders each phrase so the page can pass its own translations; the agent tool uses the English default. */
function explainCron(expression, { t = english, monthName = (n) => EN_MONTHS[n - 1], weekdayName = (n) => EN_DAYS[n % 7] } = {}) {
    const { fields, expression: expanded } = parseCron(expression);
    const shapes = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, shapeOf(field)]));
    const list = (values, name = String) => values.map(name).join(', ');
    const pieces = [];

    const { minute, hour, dayOfMonth, month, dayOfWeek } = shapes;
    if (minute.type === 'list' && minute.values.length === 1 && hour.type === 'list') {
        pieces.push(t('at_times', { times: hour.values.map((h) => `${pad(h)}:${pad(minute.values[0])}`).join(', ') }));
    } else {
        if (minute.type === 'any') pieces.push(t('every_minute'));
        else if (minute.type === 'step') pieces.push(t('every_n_minutes', { n: minute.step }));
        else if (minute.type === 'range') pieces.push(t('minutes_range', { from: minute.from, to: minute.to }));
        else pieces.push(t('at_minutes', { list: list(minute.values) }));
        if (hour.type === 'step') pieces.push(t('every_n_hours', { n: hour.step }));
        else if (hour.type === 'range') pieces.push(t('hours_range', { from: hour.from, to: hour.to }));
        else if (hour.type === 'list') pieces.push(t('at_hours', { list: list(hour.values) }));
    }

    const domPiece = dayOfMonth.type === 'step' ? t('every_n_days', { n: dayOfMonth.step })
        : dayOfMonth.type === 'range' ? t('days_range', { from: dayOfMonth.from, to: dayOfMonth.to })
            : dayOfMonth.type === 'list' ? t('on_days', { list: list(dayOfMonth.values) }) : null;
    const dowPiece = dayOfWeek.type === 'step' ? t('every_n_weekdays', { n: dayOfWeek.step })
        : dayOfWeek.type === 'range' ? t('weekdays_range', { from: weekdayName(dayOfWeek.from), to: weekdayName(dayOfWeek.to) })
            : dayOfWeek.type === 'list' ? t('on_weekdays', { list: list(dayOfWeek.values, weekdayName) }) : null;
    if (domPiece && dowPiece && fields.dayOfMonth.restricted && fields.dayOfWeek.restricted) pieces.push(t('either', { a: domPiece, b: dowPiece }));
    else [domPiece, dowPiece].filter(Boolean).forEach((piece) => pieces.push(piece));

    if (month.type === 'step') pieces.push(t('every_n_months', { n: month.step }));
    else if (month.type === 'range') pieces.push(t('months_range', { from: monthName(month.from), to: monthName(month.to) }));
    else if (month.type === 'list') pieces.push(t('in_months', { list: list(month.values, monthName) }));

    return { expression: expanded, description: pieces.join(', '), fields: shapes };
}

module.exports = { parseCron, nextRuns, explainCron, MAX_RUNS, EN_PHRASES: EN };
