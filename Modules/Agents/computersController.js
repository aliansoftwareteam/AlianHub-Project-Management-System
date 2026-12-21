const { tenantOf } = require('../../Config/tenant');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const logger = require('../../Config/loggerConfig');
const computers = require('./computers');

const fail = (res, statusText, code) => res.status(code || 400).send({ status: false, statusText, message: statusText });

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

const answer = (res, out, statusText) => (out.error ? fail(res, out.error, out.status) : res.send({ status: true, statusText, data: out }));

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
