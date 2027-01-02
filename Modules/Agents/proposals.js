const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const socketEmitter = require('../../event/socketEventEmitter');
const registry = require('./registry');
const actions = require('./actions');
const undo = require('./undo');
const audit = require('./agentAudit');
const memory = require('./memory');
const findingMemory = require('./engine/findingMemory');
const persistence = require('../AICore/persistence');
const logger = require('../../Config/loggerConfig');
const access = require('./access');
const approverRights = require('./approverRights');
const taint = require('./taint');
const { externalClientActor, resolveActor } = require('./actor');
const aiFeedback = require('../AI/feedback');
const planFiling = require('./planFiling');
const planLocks = require('./planLocks');
const planShown = require('./planShown');
const planFollowUp = require('./planFollowUp');
const proposalText = require('./proposalText');
const connectorWrites = require('../Connectors/writes');
const agentConnectors = require('./agentConnectors');

// AI Inbox proposals (9b). A proposal says what, why and exactly which registry
// actions it would run. Approving applies them through perform() — so they are
// audited and undoable like any other agent action — and hands back an undo
// token that is honoured for 30 seconds.

// 'applying' is the claim a decider holds while the changes run, so a second
// approve or decline racing the first finds the proposal already taken. A claim
// nobody released is reaped to 'failed' (reapStuck) rather than re-applied.
const REAPED_PREFIX = 'applying for more than ';
const STATUS = Object.freeze({ PENDING: 'pending', APPLYING: 'applying', APPROVED: 'approved', EDITED: 'edited', DECLINED: 'declined', UNDONE: 'undone', FAILED: 'failed', SUPERSEDED: 'superseded' });
const STUCK_DEFAULT_MINUTES = 10;
const REAPER = Object.freeze({ kind: 'human', userId: 'system', personName: 'System' });
// 30s was a reflex window, not a review window: by the time a person opened the
// Inbox to look at what an agent did, it had closed. The audit row keeps the undo
// descriptor either way, so a longer window costs nothing.
const UNDO_WINDOW_MS = 15 * 60 * 1000;
const PRIMARY_AGE_MS = 24 * 60 * 60 * 1000;
const { GATE_OWNER_ADMIN } = access;
// The canned decline reasons the Inbox offers; only these can grow into a user preference.
const DECLINE_REASONS = Object.freeze(Object.keys(memory.DECLINE_REASON_TEXT));
const DECLINE_REASON_MAX = 200;
const REASON = Object.freeze({ RUN_MISSING: 'run_missing', CHOOSE_APP: 'choose_app' });
const oid = (id) => { try { return new mongoose.Types.ObjectId(String(id)); } catch (e) { return null; } };

const quietly = async (what, fn) => {
    try { return await fn(); } catch (e) { logger.error(`[agent-proposal] ${what}: ${e.message}`); return null; }
};

const runOf = (companyId, runId) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_RUNS, data: [{ _id: oid(runId) }] }, 'findOne');
const dropThread = (companyId, runId) => quietly(`drop thread ${runId}`, () => persistence.saverFor(companyId).deleteThread(String(runId)));

/* What the graph's remember node would have written, from what is in hand. */
const episodeFrom = (run, p, { decision, applied, reason }) => {
    const declined = decision === STATUS.DECLINED;
    const changes = Array.isArray(p.changes) ? p.changes : [];
    return {
        skill: run.skill || null, taskId: p.taskId || run.taskId || null, taskTitle: null,
        proposed: changes.length, acted: (run.actions || []).filter((a) => a && a.ok === true).length,
        approved: declined ? 0 : (applied || []).filter((a) => a.ok).length,
        declined: declined ? changes.length : 0, declinedReason: reason || null,
        reverted: false, spendUsd: Number((run.spend && run.spend.usd) || 0), at: new Date(),
    };
};

/* The run that filed the proposal continues from its checkpoint with the
 * decision. Only a run still waiting is resumed: a stopped or reaped run keeps
 * its status and its parked thread is dropped. When the resume itself fails
 * twice, the run is closed with an episode built here; a run from before the
 * graph, or one whose thread is gone, is closed directly as it always was. */
const settleRun = async (companyId, p, { decision, applied, reason, outcome }) => {
    if (!p.runId) return;
    const runs = require('./runs');
    const run = await quietly(`read run ${p.runId}`, () => runOf(companyId, p.runId));
    if (!run) return;
    if (run.status !== runs.STATUS.WAITING) { await dropThread(companyId, p.runId); return; }
    const resume = () => require('./engine/graph').resumeGraph({ companyId, runId: p.runId, resume: { decision, applied, reason } });
    let resumed;
    try {
        resumed = await resume();
    } catch (first) {
        logger.error(`[agent-proposal] resume run ${p.runId}: ${first.message}; retrying once`);
        try {
            resumed = await resume();
        } catch (second) {
            logger.error(`[agent-proposal] resume run ${p.runId} failed again: ${second.message}; closing the run directly`);
            const episode = episodeFrom(run, p, { decision, applied, reason });
            await runs.finish(companyId, p.runId, { status: runs.STATUS.DONE, outcome, episode, onlyIf: runs.STATUS.WAITING }).catch(() => {});
            await dropThread(companyId, p.runId);
            return;
        }
    }
    if (resumed && resumed.resumed) return;
    await runs.finish(companyId, p.runId, { status: runs.STATUS.DONE, outcome, onlyIf: runs.STATUS.WAITING }).catch(() => {});
};

