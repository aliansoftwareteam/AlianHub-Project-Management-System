const DAY = 86400000;
const formatters = new Map();
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function formatterFor(timeZone) {
    if (!formatters.has(timeZone)) {
        let formatter;
        try {
            formatter = new Intl.DateTimeFormat('en-US', {
                timeZone, hourCycle: 'h23', weekday: 'short',
                year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
            });
        } catch {
            throw new Error(`Unknown time zone "${timeZone}". Use an IANA name such as UTC or Europe/Berlin.`);
        }
        formatters.set(timeZone, formatter);
    }
    return formatters.get(timeZone);
}

const assertTimeZone = (timeZone) => { formatterFor(timeZone); return timeZone; };

function wallClock(ms, timeZone) {
    const parts = {};
    formatterFor(timeZone).formatToParts(new Date(ms)).forEach((part) => { parts[part.type] = part.value; });
    return {
        year: Number(parts.year),
        month: Number(parts.month),
        day: Number(parts.day),
        hour: Number(parts.hour) % 24,
        minute: Number(parts.minute),
        second: Number(parts.second),
        weekday: WEEKDAYS[parts.weekday],
    };
}

function offsetMinutes(ms, timeZone) {
    const w = wallClock(ms, timeZone);
    const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
    return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/* A wall time that falls in a DST gap lands just after it; one that repeats in the overlap takes the first instant. */
function wallToInstant({ year, month, day, hour = 0, minute = 0, second = 0 }, timeZone) {
    const guess = Date.UTC(year, month - 1, day, hour, minute, second);
    const before = guess - offsetMinutes(guess - DAY, timeZone) * 60000;
    const after = guess - offsetMinutes(guess + DAY, timeZone) * 60000;
    const matches = (ms) => {
        const w = wallClock(ms, timeZone);
        return w.year === year && w.month === month && w.day === day && w.hour === hour && w.minute === minute && w.second === second;
    };
    const valid = [before, after].filter(matches);
    return valid.length ? Math.min(...valid) : before;
}

const pad = (n, size = 2) => String(n).padStart(size, '0');

function formatOffset(minutes) {
    const sign = minutes < 0 ? '-' : '+';
    const abs = Math.abs(minutes);
    return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const formatWall = (w) => `${w.year}-${pad(w.month)}-${pad(w.day)} ${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}`;

module.exports = { assertTimeZone, wallClock, offsetMinutes, wallToInstant, formatOffset, formatWall, pad };
