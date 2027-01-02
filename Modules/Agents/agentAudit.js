const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { normalizeAuditEntry } = require('../Audit/helpers/auditRules');
const logger = require('../../Config/loggerConfig');
const { isAgent, attribution } = require('./actor');
const { ACTOR_SERVICE } = require('./serviceIdentity');
const { traceIdNow } = require('../../Config/telemetry');
const chain = require('../Audit/chain');

const isService = (actor) => Boolean(actor && actor.kind === ACTOR_SERVICE);

// One audit log for people and agents (11b). Agent rows carry
// { actorType, agentId, runId, action, reason, params, cost, undo, viaAccount }
// in meta, and the row id is what an undo token points at — so unlike
// recordAudit this one waits for the write and returns the id.
//
// An action row is opened `pending` before the mutation and marked `applied`
// (with its undo descriptor) after it, so an action can never happen without
// a row: a failed open aborts the action, a failed mark fails its result.
// Under AUDIT_CHAIN, and on any row that carries a chain whatever the flag says, a
// mark is an appended row that references the action row; the finders below fold
// those rows back into the state they describe while the chain is on.

const ACTION_DONE = 'agent.action';
const ACTION_REFUSED = 'agent.action_refused';
const ACTION_UNDONE = 'agent.action_undone';
const PROPOSAL_DECIDED = 'agent.proposal_decided';
const AGENT_CREATED = 'agent.created';
const AGENT_DELETED = 'agent.deleted';
const RUN_REVERTED = 'agent.run_reverted';
const REVISION_PROMOTED = 'agent.revision_promoted';
const REVISION_ROLLED_BACK = 'agent.revision_rolled_back';
const PROJECT_POLICY_CHANGED = 'agent.project_policy_changed';
const WORKSPACE_POLICY_CHANGED = 'agent.workspace_policy_changed';
const MASTER_RULES_CHANGED = 'agent.master_rules_changed';
const BUDGET_CHANGED = 'agent.budget_changed';
const ROLE_PLAYBOOK_CHANGED = 'agent.role_playbook_changed';
const STANDING_APPROVAL_MADE = 'agent.standing_approval_made';
const STANDING_APPROVAL_ENDED = 'agent.standing_approval_ended';
const APPROVAL_REQUESTED = 'agent.approval_requested';
const APPROVAL_DECIDED = 'agent.approval_decided';

const clip = (v, n = 2000) => {
    try { const s = JSON.stringify(v); return s.length > n ? JSON.parse(s.slice(0, n - 1) + '"') : v; } catch (e) { return String(v).slice(0, n); }
};

const safeParams = (params) => {
    const p = { ...(params || {}) };
    delete p.__proposal;
    return clip(p);
};

const STATE = Object.freeze({ PENDING: 'pending', APPLIED: 'applied', FAILED: 'failed' });

/* The taint marker of the run behind the action (Agents/taint.js); absent on a clean run. */
const taintMeta = (taint) => (taint && taint.tainted ? { tainted: true, taintSources: Array.isArray(taint.taintSources) ? taint.taintSources : [] } : {});
const AUDIT_UNAVAILABLE = 'audit_unavailable';
const AUDIT_UNMARKED = 'audit_unmarked';

class AuditUnavailableError extends Error {
    constructor(detail) {
        super(`${AUDIT_UNAVAILABLE}: the action was not performed because its audit row could not be written (${detail})`);
        this.name = 'AuditUnavailableError'; this.reason = AUDIT_UNAVAILABLE; this.status = 503;
    }
}

class AuditUnmarkedError extends Error {
    constructor(auditId, detail, state = STATE.APPLIED) {
        super(`${AUDIT_UNMARKED}: the action ran but its audit row ${auditId} could not be marked ${state} (${detail})`);
        this.name = 'AuditUnmarkedError'; this.reason = AUDIT_UNMARKED; this.status = 500; this.auditId = auditId;
    }
}

const write = async (companyId, entry) => {
    const meta = entry.meta || {};
    const n = normalizeAuditEntry({ ...entry, meta: { ...meta, traceId: meta.traceId || traceIdNow() || null } });
    if (!n.valid) throw new Error(n.reason || 'invalid audit entry');
    if (!companyId) throw new Error('companyId is required');
    const saved = await chain.saveAuditRow(companyId, n.entry);
    if (!saved || !saved._id) throw new Error('no row id returned');
    return String(saved._id);
};