/* Answers once the owner of a computer run behind it has been told too (./computerQuestions.js); it never throws. */
const emit = (companyId, proposal) => {
    const shown = connectorWrites.shownTo(proposal && typeof proposal.toObject === 'function' ? proposal.toObject() : proposal);
    socketEmitter.emit('update', { type: 'update', module: 'agent', companyId: String(companyId), data: { kind: 'proposal', proposal: shown }, updatedFields: { kind: 'proposal' }, actor: { kind: 'agent' }, depth: 1 });
    return require('./computerQuestions').tellRunOwner(companyId, proposal);
};

/* Whether approving can be taken back: AlianHub's own reversible changes can; anything sent to a connected app cannot. */
const undoableOf = (changes) => {
    const list = Array.isArray(changes) ? changes : [];
    if (!list.length || connectorWrites.hasWrite(list)) return false;
    return list.every((c) => (c && c.rating ? c.rating.reversible !== false : Boolean(registry.get(c && c.action) && registry.get(c.action).undoable)));
};

/* Validate the change list: every entry must be a registry action and pass the
 * same evaluation it will face when applied, and a plan must be one its executor takes. */
const validateChanges = (changes) => {
    if (!Array.isArray(changes) || !changes.length) return { valid: false, reason: 'A proposal needs at least one change.' };
    for (const c of changes) {
        const check = registry.evaluate(c && c.action, { ...(c && c.params), __proposal: true });
        if (!check.allowed) return { valid: false, reason: check.reason };
        const problem = planFiling.problemIn(c.action, c.params);
        if (problem) return { valid: false, reason: problem };
    }
    return { valid: true, reason: '' };
};

const gateOf = (changes, explicit) => {
    if (explicit) return explicit;
    const gated = (changes || []).find((c) => registry.get(c.action) && registry.get(c.action).gate);
    return gated ? registry.get(gated.action).gate : null;
};

/* The AI Inbox is scoped by projectId, so a proposal filed with only a task still needs one. */
const projectOfTask = async (companyId, taskId) => {
    if (!/^[0-9a-fA-F]{24}$/.test(String(taskId || ''))) return null;
    const task = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: oid(taskId) }, { ProjectID: 1 }] }, 'findOne').catch(() => null);
    return task && task.ProjectID ? String(task.ProjectID) : null;
};

// A proposal filed by an MCP call names the token's person, not a workspace agent,
// and runs as that person once approved.
const SOURCE_MCP = 'mcp';
// A proposal a project's daily look filed (Modules/Agents/manager). No agent and no person is behind it: once
// approved it runs on the approver's own rights, inside the actions it was filed with.
const SOURCE_SYSTEM = 'system';
// A proposal the Ask box planned from a person's sentence (Modules/AI/askPlan.js). Like a system one it runs on the
// approver's own rights, inside the actions it was filed with; requestedBy keeps who asked.
const SOURCE_ASK = 'ask';
const DETACHED = Object.freeze([SOURCE_SYSTEM, SOURCE_ASK]);
const SYSTEM_DECIDER = 'system';
const asStrings = (list) => (Array.isArray(list) ? list.map(String) : []);
const systemFields = ({ source, allowedActions, finding, requestedBy }) => (DETACHED.includes(source)
    ? { source, allowedActions: asStrings(allowedActions), ...(finding ? { finding } : {}), ...(source === SOURCE_ASK ? { requestedBy: String(requestedBy || '') } : {}) }
    : {});
const mcpFields = ({ source, requestedBy, tokenId, tokenProjectIds, allowedActions, oauthClientId, oauthGrantId }) => (source === SOURCE_MCP
    ? {
        source, requestedBy: String(requestedBy || ''), tokenId: String(tokenId || ''), tokenProjectIds: asStrings(tokenProjectIds), allowedActions: asStrings(allowedActions),
        ...(oauthGrantId ? { oauthClientId: String(oauthClientId || ''), oauthGrantId: String(oauthGrantId) } : {}),
    }
    : {});

/* Who an approved MCP proposal runs as: the person behind the token, or the outside client acting for the person who granted it. */
/* An MCP proposal is applied inside the projects its token was held to, so what the change reaches beyond its own
 * target (the tasks waiting on a task whose dates move) stays inside them too. */
const underTokenOf = (p, step) => (p.source === SOURCE_MCP && Array.isArray(p.tokenProjectIds) && p.tokenProjectIds.length
    ? require('../../Config/tokenNarrowing').runNarrowed({ userId: p.requestedBy, projectIds: p.tokenProjectIds }, step)
    : step());

const mcpActor = async (companyId, p) => {
    if (p.oauthGrantId) return { ...(await externalClientActor({ userId: p.requestedBy, clientId: p.oauthClientId, clientName: p.agentName, grantId: p.oauthGrantId })), source: SOURCE_MCP };
    const pass = p.runId ? await require('../Mcp/approval').filerToken(companyId, p.tokenId) : null;
    if (pass) return { ...(await resolveActor({ uid: p.requestedBy, apiToken: pass })), source: SOURCE_MCP };
    return { kind: 'agent', userId: p.requestedBy, agentId: null, agentName: p.agentName, runId: null, viaAccount: 'personal', tokenId: p.tokenId || null, source: SOURCE_MCP };
};

/* The person whose connection a connector write uses: who filed it over MCP, or whom the run works for. */
const connectionOwnerOf = (source, requestedBy, connectionOwner) => String((source === SOURCE_MCP ? requestedBy : connectionOwner) || '');

const CALLER_OF_SOURCE = Object.freeze({ [SOURCE_MCP]: 'mcp', [SOURCE_ASK]: 'chat' });

