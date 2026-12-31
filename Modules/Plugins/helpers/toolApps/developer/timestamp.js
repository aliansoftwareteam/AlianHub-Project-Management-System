const { assertTimeZone, wallClock, offsetMinutes, wallToInstant, formatOffset, formatWall } = require('./zone');

const MAX_MS = 8.64e15;
const WALL = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

function unitOf(digits) {
    if (digits > 16) return { unit: 'nanoseconds', toMs: (n) => n / 1e6 };
    if (digits > 13) return { unit: 'microseconds', toMs: (n) => n / 1e3 };
    if (digits > 10) return { unit: 'milliseconds', toMs: (n) => n };
    return { unit: 'seconds', toMs: (n) => n * 1000 };
}

/* Numbers pick their unit by digit count; a date without an offset is read as wall time in timeZone. */
function parseTimestamp(input, { timeZone = 'UTC' } = {}) {
    const raw = String(input === undefined || input === null ? '' : input).trim();
    if (!raw) throw new Error('Enter a Unix timestamp or a date.');
    let ms;
    let unit = 'date';
    if (/^-?\d+(\.\d+)?$/.test(raw)) {
        const found = unitOf(raw.replace(/^-/, '').split('.')[0].length);
        ms = Math.round(found.toMs(Number(raw)));
        unit = found.unit;
    } else {
        const wall = WALL.exec(raw);
        if (wall) {
            assertTimeZone(timeZone);
            const [, year, month, day, hour = 0, minute = 0, second = 0] = wall.map((part) => (part === undefined ? undefined : Number(part)));
            ms = wallToInstant({ year, month, day, hour, minute, second }, timeZone);
        } else {
            ms = Date.parse(raw);
        }
    }
    if (!Number.isFinite(ms)) throw new Error(`"${raw.slice(0, 60)}" is not a timestamp or a date this tool can read.`);
    if (Math.abs(ms) > MAX_MS) throw new Error('That timestamp is outside the range a date can hold.');
    return { ms, unit };
}

function describeTimestamp(ms, timeZone = 'UTC') {
    assertTimeZone(timeZone);
    const wall = wallClock(ms, timeZone);
    return {
        unixSeconds: Math.floor(ms / 1000),
        unixMillis: ms,
        iso: new Date(ms).toISOString(),
        timeZone,
        local: formatWall(wall),
        offset: formatOffset(offsetMinutes(ms, timeZone)),
        weekday: wall.weekday,
    };
}

module.exports = { parseTimestamp, describeTimestamp };
