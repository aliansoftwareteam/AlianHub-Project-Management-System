/* What a sprint row holds about its team's hours: those a lead set for each person, and the figures kept when it started.
 * GET /api/v2/sprints/capacity and the sprint report decide who may see them; every other answer leaves them out. */
const TEAM_HOURS = ['capacity', 'commitment.capacity'];
const WITHOUT_TEAM_HOURS = Object.fromEntries(TEAM_HOURS.map((field) => [field, 0]));

const withoutTeamHours = (sprint) => {
    if (!sprint) return sprint;
    const row = { ...(typeof sprint.toObject === 'function' ? sprint.toObject() : sprint) };
    delete row.capacity;
    if (row.commitment) {
        row.commitment = { ...row.commitment };
        delete row.commitment.capacity;
    }
    return row;
};

module.exports = { TEAM_HOURS, WITHOUT_TEAM_HOURS, withoutTeamHours };