const create = async (companyId, { agent, runId, computerId, taskId, taskIds, projectId, what, why, changes, gate, priority, cost, taint: marker, source, requestedBy, tokenId, tokenProjectIds, allowedActions, oauthClientId, oauthGrantId, finding, connectionOwner, askThreadId }) => {
    const check = validateChanges(changes);
    if (!check.valid) throw Object.assign(new Error(check.reason), { status: 400 });
    const marked = await connectorWrites.markApprovalReads(companyId, connectionOwnerOf(source, requestedBy, connectionOwner), changes);
    const owner = connectorWrites.hasWrite(marked) ? connectionOwnerOf(source, requestedBy, connectionOwner) : '';
    // An MCP client, the AI chat or a detached filing acts for a person, not for a workspace agent, so it has no ticks to keep to.
    const via = CALLER_OF_SOURCE[source] || 'agent';
    const byAgent = via === 'agent' && !DETACHED.includes(source);
    const refusalOf = byAgent ? (action) => agentConnectors.refusalFor(agent.connectors, action) : null;
    const appChoice = byAgent ? agentConnectors.appChoiceOf(changes) : null;
    const thread = source === SOURCE_ASK && askThreadId ? String(askThreadId) : '';
    const saved = await connectorWrites.fileChanges(companyId, owner, marked, { via, id: String(agent._id), runId, refusalOf, threadId: thread }, async (prepared) => {
        const scopedProjectId = projectId || await projectOfTask(companyId, taskId);
        return MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.AGENT_PROPOSALS,
            data: {
                agentId: String(agent._id), agentName: proposalText.nameOf(agent.name), runId: runId || null, taskId: taskId || null, projectId: scopedProjectId || null,
                ...(Array.isArray(taskIds) && taskIds.length ? { taskIds: taskIds.map(String) } : {}),
                what: proposalText.titleOf(what, prepared), why: proposalText.reasonOf(appChoice ? `${agentConnectors.appChoiceReason(appChoice)} ${why || ''}` : why),
                changes: prepared.map((c) => ({ action: c.action, params: planFiling.storedParams(c.action, c.params || {}), label: proposalText.labelOf(c), reversible: Boolean(registry.get(c.action) && registry.get(c.action).undoable), rating: c.rating || null, ...(c.remember ? { remember: c.remember } : {}), ...(c.approval ? { approval: true } : {}), ...(c.card ? { card: c.card } : {}), ...(c.targets && c.targets.length ? { targets: c.targets } : {}) })),
                status: STATUS.PENDING, gate: gateOf(changes, gate), priority: priority || 'normal', cost: cost || null, auditIds: [],
                undoable: undoableOf(prepared),
                ...(computerId ? { computerId: String(computerId) } : {}),
                ...(owner ? { connectionOwner: owner } : {}),
                ...(owner && source === SOURCE_ASK && askThreadId ? { askThreadId: String(askThreadId) } : {}),
                ...(marker && marker.reason ? { taint: { sources: Array.isArray(marker.sources) ? marker.sources : [], reason: String(marker.reason).slice(0, 2000) } } : {}),
                ...mcpFields({ source, requestedBy, tokenId, tokenProjectIds, allowedActions, oauthClientId, oauthGrantId }),
                ...systemFields({ source, allowedActions, finding, requestedBy }),
            },
        }, 'save');
    });
    await emit(companyId, saved);
    return saved;
};

/* An Ask card filed before its chat was saved learns the chat afterwards; only the asker's own waiting cards are touched. */
const tagAskThread = async (companyId, ids, threadId, ownerId) => {
    const wanted = (Array.isArray(ids) ? ids : []).map(oid).filter(Boolean);
    if (!wanted.length || !threadId || !ownerId) return;
    await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS,
        data: [{ _id: { $in: wanted }, source: SOURCE_ASK, connectionOwner: String(ownerId), status: STATUS.PENDING, askThreadId: { $exists: false } }, { $set: { askThreadId: String(threadId) } }],
    }, 'updateMany');
};

const bucketOf = (p, now = Date.now()) => {
    if (p.status !== STATUS.PENDING) return null;
    if (p.priority === 'high' || p.gate) return 'primary';
    return now - new Date(p.createdAt || now).getTime() < PRIMARY_AGE_MS ? 'primary' : 'later';
};

const skillSourcesOfRuns = async (companyId, rows) => {
    const ids = [...new Set(rows.map((p) => p.runId).filter(Boolean).map(String))].map(oid).filter(Boolean);
    if (!ids.length) return new Map();
    const found = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_RUNS, data: [{ _id: { $in: ids } }, 'skillSource'] }, 'find').catch(() => []);
    return new Map((found || []).filter((r) => r.skillSource).map((r) => [String(r._id), r.skillSource]));
};

const plain = (row) => (row && typeof row.toObject === 'function' ? row.toObject() : row);

/* How many proposals each status holds inside the scope. A change that reaches into a project outside it is left out, as the list leaves it out. */
const countsByStatus = async (companyId, scoped, projectIds) => {
    const grouped = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [[{ $match: scoped }, { $group: { _id: '$status', n: { $sum: 1 } } }]],
    }, 'aggregate').catch(() => []);
    const byStatus = {};
    (grouped || []).forEach((c) => { byStatus[c._id] = c.n; });
    if (!Array.isArray(projectIds)) return byStatus;
    const reaching = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ ...scoped, ...access.reachesOutsideClause(projectIds) }, { status: 1, changes: 1 }],
    }, 'find').catch(() => []);
    const inside = access.staysInside(projectIds);
    (reaching || []).map(plain).filter((row) => !inside(row)).forEach((row) => { byStatus[row.status] = Math.max(0, (byStatus[row.status] || 0) - 1); });
    return byStatus;
};

