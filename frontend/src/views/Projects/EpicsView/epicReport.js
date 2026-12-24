const at = (day) => new Date(`${day}T00:00:00`).getTime();

export const UNIT_TASKS = 'tasks';
export const UNIT_POINTS = 'points';

const pick = (row, unit, field) => (unit === UNIT_POINTS ? row[`${field}Points`] : row[field]);

export function lastReached(report) {
    const reached = (report?.days || []).filter((row) => row.scope !== null);
    return reached[reached.length - 1] || null;
}

/* Remaining, scope and done per reached day, and a straight line from today's remaining to zero on the forecast day. */
export function reportSeries(report, unit = UNIT_TASKS) {
    const reached = (report?.days || []).filter((row) => row.scope !== null);
    const line = (field) => reached.map((row) => ({ x: at(row.day), y: field === 'remaining' ? pick(row, unit, 'scope') - pick(row, unit, 'done') : pick(row, unit, field) }));
    const last = reached[reached.length - 1];
    const forecast = report?.forecast && last && unit === UNIT_TASKS
        ? [{ x: at(last.day), y: last.remaining }, { x: at(report.forecast), y: 0 }]
        : [];
    return { remaining: line('remaining'), scope: line('scope'), done: line('done'), forecast };
}

export function chartEnd(report) {
    const ends = [report?.to, report?.forecast].filter(Boolean).sort();
    return ends.length ? at(ends[ends.length - 1]) : null;
}

export const dayTime = at;

/* Whole days from the due date to the forecast, when the forecast is later. */
export function dueGapDays(report) {
    if (!report?.due || !report?.forecast || report.forecast <= report.due) return 0;
    return Math.round((at(report.forecast) - at(report.due)) / 86400000);
}

export function forecastNote(report) {
    if (!report || !(report.days || []).length) return null;
    if (report.remaining === 0) return { key: 'Epics.report_all_done' };
    if (!report.forecast) return { key: 'Epics.report_no_forecast' };
    return { key: 'Epics.report_at_pace', day: report.forecast };
}

export function dayWords(day, locale, today) {
    const date = new Date(`${day}T00:00:00`);
    const sameYear = !today || String(today).slice(0, 4) === String(day).slice(0, 4);
    return date.toLocaleDateString(locale || undefined, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
}