const writeQuietly = async (companyId, entry) => {
    try { return await write(companyId, entry); } catch (e) {
        logger.error(`agent audit write failed: ${e.message}`);
        return null;
    }
};

const rowFilter = (auditId) => (/^[0-9a-fA-F]{24}$/.test(String(auditId)) ? { _id: new mongoose.Types.ObjectId(String(auditId)) } : null);

const unchained = (filter) => ({ ...filter, chain: { $exists: false } });

const setRow = async (companyId, auditId, $set) => {
    const filter = rowFilter(auditId);
    if (!filter) throw new Error(`invalid audit id ${auditId}`);
    if (chain.isOn()) {
        await chain.amend(companyId, auditId, $set);
        return;
    }
    const r = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AUDIT_LOGS, data: [unchained(filter), { $set }] }, 'updateOne');
    if (r && (r.matchedCount > 0 || r.modifiedCount > 0)) return;
    await chain.amend(companyId, auditId, $set);
};

const baseMeta = (actor) => {
    const a = attribution(actor);
    return {
        actorType: a.actorType,
        agentId: actor.agentId || null,
        agentName: actor.agentName || null,
        runId: actor.runId || null,
        ...(actor.computerId ? { computerId: String(actor.computerId) } : {}),
        viaAccount: isAgent(actor) ? actor.viaAccount : null,
        tokenId: actor.tokenId || null,
        onBehalfOf: (isAgent(actor) || isService(actor)) && actor.userId ? actor.userId : null,
        ...(a.clientId ? { clientId: a.clientId, grantId: a.grantId, delegatedBy: a.delegatedBy } : {}),
        ...(isService(actor) ? { service: actor.service } : {}),
        ...(actor.traceId ? { traceId: actor.traceId } : {}),
    };
};

/* Opens the row for an allowed agent call before anything is mutated. Throws
 * AuditUnavailableError, and the caller must not act. */
const openAction = async (companyId, actor, { action, reason, params, cost, entityType, entityId, entityName, ip, idempotencyKey, taint, standing }) => {
    const a = attribution(actor);
    try {
        return await write(companyId, {
            actorId: a.actorId, actorName: a.label, ip,
            action: ACTION_DONE,
            entityType: entityType || 'task', entityId: entityId ? String(entityId) : '', entityName: entityName || '',
            meta: { ...baseMeta(actor), action, reason: reason || '', params: safeParams(params), cost: cost || null,
                    state: STATE.PENDING, undo: null, undoable: false, undoneAt: null, undoneBy: null,
                    ...(idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : {}), ...taintMeta(taint),
                    ...(standing ? { standingApproval: { id: String(standing.id), madeBy: String(standing.madeBy) } } : {}) },
        });
    } catch (e) {
        logger.error(`agent audit: ${AUDIT_UNAVAILABLE} for ${action}: ${e.message}`);
        throw new AuditUnavailableError(e.message);
    }
};

/* `undo` is the inverse-action descriptor executed by undo.js. Throws
 * AuditUnmarkedError after logging: the mutation happened and the row needs reconciling. */
const applyAction = async (companyId, auditId, { undo, entityType, entityId, entityName } = {}) => {
    const $set = { 'meta.state': STATE.APPLIED, 'meta.undo': undo || null, 'meta.undoable': Boolean(undo), 'meta.settledAt': new Date() };
    if (entityType) $set.entityType = entityType;
    if (entityId) $set.entityId = String(entityId);
    if (entityName) $set.entityName = entityName;
    try { await setRow(companyId, auditId, $set); } catch (e) {
        logger.error(`agent audit: ${AUDIT_UNMARKED} — row ${auditId} is still pending after the action ran, reconcile it: ${e.message}`);
        throw new AuditUnmarkedError(auditId, e.message);
    }
};

/* The action threw before changing anything; the row records that and stays out of undo. */
const failAction = async (companyId, auditId, detail) => {
    try { await setRow(companyId, auditId, { 'meta.state': STATE.FAILED, 'meta.failed': String(detail || '').slice(0, 500), 'meta.undoable': false, 'meta.settledAt': new Date() }); } catch (e) {
        logger.error(`agent audit: row ${auditId} could not be marked failed: ${e.message}`);
    }
};

const recordAction = async (companyId, actor, entry) => {
    const auditId = await openAction(companyId, actor, entry);
    await applyAction(companyId, auditId, entry);
    return auditId;
};