const WAITING_READ_LIMIT = 500;

/* Every waiting proposal in the scope with what `viewer` may do with it; with no viewer each is taken as theirs to decide. */
const waitingFor = async (companyId, scoped, projectIds, viewer, locks) => {
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ ...scoped, status: STATUS.PENDING }, {}, { sort: { createdAt: -1 }, limit: WAITING_READ_LIMIT }],
    }, 'find').catch(() => []);
    const seen = (rows || []).map(plain).filter(access.staysInside(projectIds));
    const standings = viewer ? await approverRights.standingsOf(companyId, viewer, seen, locks) : seen.map(() => approverRights.OPEN);
    return new Map(seen.map((p, at) => [String(p._id), { ...standings[at], bucket: bucketOf(p) }]));
};

/* projectIds, when given, is the caller's visible set, hiddenTaskIds the tasks in it they cannot read,
 * and privateWork what is someone else's alone; the counts follow the same scope. `viewer` is the person reading:
 * each waiting row says whether it is theirs to approve, and only those are counted as waiting. `locks` is the
 * request's memory of the rights it has read (./planLocks.js). */
const list = async (companyId, { status, bucket, agentId, limit = 100, projectIds, hiddenTaskIds, privateWork, askedBy, viewer, locks = null } = {}) => {
    const scoped = access.proposalScopeClause({ projectIds, hiddenTaskIds, privateWork, askedBy });
    const match = { ...scoped };
    if (status) match.status = { $in: String(status).split(',') };
    if (agentId) match.agentId = String(agentId);
    const [rows, byStatus, waiting] = await Promise.all([
        MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [match, {}, { sort: { createdAt: -1 }, limit: Math.min(500, Number(limit) || 100) }],
        }, 'find'),
        countsByStatus(companyId, scoped, projectIds),
        waitingFor(companyId, scoped, projectIds, viewer, locks),
    ]);
    const listed = (rows || []).map(plain).filter(access.staysInside(projectIds));
    const sources = await skillSourcesOfRuns(companyId, listed);
    const shaped = listed.map((o) => {
        const skillSource = o.runId ? sources.get(String(o.runId)) : undefined;
        const standing = viewer && o.status === STATUS.PENDING ? waiting.get(String(o._id)) : null;
        return {
            ...o, ...proposalText.shown(o), bucket: bucketOf(o), undoAvailable: o.undoUntil ? new Date(o.undoUntil).getTime() > Date.now() : false,
            ...(skillSource ? { skillSource } : {}),
            ...(standing ? { locked: standing.locked, lockedWhy: standing.lockedWhy, mayDecline: standing.mayDecline } : {}),
        };
    });
    const filtered = bucket ? shaped.filter((p) => p.bucket === bucket) : shaped;
    const mine = [...waiting.values()].filter((standing) => !standing.locked);
    return {
        proposals: filtered,
        counts: { waiting: mine.length, doneByAi: (byStatus.approved || 0) + (byStatus.edited || 0), declined: byStatus.declined || 0, superseded: byStatus.superseded || 0, undone: byStatus.undone || 0, failed: byStatus.failed || 0,
                  primary: mine.filter((standing) => standing.bucket === 'primary').length, later: mine.filter((standing) => standing.bucket === 'later').length },
    };
};

/* The audit rows of the parts a change made as actions of their own (./planWork.js), in the order they were made, so undoing the proposal undoes them too. */
const partAudits = (result) => (Array.isArray(result && result.parts) ? result.parts : [])
    .flatMap((part) => (Array.isArray(part && part.items) ? part.items : []).map((item) => item && item.auditId).filter(Boolean).map(String));

const get = (companyId, id) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ _id: oid(id) }] }, 'findOne');

const CARRIED_OVER = Object.freeze(['agentId', 'agentName', 'runId', 'what', 'why', 'gate', 'priority', 'taint', 'source', 'finding', 'requestedBy', 'tokenId', 'tokenProjectIds', 'oauthClientId', 'oauthGrantId', 'allowedActions']);

/* The parts of a plan an approval left to be made later (./planFollowUp.js), each kept as a proposal that waits
 * for a person: filed for whoever the first was filed for, and held to everything a proposal is held to. A part
 * that is tried once more is kept for the person who approved the plan. null where nothing was left. */
const fileLeft = async (companyId, p, id, { decider, left }) => {
    if (!left.waiting.length && !left.retry.length) return null;
    const from = plain(p);
    const carried = Object.fromEntries(CARRIED_OVER.filter((key) => from[key] !== undefined && from[key] !== null).map((key) => [key, from[key]]));
    const sameKind = (change) => (Array.isArray(from.changes) ? from.changes : []).some((filed) => filed && filed.action === change.action);
    const stored = (change) => ({
        action: change.action, params: planFiling.storedParams(change.action, change.params), label: proposalText.labelOf(change),
        reversible: Boolean(registry.get(change.action) && registry.get(change.action).undoable), rating: change.rating || actions.rating(change.action),
    });
    const file = async ({ projectId, change }, more = {}) => {
        const saved = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.AGENT_PROPOSALS,
            data: {
                ...carried, what: sameKind(change) ? from.what : proposalText.titleOf('', [change]),
                taskId: null, projectId, status: STATUS.PENDING, cost: null, auditIds: [], splitFrom: String(id), ...more, changes: [stored(change)],
            },
        }, 'save');
        emit(companyId, saved);
        return String(saved._id);
    };
    const waiting = [];
    for (const entry of left.waiting) waiting.push(await file(entry));
    const retry = [];
    for (const entry of left.retry) retry.push(await file(entry, { retryBy: String(decider.userId), retryWhy: entry.why }));
    return { waiting, retry };
};

