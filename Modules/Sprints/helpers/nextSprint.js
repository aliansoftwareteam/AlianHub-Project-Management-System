const { nextSprintName, computeWindow, normaliseCadence } = require('../scrumRules');
const { isSprint, timeOf } = require('./planningRules');

const MAX_NAME_TRIES = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

/* Counted from the moment the last sprint ends, never from the server's own midnight: that end is midnight where the
 * people are, so a server in another time zone would suggest a day that belongs to the last sprint. */
const windowAfter = (ends, rule) => {
    const first = ends + 1;
    const shift = rule.startWeekday === null ? 0 : (rule.startWeekday - new Date(first).getDay() + 7) % 7;
    const starts = first + shift * DAY_MS;
    return { startDate: new Date(starts), endDate: new Date(starts + rule.lengthDays * DAY_MS - 1) };
};

/* The next sprint after the last one that has dates, named after it. `lists` are the ones the person can see, so a
 * suggestion never tells of a private sprint. */
const suggestedSprint = (lists, cadence, now = new Date()) => {
    const last = lists.filter(isSprint).sort((a, b) => (timeOf(b.endDate) ?? -Infinity) - (timeOf(a.endDate) ?? -Infinity) || String(b._id).localeCompare(String(a._id)))[0];
    const taken = new Set(lists.map((list) => String(list.name || '').trim().toLowerCase()));
    let name = nextSprintName(last && last.name);
    for (let tries = 0; taken.has(name.toLowerCase()) && tries < MAX_NAME_TRIES; tries += 1) name = nextSprintName(name);
    const ends = last ? timeOf(last.endDate) : null;
    const rule = normaliseCadence(cadence);
    const window = ends !== null && ends > now.getTime() ? windowAfter(ends, rule) : computeWindow(rule, now);
    return { name, startDate: window.startDate, endDate: window.endDate, lengthDays: rule.lengthDays };
};

module.exports = { suggestedSprint };