/* A refused call — logged with what was attempted and why, and nothing ran. */
const recordRefusal = async (companyId, actor, { action, reason, params, entityType, entityId, path, ip, taint }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: ACTION_REFUSED,
        entityType: entityType || 'task', entityId: entityId ? String(entityId) : '',
        meta: { ...baseMeta(actor), action, reason, params: safeParams(params), path: path || null, ran: false, ...taintMeta(taint) },
    });
};

const recordUndo = async (companyId, actor, { originalId, action, entityType, entityId, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: ACTION_UNDONE,
        entityType: entityType || 'task', entityId: entityId ? String(entityId) : '',
        meta: { ...baseMeta(actor), action, originalAuditId: String(originalId) },
    });
};

const recordProposalDecision = async (companyId, actor, { proposalId, decision, agentName, runId, changes, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: PROPOSAL_DECIDED,
        entityType: 'agent_proposal', entityId: String(proposalId),
        meta: { ...baseMeta(actor), decision, agentName: agentName || null, runId: runId || null, changes: clip(changes || []) },
    });
};

const recordAgentCreated = async (companyId, actor, { agentId, agentName, madeBy, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: AGENT_CREATED,
        entityType: 'agent', entityId: String(agentId), entityName: agentName || '',
        meta: { ...baseMeta(actor), agentId: String(agentId), agentName: agentName || null, ...(madeBy ? { madeBy } : {}) },
    });
};

const recordAgentDeleted = async (companyId, actor, { agentId, agentName, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: AGENT_DELETED,
        entityType: 'agent', entityId: String(agentId), entityName: agentName || '',
        meta: { ...baseMeta(actor), agentId: String(agentId), agentName: agentName || null },
    });
};

const recordRunReverted = async (companyId, actor, { runId, agentId, agentName, reverted, failed, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: RUN_REVERTED,
        entityType: 'agent_run', entityId: String(runId), entityName: agentName || '',
        meta: { ...baseMeta(actor), runId: String(runId), agentId: agentId || null, agentName: agentName || null, reverted, failed: clip(failed || []) },
    });
};

/* A request for an owner or admin to approve an agent, an edit of one or a skill, and the answer to it. */
const recordApproval = async (companyId, actor, { decision, entityType, entityId, name, n, reason, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: decision ? APPROVAL_DECIDED : APPROVAL_REQUESTED,
        entityType, entityId: String(entityId), entityName: name || '',
        meta: { ...baseMeta(actor), ...(decision ? { decision } : {}), ...(n ? { revision: Number(n) } : {}), ...(reason ? { reason } : {}) },
    });
};

/* One row per pointer move: which revision was live before, which is live now,
 * and what moved it (a settings save, a promote, a rollback). */
const recordRevisionChange = async (companyId, actor, { kind, agentId, agentName, from, to, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: kind === 'rollback' ? REVISION_ROLLED_BACK : REVISION_PROMOTED,
        entityType: 'agent', entityId: String(agentId), entityName: agentName || '',
        meta: { ...baseMeta(actor), agentId: String(agentId), agentName: agentName || null, kind: kind || 'promote', from: from == null ? null : Number(from), to: Number(to) },
    });
};

const recordProjectPolicyChange = async (companyId, actor, { projectId, projectName, from, to, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: PROJECT_POLICY_CHANGED,
        entityType: 'project', entityId: String(projectId), entityName: projectName || '',
        meta: { ...baseMeta(actor), from, to },
    });
};

const recordWorkspacePolicyChange = async (companyId, actor, { from, to, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: WORKSPACE_POLICY_CHANGED,
        entityType: 'company', entityId: String(companyId),
        meta: { ...baseMeta(actor), from, to },
    });
};

const recordMasterRulesChange = async (companyId, actor, { from, to, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: MASTER_RULES_CHANGED,
        entityType: 'company', entityId: String(companyId),
        meta: { ...baseMeta(actor), from, to },
    });
};

const recordBudgetChange = async (companyId, actor, { from, to, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: BUDGET_CHANGED,
        entityType: 'company', entityId: String(companyId),
        meta: { ...baseMeta(actor), from, to },
    });
};

