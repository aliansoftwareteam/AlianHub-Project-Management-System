const { tenantOf } = require('../../Config/tenant');
const logger = require('../../Config/loggerConfig');
const computerTalk = require('./computerTalk');
const computerQuestions = require('./computerQuestions');
const computerApps = require('./computerApps');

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
        return fail(res, 'Something went wrong.', 500);
    }
};

const answer = (res, out, statusText) => {
    if (!out.error) return res.send({ status: true, statusText, data: out });
    return fail(res, out.error, out.status, out.code ? { code: out.code } : {});
};

/* POST /api/v2/agents/runs/:id/talk  body: { from, agentId?, text, computerId? } */
exports.postTalk = handle('postTalk', async (req, res, companyId) => {
    const { from, agentId, text, computerId } = req.body || {};
    return answer(res, await computerTalk.post(companyId, { ownerId: req.uid, runId: req.params.id, from, agentId, text, computerId, sessionId: req.sessionId }), 'Turn kept.');
});

/* GET /api/v2/agents/runs/:id/talk — the run's owner alone. */
exports.getTalk = handle('getTalk', async (req, res, companyId) => answer(res, await computerTalk.list(companyId, { ownerId: req.uid, runId: req.params.id }), 'Talk fetched.'));

/* GET /api/v2/agents/questions?computerId= */
exports.listQuestions = handle('listQuestions', async (req, res, companyId) => answer(res, await computerQuestions.openOnComputer(companyId, { userId: req.uid, computerId: (req.query || {}).computerId }), 'Questions fetched.'));

/* POST /api/v2/agents/proposals/:id/change  body: { words } */
exports.changeProposal = handle('changeProposal', async (req, res, companyId) => {
    const out = await computerQuestions.change(companyId, { userId: req.uid, proposalId: req.params.id, words: (req.body || {}).words, ip: req.ip || '' });
    return answer(res, out, out && out.queued ? 'A new job on your computer will make the change. Its new version comes as a new question.' : 'Sent back to the agent. Its new version comes as a new question.');
});

/* GET /api/v2/agents/apps */
exports.listApps = handle('listApps', async (req, res, companyId) => answer(res, await computerApps.list(companyId, { userId: req.uid }), 'Apps fetched.'));

/* The agent's new ticks, saved by PUT /api/v2/agents/:id itself, so every rule of an agent edit holds. */
const saveThroughAgentEdit = (req, agentId) => async (connectors) => {
    const edit = Object.create(req);
    edit.params = { id: String(agentId) };
    edit.body = { connectors };
    const shim = { code: 200, body: null };
    shim.status = (code) => { shim.code = code; return shim; };
    shim.send = (body) => { shim.body = body; return shim; };
    shim.json = shim.send;
    await require('./controller').updateAgent(edit, shim);
    const body = shim.body || {};
    if (!body.status) return { error: body.statusText || 'The agent could not be updated.', status: shim.code >= 400 ? shim.code : 400, ...(body.code ? { code: body.code } : {}) };
    return { agent: body.data, pendingRevision: body.pendingRevision || null, statusText: body.statusText };
};

/* PUT /api/v2/agents/:agentId/apps/:appKey  body: { on, reads? } — the agent's owner only. */
exports.switchApp = handle('switchApp', async (req, res, companyId) => {
    const body = req.body || {};
    const out = await computerApps.setApp(companyId, {
        userId: req.uid, agentId: req.params.agentId, appKey: String(req.params.appKey || ''), on: body.on, reads: body.reads === undefined ? false : body.reads, save: saveThroughAgentEdit(req, req.params.agentId),
    });
    if (out.error) return answer(res, out);
    const { statusText, ...data } = out;
    return answer(res, data, statusText || 'Agent updated.');
});

/* POST /api/v2/agents/lessons  body: { projectId, text, agentId?, teamId? } */
exports.createLesson = handle('createLesson', async (req, res, companyId) => {
    const { projectId, text, agentId, teamId } = req.body || {};
    return answer(res, await require('./lessons').create(companyId, { userId: String(req.uid), projectId: String(projectId || ''), text, agentId, teamId }), 'Lesson saved. The next job in this project follows it.');
});

/* GET /api/v2/agents/lessons?projectId= */
exports.listLessons = handle('listLessons', async (req, res, companyId) => answer(res, await require('./lessons').list(companyId, { userId: String(req.uid), projectId: String((req.query || {}).projectId || '') }), 'Lessons fetched.'));

/* DELETE /api/v2/agents/lessons/:id */
exports.deleteLesson = handle('deleteLesson', async (req, res, companyId) => answer(res, await require('./lessons').remove(companyId, { userId: String(req.uid), id: req.params.id }), 'Lesson deleted. The next job does not get it.'));

/* GET /api/v2/agents/days?days=7 */
exports.listDays = handle('listDays', async (req, res, companyId) => {
    const { callerOf, readScopeOf } = require('./access');
    const readScope = await readScopeOf(companyId, await callerOf(req, companyId));
    return answer(res, await require('./computerResults').lastDays(companyId, { userId: String(req.uid), days: (req.query || {}).days, readScope }), 'Days fetched.');
});
