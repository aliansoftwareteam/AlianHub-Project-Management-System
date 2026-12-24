const { nextSprintName, normaliseCadence, deriveState, STATE_CLOSED } = require('../scrumRules');
const { isSprint, timeOf } = require('./planningRules');

const MAX_NAME_TRIES = 100;

/* The next sprint after the last one that has dates, named after it. `startDate` is the first moment free of the running
 * and planned sprints, or null when they leave today free: a sprint completed early gives back the rest of its days. Which
 * day that is, and the project's weekday, only the reader's calendar can say. `lists` are the ones the person can see, so
 * a suggestion never tells of a private sprint. */
const suggestedSprint = (lists, cadence, now = new Date()) => {
    const sprints = lists.filter(isSprint);
    const last = sprints.slice().sort((a, b) => (timeOf(b.endDate) ?? -Infinity) - (timeOf(a.endDate) ?? -Infinity) || String(b._id).localeCompare(String(a._id)))[0];
    const taken = new Set(lists.map((list) => String(list.name || '').trim().toLowerCase()));
    let name = nextSprintName(last && last.name);
    for (let tries = 0; taken.has(name.toLowerCase()) && tries < MAX_NAME_TRIES; tries += 1) name = nextSprintName(name);
    const ends = Math.max(...sprints.filter((sprint) => deriveState(sprint) !== STATE_CLOSED).map((sprint) => timeOf(sprint.endDate) ?? -Infinity));
    const rule = normaliseCadence(cadence);
    return { name, startDate: ends > now.getTime() ? new Date(ends + 1) : null, lengthDays: rule.lengthDays, startWeekday: rule.startWeekday };
};

module.exports = { suggestedSprint };