/* A proposal's first card has no revision stored; each edit after it does. */
const onSameCard = (p) => (connectorWrites.hasWrite(p.changes) ? { revision: p.revision ? p.revision : { $exists: false } } : {});

const setStatus = async (companyId, id, set, { onlyIf, matching = {} } = {}) => {
    const filter = onlyIf ? { _id: oid(id), status: onlyIf, ...matching } : { _id: oid(id) };
    const updated = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [filter, { $set: set }, { returnDocument: 'after' }],
    }, 'findOneAndUpdate');
    if (updated) await emit(companyId, updated);
    return updated;
};

const reshowEdited = async (companyId, id, p, changes, { decider, ip }) => {
    let ready;
    try { ready = await connectorWrites.prepareChanges(companyId, p.connectionOwner, changes, String(p.askThreadId || '')); } catch (e) { return { error: connectorWrites.spoken(e.message), status: e.status || 400 }; }
    const stored = ready.map((c) => ({
        action: c.action, params: planFiling.storedParams(c.action, c.params || {}), label: proposalText.labelOf(c),
        reversible: Boolean(registry.get(c.action) && registry.get(c.action).undoable), rating: c.rating || actions.rating(c.action), ...(c.approval ? { approval: true } : {}), ...(c.card ? { card: c.card } : {}),
    }));
    const updated = await setStatus(companyId, id, { changes: stored, editedAt: new Date(), revision: (p.revision || 0) + 1 }, { onlyIf: STATUS.PENDING, matching: onSameCard(p) });
    if (!updated) return alreadyDecided(companyId, id);
    await audit.recordProposalDecision(companyId, decider, { proposalId: id, decision: 'card_edited', agentName: p.agentName, runId: p.runId, changes: stored.map((c) => ({ action: c.action, label: c.label })), ip });
    return { proposal: updated, applied: [], reshown: true };
};

const alreadyDecided = async (companyId, id) => {
    const now = await get(companyId, id);
    if (now && now.status === STATUS.PENDING) return { error: connectorWrites.REFUSAL.CARD_CHANGED, status: 409 };
    const state = now && now.status === STATUS.APPLYING ? 'being applied' : `already ${(now && now.status) || 'decided'}`;
    return { error: `Proposal is ${state}.`, status: 409 };
};

/* Approve (optionally with edited changes, or with the parts of a plan to keep, ./planChoice.js). `decider` is the
 * human actor; the changes execute AS the agent, on the human's decision, inside the agent's allowedActions. */
