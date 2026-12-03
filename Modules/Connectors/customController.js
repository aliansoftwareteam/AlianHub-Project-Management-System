const { tenantOf, TenantError } = require('../../Config/tenant');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const { ROLE_GUEST, ROLE_OWNER, ROLE_ADMIN } = require('../../Config/roleTypes');
const { Notification_key: { CONNECTOR_CUSTOM_APP_REQUEST, CONNECTOR_CUSTOM_APP_DECIDED } } = require('../../Config/notificationKey');
const { recordAudit } = require('../Audit/recorder');
const store = require('../../Config/secrets');
const logger = require('../../Config/loggerConfig');
const { requestAddress } = require('../../utils/requestAddress');
const customFlag = require('./customFlag');
const custom = require('./customServers');
const customReview = require('./customReview');
const connection = require('./connection');
const apps = require('./apps');
const callbacks = require('./callbacks');
const connectPolicy = require('./connectPolicy');

/* The routes of a workspace's custom servers (task 096). Any member sees the servers and their own connection to
 * each; adding one takes the admin's "Add custom apps" setting (task 116), which may make the new server wait for an
 * admin's approval; changing, removing and reviewing one takes an owner or admin, or the person who added it while
 * they still may add apps (FR-52, FR-54). */

const refuse = (res, code, statusText, extra = {}) => res.status(code).send({ status: false, statusText, ...extra });

const KNOWN_ERRORS = ['ServerError', 'ReviewError'];

/* Only an error this module or the lifecycle made is sent; anything else is named by its type in the log, so a
 * server's answer or a credential never reaches a response or a log line. */
const failed = (res, error, what) => {
    if (error && KNOWN_ERRORS.includes(error.name)) return refuse(res, error.status, error.message, { code: error.code });
    if (error instanceof connection.ConnectionError) return refuse(res, error.status, error.message, error.code ? { code: error.code } : {});
    if (error instanceof apps.AppError) return refuse(res, error.statusCode, error.message, error.code ? { code: error.code } : {});
    if (error instanceof store.SecretsStoreError) return refuse(res, error.statusCode, error.message);
    logger.error(`ERROR in ${what}: ${(error && error.name) || 'Error'}`);
    // A hosted database at its collection limit refuses the first write of each kind; only an operator can free room.
    if (error && error.name === 'MongoServerError' && /cannot create a new collection/i.test(error.message)) {
        return refuse(res, 507, 'The database has reached its collection limit, so this could not be saved. Ask whoever runs the server to free space or raise the limit.', { code: 'database_full' });
    }
    return refuse(res, 500, 'Something went wrong.');
};

const personOrRefuse = async (req, res) => {
    let companyId;
    try {
        companyId = tenantOf(req);
    } catch (error) {
        if (!(error instanceof TenantError)) throw error;
        refuse(res, error.statusCode, error.message);
        return null;
    }
    if (req.apiToken) { refuse(res, 403, 'An API token cannot manage custom apps.'); return null; }
    const role = await getRoleType(companyId, req.uid);
    if (role === null || role === undefined || role === ROLE_GUEST) { refuse(res, 403, 'Only a member of this workspace can use custom apps.'); return null; }
    const userId = String(req.uid);
    const adds = (await connectPolicy.settingFor({ companyId, userId, provider: connectPolicy.ADD_CUSTOM, roleType: role })).setting;
    return {
        companyId, userId, manager: isPrivileged(role), actor: { id: userId, ip: requestAddress(req) },
        adds, addsApps: adds !== connectPolicy.SETTING.BLOCK,
    };
};

const handle = (what, statusText, run) => async (req, res) => {
    try {
        if (!customFlag.on()) return refuse(res, 404, 'Custom apps are switched off on this server.', { code: 'custom_off' });
        const who = await personOrRefuse(req, res);
        if (!who) return undefined;
        const data = await run(who, req, res);
        return data === undefined ? undefined : res.send({ status: true, statusText, data });
    } catch (error) {
        return failed(res, error, what);
    }
};

