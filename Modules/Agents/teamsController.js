const { tenantOf } = require('../../Config/tenant');
const logger = require('../../Config/loggerConfig');
const teams = require('./teams');
const computerRuns = require('./computerRuns');

const fail = (res, statusText, code, extra = {}) => res.status(code || 400).send({ status: false, statusText, message: statusText, ...extra });

const REFUSAL_EXTRAS = ['code', 'agentId', 'key', 'made'];

const handle = (name, body) => async (req, res) => {
    let companyId;
    try {
        companyId = tenantOf(req);
    } catch (error) {
        return fail(res, error.message, error.statusCode || 403);
    }
    try {
        return await body(req, res, companyId);
    } catch (e) {
        logger.error(`${name}: ${e.message}`);
        return fail(res, 'The team could not be read or saved.', 500);
    }
};

const answer = (res, out, statusText) => {
    if (!out.error) return res.send({ status: true, statusText, data: out });
    return fail(res, out.error, out.status, Object.fromEntries(REFUSAL_EXTRAS.filter((key) => out[key] !== undefined).map((key) => [key, out[key]])));
};

/* GET /api/v2/agents/teams — the caller's own teams. */
exports.listTeams = handle('listTeams', async (req, res, companyId) => answer(res, await teams.list(companyId, { ownerId: req.uid }), 'Teams fetched.'));

/* POST /api/v2/agents/teams/draft  body: { words } — a suggestion only; nothing is saved. */
exports.draftTeam = handle('draftTeam', async (req, res, companyId) => answer(res, await teams.draft(companyId, { ownerId: req.uid, words: (req.body || {}).words }), 'Team suggested. Nothing is saved until you save the team.'));

/* GET /api/v2/agents/teams/ready-made — AlianHub's roles by kind of company and team, to start a team from. */
exports.readyMadeTeams = handle('readyMadeTeams', async (req, res, companyId) => answer(res, await teams.readyMade(companyId, { ownerId: req.uid }), 'Ready-made teams fetched.'));

/* POST /api/v2/agents/teams  body: { name, leadId, helperIds, folderName?, newAgents?: [{ key, name, description?, role? }] } */
exports.createTeam = handle('createTeam', async (req, res, companyId) => {
    const out = await teams.create(companyId, { req, ownerId: req.uid, body: req.body || {} });
    return answer(res, out, out.team && out.team.waitingForAdmin ? 'Team saved. It waits for an Owner or an Admin to approve its new agents.' : 'Team saved.');
});

/* PUT /api/v2/agents/teams/:id  body: any of { name, leadId, helperIds, folderName, newAgents } */
exports.updateTeam = handle('updateTeam', async (req, res, companyId) => answer(res, await teams.update(companyId, { req, ownerId: req.uid, teamId: req.params.id, body: req.body || {} }), 'Team saved.'));

/* DELETE /api/v2/agents/teams/:id */
exports.removeTeam = handle('removeTeam', async (req, res, companyId) => answer(res, await teams.remove(companyId, { ownerId: req.uid, teamId: req.params.id }), 'Team removed.'));

/* POST /api/v2/agents/teams/:id/jobs  body: { text, taskId? } — one run of the lead, for the owner's PC. */
exports.teamJob = handle('teamJob', async (req, res, companyId) => {
    const { text, taskId } = req.body || {};
    const out = await teams.startJob(companyId, { ownerId: req.uid, teamId: req.params.id, text, taskId });
    if (out.error) return answer(res, out);
    const run = await computerRuns.viewOf(companyId, out.run);
    return answer(res, { run, deduplicated: Boolean(out.deduplicated) }, out.deduplicated ? 'This job is already waiting.' : 'Job queued. It starts on your computer.');
});
