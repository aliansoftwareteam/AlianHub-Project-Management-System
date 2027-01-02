const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { isExpired, hasScope } = require('../ApiTokens/helpers/apiTokenRules');
const { RUN_PASS_KIND, isRunPass, withReachOf } = require('../Agents/runPasses');
const registry = require('../Agents/registry');
const { holderMayInEach } = require('./propose');
const visibility = require('./visibility');
const manageFlag = require('./manageFlag');
const manageTools = require('./manageTools');
const workTools = require('./workTools');
const goalTokens = require('../Goals/goalTokens');
const { ACTION: NEW_PROJECT } = require('../Agents/projectCreate');
const { ACTION: PROJECT_COPY } = require('../Agents/projectDuplicate');
const dashboards = require('../Agents/dashboardRequests');
const planWork = require('../Agents/planWork');
const timesheetWeek = require('../Agents/timesheetWeek');
const connectorWrites = require('../Connectors/writes');
const { WRITE_SCOPE: CONNECTOR_WRITE_SCOPE, READ_SCOPE: CONNECTOR_READ_SCOPE } = require('./connectorTools');

// An approved MCP proposal runs as the token's person, not as the approver, so
// approval re-asks everything the original call was asked and adds the
// approver's own standing: the approver can neither widen the change nor lend
// it rights the token has since lost.

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const GATE_OWNER_ADMIN = 'owner_admin';

const refused = (error, status = 403) => ({ error, status });

/* The action of a change, and those its plan runs for its automations and first tasks, each held to what a call of its own is held to. */
const PLAN = 'project.setup';
const NEW_PAGE = 'page.create';
const actionsOf = (change) => [change.action, ...(change.action === PLAN ? planWork.actionsIn(change.params) : [])];

/* A new project sits in no project yet, and a dashboard or a timesheet week in none at all: like a goal each is the workspace's, which a
 * token kept to some projects is refused. So is a copy of a project, which also needs the project it is copied from to be one that can be opened. */
const WORKSPACE_WIDE = Object.freeze([NEW_PROJECT, PROJECT_COPY, dashboards.ACTION, timesheetWeek.SUBMIT]);
const targetOf = (params = {}, action = '') => {
    const target = WORKSPACE_WIDE.includes(action) ? { ...goalTokens.WRITE_TARGET } : {};
    if (action === PROJECT_COPY) target.projectId = String(params.sourceProjectId || '');
    if (params.taskId) target.taskId = String(params.taskId);
    if (params.relatedTaskId) target.relatedTaskId = String(params.relatedTaskId);
    if (params.projectId) target.projectId = String(params.projectId);
    if (params.projectId && params.sprintId) target.sprintId = String(params.sprintId);
    if (params.listProjectId && params.sprintId) Object.assign(target, { projectId: String(params.listProjectId), sprintId: String(params.sprintId) });
    if (params.pageId) target.pageId = String(params.pageId);
    if (params.goalId) Object.assign(target, goalTokens.WRITE_TARGET);
    if (action === NEW_PAGE) {
        if (params.parentPageId) target.pageId = String(params.parentPageId);
        if (!params.projectId) Object.assign(target, goalTokens.WRITE_TARGET);
    }
    return target;
};

const reachable = async (companyId, who, target) => {
    try {
        await visibility.assertWritable(companyId, await visibility.forCaller({ companyId, ...who }), target);
        return true;
    } catch (error) {
        if (!error.notVisible) throw error;
        return false;
    }
};

const liveToken = async (companyId, tokenId) => {
    if (!OBJECT_ID.test(String(tokenId || ''))) return null;
    const token = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.API_TOKENS, data: [{ _id: new mongoose.Types.ObjectId(String(tokenId)), active: true }],
    }, 'findOne');
    return token && !isExpired(token) ? token : null;
};

/* A job's pass is taken back when its run ends, yet what the job asked for still waits for the person's answer: the
 * pass that filed it counts, however old, while its agent is still there, and reaches what that agent may reach now. */
const filerToken = async (companyId, tokenId) => {
    const live = await liveToken(companyId, tokenId);
    if ((live && !isRunPass(live)) || !OBJECT_ID.test(String(tokenId || ''))) return live;
    const pass = live || await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.API_TOKENS, data: [{ _id: new mongoose.Types.ObjectId(String(tokenId)), kind: RUN_PASS_KIND }],
    }, 'findOne');
    if (!pass || !pass.runId || !pass.agentId) return null;
    const agent = await require('../Agents/runs').getAgent(companyId, pass.agentId);
    return agent ? withReachOf(pass, agent) : null;
};

const tokenFiler = async (companyId, p, changes) => {
    const token = await filerToken(companyId, p.tokenId);
    if (!token) return refused('The token that filed this proposal has been revoked, deleted or has expired.');
    if (String(token.userId || '') !== String(p.requestedBy || '')) return refused('The token that filed this proposal belongs to someone else now.');
    if (!hasScope(token, 'write')) return refused('The token that filed this proposal no longer has the write scope.');
    if (connectorWrites.hasWrite(changes) && !require('./scopes').grantedScopes(token).includes(CONNECTOR_WRITE_SCOPE)) {
        return refused(`The token that filed this proposal no longer has the ${CONNECTOR_WRITE_SCOPE} scope.`);
    }
    const lacking = changes.flatMap(actionsOf).map((action) => manageTools.grantOfAction(action)).filter(Boolean).some((grant) => !manageFlag.holdsGrant(token, grant));
    if (lacking) return refused('The token that filed this proposal does not hold the grant this change needs.');
    return { tokenLists: [p.tokenProjectIds, token.projectIds].filter((l) => Array.isArray(l) && l.length).map((l) => l.map(String)) };
};