const mayManage = (who, row) => who.manager || (who.addsApps && String(row.addedBy) === who.userId);

const managedOrRefuse = (run) => async (who, req, res) => {
    const row = await custom.findRow(who.companyId, String((req.params || {}).id || ''));
    if (!row) { refuse(res, 404, 'There is no such custom app here.'); return undefined; }
    if (!mayManage(who, row)) { refuse(res, 403, 'Only an owner or admin, or the person who added this app, can change it or its tools.'); return undefined; }
    return run(who, row, req, res);
};

const viewOf = async (who, row) => {
    const provider = custom.providerOf(row._id);
    const manages = mayManage(who, row);
    return {
        serverId: String(row._id),
        provider,
        name: row.name,
        url: row.url,
        signIn: row.signIn,
        status: row.status,
        hosts: [...(row.hosts || [])],
        createdAt: row.createdAt || null,
        addedByMe: String(row.addedBy) === who.userId,
        awaitingApproval: Boolean(row.awaitingApproval),
        icon: row.icon || '',
        mayDecide: Boolean(row.awaitingApproval) && who.manager,
        mayManage: manages,
        ...(manages && row.signIn === custom.SIGN_IN.REGISTERED_APP ? { callback: callbacks.redirectUri(provider), hasApp: Boolean(row.clientId) } : {}),
        connection: await connection.describe(who.companyId, who.userId, provider),
        allowed: await require('./connectPolicy').stateFor({ companyId: who.companyId, userId: who.userId, provider }),
    };
};

exports.list = handle('list the custom apps', 'Custom apps fetched.', async (who) => {
    // With nothing to list and nothing to add, the screen shows no Custom apps card at all.
    if (!who.addsApps && !who.manager) return { servers: [], mayAdd: false, addsWithApproval: false };
    const servers = [];
    for (const row of await custom.rowsOf(who.companyId)) {
        custom.refreshIcon(who.companyId, row);
        // eslint-disable-next-line no-await-in-loop
        servers.push(await viewOf(who, row));
    }
    return { servers, mayAdd: who.addsApps, addsWithApproval: who.adds === connectPolicy.SETTING.APPROVAL };
});

exports.add = handle('add a custom app', 'Custom app added.', async (who, req, res) => {
    if (!who.addsApps) { refuse(res, 403, 'Your admin does not let you add custom apps.', { code: 'add_blocked' }); return undefined; }
    const body = req.body || {};
    const waits = who.adds === connectPolicy.SETTING.APPROVAL;
    const row = await custom.add({ companyId: who.companyId, actor: who.actor, name: body.name, url: body.url, awaitingApproval: waits });
    if (waits) await askAdmins(who, row);
    return { server: await viewOf(who, row) };
});

const notice = async (companyId, recipients, fields) => {
    if (!recipients.length) return;
    try {
        await require('../Inbox/helpers/workspaceNotice').sendNotice(String(companyId), recipients, { type: 'connectors', scope: 'connectors', ...fields });
    } catch (error) {
        logger.warn(`a custom app approval notice was not sent: ${(error && error.name) || 'Error'}`);
    }
};

const auditServer = (who, action, row, meta = {}) => recordAudit(String(who.companyId), {
    actorId: who.userId, ...(who.actor.ip ? { ip: String(who.actor.ip) } : {}),
    action, entityType: 'connector', entityId: custom.providerOf(row._id), entityName: String(row.name), meta,
});