const recordRolePlaybookChange = async (companyId, actor, { role, restored, from, to, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip,
        action: ROLE_PLAYBOOK_CHANGED,
        entityType: 'role', entityId: `${role.blueprint}/${role.slug}`, entityName: role.name,
        meta: { ...baseMeta(actor), restored: Boolean(restored), from: clip(from), to: clip(to) },
    });
};

const recordStandingApproval = async (companyId, actor, { ended = false, row, because, ip }) => {
    const a = attribution(actor);
    return writeQuietly(companyId, {
        actorId: a.actorId, actorName: a.label, ip: ip || '',
        action: ended ? STANDING_APPROVAL_ENDED : STANDING_APPROVAL_MADE,
        entityType: 'project', entityId: String(row.projectId),
        meta: {
            ...baseMeta(actor), standingApprovalId: String(row._id), action: row.action, agentName: row.agentName || null,
            connection: row.oauthGrantId ? { oauthClientId: row.oauthClientId, oauthGrantId: row.oauthGrantId } : { tokenId: row.tokenId },
            onBehalfOf: row.requestedBy, madeBy: row.madeBy, expiresAt: row.expiresAt, ...(ended ? { because } : {}),
        },
    });
};

const markUndone = async (companyId, auditId, byActorId) => {
    const filter = rowFilter(auditId);
    if (!filter) return;
    const $set = { 'meta.undoneAt': new Date(), 'meta.undoneBy': String(byActorId || '') };
    const appendUndone = async () => {
        try { await chain.amend(companyId, auditId, $set); } catch (e) {
            if (e.notFound && !chain.isOn()) return;
            logger.error(`agent audit: ${AUDIT_UNMARKED} — row ${auditId} was undone but could not be marked undone, reconcile it: ${e.message}`);
            throw new AuditUnmarkedError(auditId, e.message, 'undone');
        }
    };
    if (chain.isOn()) return appendUndone();
    const r = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AUDIT_LOGS,
        data: [unchained(filter), { $set }],
    }, 'updateOne').catch((e) => { logger.error(`markUndone: ${e.message}`); throw e; });
    if (!r || r.matchedCount > 0 || r.modifiedCount > 0) return undefined;
    return appendUndone();
};

/* An undo row for it, or an undone mark on the row as it reads now, means its inverse already ran. */
const undoneBefore = async (companyId, row) => {
    const current = await findById(companyId, row._id);
    if (current && current.meta && current.meta.undoneAt) return true;
    return Boolean(await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AUDIT_LOGS, data: [{ action: ACTION_UNDONE, 'meta.originalAuditId': String(row._id) }, { _id: 1 }] }, 'findOne'));
};

const canRecordChange = (companyId, row) => chain.canRecordChange(companyId, row);

/* The unique partial index on meta.idempotencyKey makes this the one row for an
 * action key; its state says whether the effect already happened. */
const findByIdempotencyKey = async (companyId, idempotencyKey) => chain.foldOne(companyId, await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.AUDIT_LOGS, data: [{ 'meta.idempotencyKey': String(idempotencyKey) }],
}, 'findOne'));

const findById = async (companyId, auditId) => {
    const filter = rowFilter(auditId);
    if (!filter) return null;
    return chain.foldOne(companyId, await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AUDIT_LOGS, data: [filter] }, 'findOne'));
};

module.exports = {
    ACTION_DONE, ACTION_REFUSED, ACTION_UNDONE, PROPOSAL_DECIDED, AGENT_CREATED, AGENT_DELETED, RUN_REVERTED, REVISION_PROMOTED, REVISION_ROLLED_BACK, PROJECT_POLICY_CHANGED, WORKSPACE_POLICY_CHANGED, MASTER_RULES_CHANGED, BUDGET_CHANGED, STANDING_APPROVAL_MADE, STANDING_APPROVAL_ENDED, APPROVAL_REQUESTED, APPROVAL_DECIDED, STATE, AUDIT_UNAVAILABLE, AUDIT_UNMARKED,
    AuditUnavailableError, AuditUnmarkedError,
    openAction, applyAction, failAction, recordAction, recordRefusal, recordUndo, recordProposalDecision, recordAgentCreated, recordAgentDeleted, recordRunReverted, recordRevisionChange, recordApproval, recordProjectPolicyChange, recordWorkspacePolicyChange, recordMasterRulesChange, recordBudgetChange, recordRolePlaybookChange, recordStandingApproval, markUndone, findById, findByIdempotencyKey,
    undoneBefore, canRecordChange,
};
