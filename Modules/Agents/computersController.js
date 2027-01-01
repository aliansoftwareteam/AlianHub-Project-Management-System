const { tenantOf } = require('../../Config/tenant');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const logger = require('../../Config/loggerConfig');
const computers = require('./computers');
const computerRuns = require('./computerRuns');
const computerAgents = require('./computerAgents');

const fail = (res, statusText, code, extra = {}) => res.status(code || 400).send({ status: false, statusText, message: statusText, ...extra });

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
        return fail(res, 'The computer could not be updated.', 500);
    }
};

const answer = (res, out, statusText) => {
    if (!out.error) return res.send({ status: true, statusText, ...(out.code ? { code: out.code } : {}), data: out });
    return fail(res, out.error, out.status, { ...(out.takenBy !== undefined ? { takenBy: out.takenBy } : {}), ...(out.code ? { code: out.code } : {}) });
};

/* POST /api/v2/agents/computers  body: { installId, name, appVersion } */
exports.registerComputer = handle('registerComputer', async (req, res, companyId) => {
    const { installId, name, appVersion } = req.body || {};
    const out = await computers.register(companyId, { ownerId: req.uid, installId, name, appVersion, sessionId: req.sessionId });
    return answer(res, out, out.created ? 'Computer added.' : 'Computer found again.');
});

/* GET /api/v2/agents/computers — the caller's own PCs. */
exports.listComputers = handle('listComputers', async (req, res, companyId) => {
    const now = new Date();
    return res.send({ status: true, statusText: 'Computers fetched.', data: { computers: await computers.list(companyId, { ownerId: req.uid, now }), serverTime: now } });
});

/* POST /api/v2/agents/computers/:id/alive  body: { appVersion } */
exports.computerAlive = handle('computerAlive', async (req, res, companyId) => {
    const out = await computers.alive(companyId, { ownerId: req.uid, id: req.params.id, appVersion: (req.body || {}).appVersion, sessionId: req.sessionId });
    return answer(res, out, 'Sign of life noted.');
});

/* DELETE /api/v2/agents/computers/:id — the owner, or a workspace owner or admin. */
exports.removeComputer = handle('removeComputer', async (req, res, companyId) => {
    const caller = { uid: String(req.uid || ''), privileged: isPrivileged(await getRoleType(companyId, String(req.uid || ''))) };
    const out = await computers.remove(companyId, { id: req.params.id, caller });
    return answer(res, out, 'Computer removed.');
});

/* PATCH /api/v2/agents/computers/:id  body: { name } */
exports.renameComputer = handle('renameComputer', async (req, res, companyId) => {
    const out = await computers.rename(companyId, { ownerId: req.uid, id: req.params.id, name: (req.body || {}).name });
    return answer(res, out, 'Computer renamed.');
});

/* GET /api/v2/agents/runs/waiting?computerId= */
exports.waitingRuns = handle('waitingRuns', async (req, res, companyId) => {
    const out = await computerRuns.waiting(companyId, { ownerId: req.uid, computerId: (req.query || {}).computerId });
    return answer(res, out, 'Runs fetched.');
});

/* POST /api/v2/agents/runs/:id/take  body: { computerId } */
exports.takeRun = handle('takeRun', async (req, res, companyId) => {
    const out = await computerRuns.take(companyId, { ownerId: req.uid, runId: req.params.id, computerId: (req.body || {}).computerId });
    return answer(res, out, out.taken ? 'Run taken.' : 'Run already taken by this computer.');
});

/* POST /api/v2/agents/runs/:id/passes  body: { computerId? } — the raw passes are in this answer only. */
exports.runPasses = handle('runPasses', async (req, res, companyId) => {
    res.set('Cache-Control', 'no-store');
    const out = await computerRuns.passes(companyId, { ownerId: req.uid, runId: req.params.id, computerId: (req.body || {}).computerId, sessionId: req.sessionId });
    return answer(res, out, 'Passes made.');
});

/* POST /api/v2/agents/runs/:id/state  body: { state, reason?, result?, resumeAt?, computerId? } */
exports.runState = handle('runState', async (req, res, companyId) => {
    const { state, reason, result, resumeAt, computerId } = req.body || {};
    const out = await computerRuns.setState(companyId, { ownerId: req.uid, runId: req.params.id, computerId, sessionId: req.sessionId, state, reason, result, resumeAt });
    return answer(res, out, 'Run updated.');
});

/* POST /api/v2/agents/:agentId/talks  body: { computerId, text } — a free helper's talk, already taken by this PC. */
exports.startTalk = handle('startTalk', async (req, res, companyId) => {
    const { computerId, text } = req.body || {};
    const out = await require('./computerFreeTalk').start(companyId, { ownerId: req.uid, agentId: req.params.agentId, computerId, text, ip: req.ip || '' });
    return answer(res, out, 'Talk started on this computer.');
});

/* GET /api/v2/agents/on-computer?computerId= — the agents this PC offers, each with this PC's switch. */
exports.agentsOnComputer = handle('agentsOnComputer', async (req, res, companyId) => {
    const pc = await computerRuns.ownComputer(companyId, req.uid, (req.query || {}).computerId);
    if (pc.error) return answer(res, pc);
    return answer(res, { agents: await computerAgents.list(companyId, { ownerId: req.uid, computer: pc.computer }) }, 'Agents fetched.');
});

/* PUT /api/v2/agents/computers/:id/agents/:agentId  body: { on } */
exports.switchAgent = handle('switchAgent', async (req, res, companyId) => {
    const pc = await computerRuns.ownComputer(companyId, req.uid, req.params.id);
    if (pc.error) return answer(res, pc);
    const out = await computerAgents.setSwitch(companyId, { ownerId: req.uid, computer: pc.computer, agentId: req.params.agentId, on: (req.body || {}).on });
    return answer(res, out, out.agent && out.agent.on ? 'Agent switched on for this computer.' : 'Agent switched off for this computer.');
});