/* The owners and admins hear of a server added with approval in their Inbox, where they approve or decline it. */
const askAdmins = async (who, row) => {
    const admins = ((await require('../../utils/mongo-handler/mongoQueries').MongoDbCrudOpration(who.companyId, {
        type: require('../../Config/schemaType').SCHEMA_TYPE.COMPANY_USERS, data: [{ roleType: { $in: [ROLE_OWNER, ROLE_ADMIN] }, ...require('../../Config/seatStatus').ACTIVE_SEAT }, { userId: 1 }],
    }, 'find')) || []).map((r) => String(r.userId)).filter(Boolean);
    auditServer(who, 'connector.server_approval_requested', row);
    await notice(who.companyId, [...new Set(admins)], {
        key: CONNECTOR_CUSTOM_APP_REQUEST, label: 'custom app request', from: who.userId,
        message: `A member added the custom app ${row.name}, which waits for an admin's approval.`,
        changeData: { serverId: String(row._id), name: String(row.name), url: String(row.url), email: await require('./connectPolicy').emailOf({ companyId: who.companyId, userId: who.userId }) },
    });
};

/* Only an owner or admin answers it; approved, the server is offered like any other, declined, it is removed. */
exports.decide = handle('decide a custom app', 'Custom app decided.', async (who, req, res) => {
    if (!who.manager) { refuse(res, 403, 'Only an owner or admin can approve or decline a custom app.', { code: 'not_manager' }); return undefined; }
    const decision = (req.body || {}).decision;
    if (!['approve', 'decline'].includes(decision)) { refuse(res, 400, 'A decision is approve or decline.', { code: 'bad_decision' }); return undefined; }
    const row = await custom.findRow(who.companyId, String((req.params || {}).id || ''));
    if (!row) { refuse(res, 404, 'There is no such custom app here.'); return undefined; }
    if (!row.awaitingApproval) { refuse(res, 409, 'This custom app was already approved or declined.', { code: 'request_decided' }); return undefined; }
    const status = decision === 'approve' ? 'approved' : 'declined';
    if (decision === 'approve') {
        await connectPolicy.approveFor({ companyId: who.companyId, userId: String(row.addedBy), provider: custom.providerOf(row._id), decidedBy: who.userId });
        await custom.approve({ companyId: who.companyId, row, actor: who.actor });
    } else await custom.remove({ companyId: who.companyId, row, actor: who.actor });
    auditServer(who, `connector.server_${status}`, row);
    await require('../Inbox/helpers/workspaceNotice').clearAnswered(who.companyId, {
        key: CONNECTOR_CUSTOM_APP_REQUEST, match: { 'changeData.serverId': String(row._id) }, answeredBy: who.userId, label: 'custom app request',
    });
    await notice(who.companyId, [String(row.addedBy)], {
        key: CONNECTOR_CUSTOM_APP_DECIDED, label: 'custom app decided', from: who.userId,
        message: status === 'approved' ? `An admin approved your custom app ${row.name}. You can connect it now.` : `An admin declined your custom app ${row.name}, so it was removed.`,
        changeData: { serverId: String(row._id), name: String(row.name), status },
    });
    return { serverId: String(row._id), status };
});

exports.update = handle('change a custom app', 'Custom app saved.', managedOrRefuse(async (who, row, req) => {
    const body = req.body || {};
    const saved = await custom.update({ companyId: who.companyId, row, actor: who.actor, name: body.name, clientId: body.clientId, clientSecret: body.clientSecret });
    return { server: await viewOf(who, saved || row) };
}));

exports.remove = handle('remove a custom app', 'Custom app removed.', managedOrRefuse((who, row) => custom.remove({ companyId: who.companyId, row, actor: who.actor })));

exports.tools = handle('list a custom app\'s tools', 'Tools fetched.', managedOrRefuse(async (who, row) => ({
    tools: await customReview.forReview({ companyId: who.companyId, row, reviewer: who.userId }),
})));

exports.reviewTool = handle('review a custom app\'s tool', 'Tool reviewed.', managedOrRefuse(async (who, row, req) => ({
    tool: await customReview.review({ companyId: who.companyId, row, reviewer: who.actor, tool: String((req.params || {}).tool || ''), body: req.body || {} }),
})));