const approve = async (companyId, id, { decider, isPrivileged, changes: edited, parts, revision, ip, fromChat = false }) => {
    const p = await get(companyId, id);
    if (!p) return { error: 'Proposal not found.', status: 404 };
    if (p.status !== STATUS.PENDING) return alreadyDecided(companyId, id);
    const notOwner = connectorWrites.approverRefusal(decider.userId, p, [...(p.changes || []), ...(Array.isArray(edited) ? edited : [])]);
    if (notOwner) return { error: notOwner, status: 403, reason: 'not_permitted' };
    // What is approved is what was shown: another tab may have edited the write since this card was drawn.
    if (revision !== undefined && connectorWrites.hasWrite(p.changes) && Number(revision) !== (p.revision || 0)) return { error: connectorWrites.REFUSAL.CARD_CHANGED, status: 409 };
    const planChoice = require('./planChoice');
    const chosen = planChoice.given(parts);
    const editing = Array.isArray(edited) && edited.length > 0;
    if (chosen && editing) return { error: planChoice.REFUSED.both, status: 400 };
    const kept = chosen ? planChoice.narrow(p.changes, parts) : null;
    if (kept && kept.error) return { error: kept.error, status: 400 };
    const fromMcp = p.source === SOURCE_MCP;
    if (fromMcp) {
        const refusal = await require('../Mcp/approval').refusalFor(companyId, p, { decider, isPrivileged, edited, ...(kept ? { changes: kept.changes } : {}) });
        if (refusal) return refusal;
    }
    const needsAdmin = { error: 'This proposal needs an Owner or Admin.', status: 403 };
    if (p.gate === GATE_OWNER_ADMIN && !isPrivileged) return needsAdmin;

    let changes = kept ? kept.changes : p.changes;
    let status = kept && kept.leftOut ? STATUS.EDITED : STATUS.APPROVED;
    if (editing) {
        const check = validateChanges(edited);
        if (!check.valid) return { error: check.reason, status: 400 };
        // The gate kept at filing was read from the changes as filed; an edit is held to what it would run.
        if (gateOf(edited, p.gate) === GATE_OWNER_ADMIN && !isPrivileged) return needsAdmin;
        try {
            changes = await connectorWrites.markApprovalReads(companyId, p.connectionOwner, edited.map((c) => ({ action: c.action, params: planFiling.storedParams(c.action, c.params || {}), label: c.label || c.action })));
        } catch (e) {
            if (!e.status) throw e;
            return { error: connectorWrites.spoken(e.message), status: e.status };
        }
        // An edited connector write is checked and shown to its owner again, never sent on the click that edited it.
        if (connectorWrites.hasWrite(changes)) return reshowEdited(companyId, id, p, changes, { decider, ip });
        status = STATUS.EDITED;
    }
    const twoApps = !fromMcp && !DETACHED.includes(p.source) && agentConnectors.appChoiceOf(changes);
    if (twoApps) return { error: agentConnectors.appChoiceReason(twoApps), status: 409, reason: REASON.CHOOSE_APP };
    const person = { userId: decider.userId, privileged: Boolean(isPrivileged) };
    const partHeld = approverRights.retryRefusal(decider.userId, p) || await planLocks.approveRefusal(companyId, person, changes, p) || planShown.approveRefusal(changes);
    if (partHeld) return partHeld;
    // A connected agent's change was asked of the approver above; these run on the approver's own rights.
    if (!fromMcp) {
        const lacking = await approverRights.approveRefusal(companyId, person, p, changes);
        if (lacking) return lacking;
    }
    const held = kept ? await planFollowUp.heldBack(companyId, person, p, kept.keptKeys) : [];

    const runs = require('./runs');
    const fromSystem = DETACHED.includes(p.source);
    const agent = fromMcp || fromSystem ? { allowedActions: p.allowedActions || [] } : await runs.getAgent(companyId, p.agentId);
    if (!agent) return { error: 'This agent was deleted — decline the proposal instead.', status: 409 };
    const run = p.runId ? await runOf(companyId, p.runId) : null;
    if (p.runId && !run) return { error: 'The run behind this proposal no longer exists — decline it instead.', status: 409, reason: REASON.RUN_MISSING };
    if (run && run.status === runs.STATUS.STOPPED) return { error: 'Run was stopped.', status: 409 };
    const depth = runs.originDepth(run);

    const claimed = await setStatus(companyId, id, { status: STATUS.APPLYING, decidedBy: decider.userId, decidedAt: new Date() }, { onlyIf: STATUS.PENDING, matching: onSameCard(p) });
    if (!claimed) return alreadyDecided(companyId, id);

    const runTrace = run && run.traceId ? { traceId: run.traceId } : {};
    const marker = taint.record(run) || (fromMcp && p.oauthGrantId
        ? { tainted: true, taintSources: [{ kind: taint.KINDS.CLIENT, ref: String(p.oauthClientId || '').slice(0, 200), at: new Date() }] }
        : null);
    const agentActor = fromMcp
        ? await mcpActor(companyId, p)
        : { kind: 'agent', userId: decider.userId, agentId: fromSystem ? null : p.agentId, agentName: p.agentName, runId: p.runId, viaAccount: 'workspace', tokenId: null, ...runTrace };
    const auditIds = [];
    const applied = [];
    for (const c of changes) {
        try {
            // eslint-disable-next-line no-await-in-loop
            const out = await underTokenOf(p, () => actions.perform({ companyId, actor: agentActor, action: c.action, params: { ...c.params, __proposal: true }, reason: `approved proposal ${id} by ${decider.userId}`, ip, allowedActions: agent.allowedActions, depth, approved: true, approvedBy: decider.userId, proposal: { source: p.source || '', edited: editing, id: String(id), connectionOwner: p.connectionOwner || '', approvalRead: c.approval === true, askThreadId: p.source === SOURCE_ASK ? String(p.askThreadId || '') : '' }, ...(marker ? { taint: marker } : {}) }));
            if (out.auditId) auditIds.push(out.auditId, ...partAudits(out.result));
            applied.push({ action: c.action, ok: true, result: out.result });
        } catch (e) {
            applied.push({ action: c.action, ok: false, error: connectorWrites.isGated(c) ? connectorWrites.spoken(e.message) : e.message, ...(Array.isArray(e.parts) ? { parts: e.parts } : {}) });
        }
    }
    // A write that left for a connected app stays there, so no window is offered that could not take it back.
    const undoUntil = connectorWrites.hasWrite(changes) ? null : new Date(Date.now() + UNDO_WINDOW_MS);
    const delivery = connectorWrites.deliveryOf(changes, applied);
    // A card in the chat says what to remember (Connectors/chatDecision), so a plain approval there grants nothing.
    if (!fromChat) await connectorWrites.grantChat(companyId, p, changes, applied);
    const notMade = planFollowUp.notMadeBy(changes, applied);
    const updated = await setStatus(companyId, id, { status, changes, undoUntil, auditIds, ...(delivery.length ? { delivery } : {}), ...(notMade.length ? { notMade } : {}) });
    await audit.recordProposalDecision(companyId, { ...decider, ...runTrace }, { proposalId: id, decision: status, agentName: p.agentName, runId: p.runId, changes: applied, ip });
    const packs = require('../AssignmentRules/dispatcher/packs');
    if (p.agentId === packs.PACK_AGENT_ID && applied.some((a) => a.ok)) {
        await quietly(`add the rules waiting on ${id}`, () => packs.tagsApproved(companyId, id, { id: decider.userId, Employee_Name: decider.personName || '' }));
    }
    const row = typeof p.toObject === 'function' ? p.toObject() : p;
    await quietly(`remember approved changes of ${id}`, () => memory.rememberApprovedChanges({ companyId, projectId: p.projectId, proposal: { ...row, changes, decidedBy: decider.userId }, applied }));
    for (const [i, a] of applied.entries()) {
        const c = changes[i];
        // eslint-disable-next-line no-await-in-loop
        if (a.ok && c && c.remember) await findingMemory.record(companyId, { ...c.remember, subtaskId: a.result && a.result.subtaskId });
    }
    // The run was waiting on this decision; without closing it here it sat in
    // "waiting_approval" — and in every running count — after the work was done.
    const okCount = applied.filter((a) => a.ok).length;
    await settleRun(companyId, p, { decision: status, applied, reason: null, outcome: `${status} by a person — ${okCount} of ${applied.length} change(s) applied` });
    const left = await quietly(`keep what ${id} left to be made`, () => fileLeft(companyId, p, id, {
        decider, left: planFollowUp.leftBy({ stored: p.changes, changes, applied, held, secondTry: Boolean(p.retryBy) }),
    }));
    return { proposal: updated, applied, undoToken: String(id), undoUntil, ...(left ? { left } : {}) };
};