/* An outside client filed it under a person's grant. The grant is asked what a call under it would be asked
 * now, and every change must be one its manage grant still covers: an outside client files nothing else. */
const grantFiler = async (companyId, p, changes) => {
    const held = await require('./oauthAuth').standingOfGrant({ companyId, grantId: p.oauthGrantId, clientId: p.oauthClientId, userId: p.requestedBy });
    if (!held) return refused('The connection that filed this proposal has been revoked, has expired, or its app is no longer approved in this workspace.');
    const connectorGrant = (action, change) => {
        if (connectorWrites.isWrite(action)) return CONNECTOR_WRITE_SCOPE;
        return connectorWrites.isApprovedRead(action, change) ? CONNECTOR_READ_SCOPE : '';
    };
    const grantOf = (action, change) => manageTools.grantOfAction(action) || workTools.filedUnder(action) || connectorGrant(action, change);
    const covered = changes.every((change) => actionsOf(change).every((action) => { const grant = grantOf(action, change); return Boolean(grant) && held.includes(grant); }));
    if (!covered) return refused('The connection that filed this proposal no longer holds the grant this change needs.');
    return { tokenLists: [] };
};

const LACKS = Object.freeze({ STANDING: 'standing', RIGHT: 'right', SIGHT: 'sight' });

/* The changes only the person they were asked for approves, each with why anyone else may not. */
const REQUESTER_ALONE = Object.freeze({ [dashboards.ACTION]: dashboards.approverRefusal, [timesheetWeek.SUBMIT]: timesheetWeek.approverRefusal });
const approvedByRequesterAlone = (change) => Boolean(change) && Object.hasOwn(REQUESTER_ALONE, change.action);

/* What the approver themselves is asked of one change of a proposal filed over MCP: null when they may approve it;
 * otherwise { error, lacks }. The approval below and the lists (Agents/approverRights) both ask it here, so a row
 * is offered as open exactly when its approval would be taken. */
const approverRefusal = async (companyId, userId, proposal, change) => {
    const params = change.params || {};
    const notTheirs = approvedByRequesterAlone(change) ? REQUESTER_ALONE[change.action](userId, proposal.requestedBy) : '';
    if (notTheirs) return { error: notTheirs, lacks: LACKS.STANDING };
    const notOwner = connectorWrites.approverRefusal(userId, proposal, [change]);
    if (notOwner) return { error: notOwner, lacks: LACKS.STANDING };
    const own = await holderMayInEach(companyId, { kind: 'human', userId: String(userId) }, change.action, params);
    if (!own.allowed) return { error: `The approver may not make this change: ${own.reason}`, lacks: LACKS.RIGHT };
    // A connector write reaches the owner's own account at another app, nothing in this workspace.
    if (connectorWrites.isGated(change)) return null;
    if (!(await reachable(companyId, { userId: String(userId), projectIds: [] }, targetOf(params, change.action)))) {
        return { error: 'The approver cannot open what this change touches.', lacks: LACKS.SIGHT };
    }
    return null;
};

/* null when a person may approve this MCP proposal as filed; otherwise { error, status }. `kept` are its changes
 * with the parts of a plan the person left out taken out (Agents/planChoice.js), which is all an approver may change. */
const refusalFor = async (companyId, p, { decider, isPrivileged, edited, changes: kept }) => {
    if (Array.isArray(edited) && edited.length) return refused('A proposal from an MCP call is approved or declined as filed; it cannot be edited.', 409);
    const changes = Array.isArray(kept) ? kept : (Array.isArray(p.changes) ? p.changes : []);
    const gated = changes.some((c) => { const a = registry.get(c.action); return a && a.gate === GATE_OWNER_ADMIN; });
    if ((gated || p.gate === GATE_OWNER_ADMIN) && !isPrivileged) return refused('This proposal needs an Owner or Admin.');

    const filer = p.oauthGrantId ? await grantFiler(companyId, p, changes) : await tokenFiler(companyId, p, changes);
    if (filer.error) return filer;
    const { tokenLists } = filer;

    for (const c of changes) {
        // eslint-disable-next-line no-await-in-loop
        const notApprovers = await approverRefusal(companyId, decider.userId, p, c);
        if (notApprovers) return refused(notApprovers.error);
        if (connectorWrites.isGated(c)) continue;
        const target = targetOf(c.params, c.action);
        // eslint-disable-next-line no-await-in-loop
        if (!(await reachable(companyId, { userId: p.requestedBy, projectIds: [] }, target))) return refused('The person behind the token (the requester) can no longer open what this change touches.');
        for (const list of tokenLists) {
            // eslint-disable-next-line no-await-in-loop
            if (!(await reachable(companyId, { userId: p.requestedBy, projectIds: list }, target))) return refused('What this change touches is outside the token\'s project list.');
        }
    }
    return null;
};

module.exports = { LACKS, refusalFor, approverRefusal, approvedByRequesterAlone, targetOf, reachable, liveToken, filerToken };