const decline = async (companyId, id, { decider, ip, reason }) => {
    const p = await get(companyId, id);
    if (!p) return { error: 'Proposal not found.', status: 404 };
    if (p.status !== STATUS.PENDING) return alreadyDecided(companyId, id);
    const declineReason = typeof reason === 'string' ? reason.trim().slice(0, DECLINE_REASON_MAX) : '';
    const updated = await setStatus(companyId, id, { status: STATUS.DECLINED, decidedBy: decider.userId, decidedAt: new Date(), ...(declineReason ? { declineReason } : {}) }, { onlyIf: STATUS.PENDING });
    if (!updated) return alreadyDecided(companyId, id);
    await audit.recordProposalDecision(companyId, decider, { proposalId: id, decision: `declined${declineReason ? `: ${declineReason}` : ''}`, agentName: p.agentName, runId: p.runId, ip });
    if (DECLINE_REASONS.includes(declineReason)) {
        await quietly(`preference candidate for ${decider.userId}`, () => memory.preferenceCandidate({ companyId, userId: decider.userId, reasonKey: declineReason }));
    }
    if (declineReason && !DECLINE_REASONS.includes(declineReason)) {
        await quietly(`keep the typed reason of ${id}`, () => memory.rememberDeclined({ companyId, proposal: p, text: declineReason, userId: decider.userId }));
    }
    await settleRun(companyId, p, { decision: STATUS.DECLINED, applied: [], reason: declineReason || null, outcome: 'declined by a person' });
    await quietly(`decline feedback for ${id}`, () => aiFeedback.fromDecline(companyId, decider.userId, { proposalId: id, runId: p.runId, reason: declineReason }));
    return { proposal: updated };
};

/* "Change it": the person's words go back to the agent, which files a new version as a new proposal; this one
 * is closed so it can never be approved. Only a waiting proposal is closed; one already decided answers 409. `next` makes
 * what the change needs, such as its new job: when that fails, the question waits for an answer again. */
const supersede = async (companyId, id, { decider, words, ip, next = async () => null }) => {
    const p = await get(companyId, id);
    if (!p) return { error: 'Proposal not found.', status: 404 };
    if (p.status !== STATUS.PENDING) return alreadyDecided(companyId, id);
    const updated = await setStatus(companyId, id, { status: STATUS.SUPERSEDED, decidedBy: decider.userId, decidedAt: new Date(), changeWords: words }, { onlyIf: STATUS.PENDING });
    if (!updated) return alreadyDecided(companyId, id);
    let made;
    try {
        made = await next();
    } catch (e) {
        await setStatus(companyId, id, { status: STATUS.PENDING, decidedBy: null, decidedAt: null, changeWords: null }, { onlyIf: STATUS.SUPERSEDED });
        throw e;
    }
    await audit.recordProposalDecision(companyId, decider, { proposalId: id, decision: STATUS.SUPERSEDED, agentName: p.agentName, runId: p.runId, ip });
    return { proposal: updated, made };
};

/* A change a standing approval applied (./standingApprovals) is kept as a proposal its maker already approved,
 * so it is listed as done and undone the way an approval made by hand is. */
const fileApplied = async (companyId, { rule, action, params, auditId, why }) => {
    const asAsked = { ...params };
    delete asAsked.__proposal;
    const label = proposalText.titleOf('', [{ action }]);
    const saved = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS,
        data: {
            agentId: String(rule.agentId || ''), agentName: proposalText.nameOf(rule.agentName), runId: null, taskId: asAsked.taskId ? String(asAsked.taskId) : null, projectId: rule.projectId,
            what: label, why: proposalText.reasonOf(why), changes: [{ action, params: planFiling.storedParams(action, asAsked), label, reversible: true, rating: actions.rating(action) }],
            status: STATUS.APPROVED, gate: null, priority: 'normal', decidedBy: String(rule.madeBy), decidedAt: new Date(), undoUntil: new Date(Date.now() + UNDO_WINDOW_MS),
            auditIds: [String(auditId)], source: SOURCE_MCP, requestedBy: String(rule.requestedBy), standingApprovalId: String(rule._id),
            ...(rule.oauthGrantId ? { oauthClientId: rule.oauthClientId, oauthGrantId: rule.oauthGrantId } : { tokenId: rule.tokenId }),
        },
    }, 'save');
    emit(companyId, saved);
    return saved;
};

/* Takes back a proposal nobody has decided, when what it answered is gone. It is not a person's refusal, so nothing learns from it. */
const withdraw = async (companyId, id, reason) => setStatus(companyId, id, {
    status: STATUS.DECLINED, decidedBy: SYSTEM_DECIDER, decidedAt: new Date(), declineReason: String(reason || '').slice(0, DECLINE_REASON_MAX),
}, { onlyIf: STATUS.PENDING });

const LEFT_BY_UNDONE = 'The approval that left these parts to be made later was undone.';

/* What an approval left to be made later (./planFollowUp.js) goes with it when it is undone, before its own changes
 * are, so nothing is left that names what the undo removes: a row still waiting is taken back, and a second try
 * that ran is undone too. What someone else approved from it stays theirs. Answers what the second tries' undo did. */
const takeBackLeft = async (companyId, id, undoing) => {
    const rows = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ splitFrom: String(id) }, { status: 1, retryBy: 1 }] }, 'find');
    const results = [];
    for (const row of rows || []) {
        if (row.status === STATUS.PENDING) await withdraw(companyId, row._id, LEFT_BY_UNDONE);
        else if (row.retryBy && [STATUS.APPROVED, STATUS.EDITED].includes(row.status)) results.push(...((await undoApproval(companyId, String(row._id), undoing)).results || []));
    }
    return results;
};

/* Undo within the window: every audited action, newest first. */
const undoApproval = async (companyId, id, { decider, isPrivileged, ip }) => {
    const p = await get(companyId, id);
    if (!p) return { error: 'Proposal not found.', status: 404 };
    if (!access.canUndoDecision({ actor: decider, human: true, privileged: Boolean(isPrivileged) }, p)) return { error: access.REFUSAL.UNDO_DECISION, status: 403, reason: 'not_permitted' };
    if (![STATUS.APPROVED, STATUS.EDITED].includes(p.status)) return { error: `Nothing to undo — proposal is ${p.status}.`, status: 409 };
    if (connectorWrites.hasWrite(p.changes)) return { error: connectorWrites.REFUSAL.NOT_UNDOABLE, status: 409 };
    const undoUntil = p.undoUntil ? new Date(p.undoUntil).toISOString() : null;
    if (!undoUntil || new Date(undoUntil).getTime() < Date.now()) return { error: 'The undo window has closed. Use the audit log to undo individual actions.', status: 410, reason: undo.REASON.WINDOW_PASSED, undoUntil };
    const ctx = await undo.undoContext(companyId, decider);
    if (p.projectId && !ctx.visibleProjectIds.includes(String(p.projectId))) return { error: 'You cannot see the project this proposal touched.', status: 403, reason: undo.REASON.NOT_VISIBLE, undoUntil };
    const results = await quietly(`take back what ${id} left to be made`, () => takeBackLeft(companyId, id, { decider, isPrivileged, ip })) || [];
    for (const auditId of [...(p.auditIds || [])].reverse()) {
        // eslint-disable-next-line no-await-in-loop
        const row = await audit.findById(companyId, auditId);
        // eslint-disable-next-line no-await-in-loop
        results.push({ auditId, ...(await undo.undoAuditRow(companyId, row, decider, ip, ctx).catch((e) => ({ ok: false, reason: e.message }))) });
    }
    const updated = await setStatus(companyId, id, { status: STATUS.UNDONE, undoUntil: null });
    await audit.recordProposalDecision(companyId, decider, { proposalId: id, decision: 'undone', agentName: p.agentName, runId: p.runId, changes: results, ip });
    return { proposal: updated, results };
};

const stuckThresholdMs = () => {
    const minutes = Number(process.env.AGENT_PROPOSAL_STUCK_MINUTES);
    return (Number.isFinite(minutes) && minutes > 0 ? minutes : STUCK_DEFAULT_MINUTES) * 60 * 1000;
};

const failWaitingRun = async (companyId, p, reason) => {
    if (!p.runId) return;
    const runs = require('./runs');
    const run = await quietly(`read run ${p.runId}`, () => runOf(companyId, p.runId));
    if (!run || run.status !== runs.STATUS.WAITING) return;
    await quietly(`fail run ${p.runId}`, () => runs.finish(companyId, p.runId, { status: runs.STATUS.FAILED, outcome: `proposal ${p._id} stalled while applying`, error: reason, onlyIf: runs.STATUS.WAITING }));
    await dropThread(companyId, p.runId);
};

/* A decider that died mid-apply leaves its claim behind. Nobody can tell which
 * of its changes ran, so the proposal is failed — never re-applied — and the
 * run that was waiting on it is closed instead of counting as live forever. */
const reapStuck = async (companyId, { olderThanMs = stuckThresholdMs(), now = new Date() } = {}) => {
    const cutoff = new Date(now.getTime() - olderThanMs);
    const failedReason = `${REAPED_PREFIX}${Math.round(olderThanMs / 60000)} minutes — the decider never finished, so the changes were not re-applied`;
    const stuck = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ status: STATUS.APPLYING, decidedAt: { $lt: cutoff } }] }, 'find');
    let reaped = 0;
    for (const p of stuck || []) {
        // eslint-disable-next-line no-await-in-loop
        const failed = await setStatus(companyId, p._id, { status: STATUS.FAILED, failedReason, failedAt: now }, { onlyIf: STATUS.APPLYING });
        if (!failed) continue;
        reaped += 1;
        // eslint-disable-next-line no-await-in-loop
        await audit.recordProposalDecision(companyId, REAPER, { proposalId: String(p._id), decision: `failed: ${failedReason}`, agentName: p.agentName, runId: p.runId, ip: '' });
        // eslint-disable-next-line no-await-in-loop
        await failWaitingRun(companyId, p, failedReason);
    }
    if (reaped) logger.info(`[agent-proposal] reaped ${reaped} proposal(s) stuck in applying`);
    return { reaped };
};

module.exports = { undoableOf, supersede, STATUS, REASON, SOURCE_MCP, SOURCE_SYSTEM, SOURCE_ASK, SYSTEM_DECIDER, REAPED_PREFIX, UNDO_WINDOW_MS, GATE_OWNER_ADMIN, DECLINE_REASONS, validateChanges, create, tagAskThread, list, get, approve, decline, withdraw, undoApproval, fileApplied, bucketOf, reapStuck, stuckThresholdMs };
