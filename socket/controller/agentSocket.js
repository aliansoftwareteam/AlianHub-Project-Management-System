const { toCompanyRoom } = require('../roomAccess');
const socketEmitter = require('../../event/socketEventEmitter');

const EVENT = 'agentsChanged';
const APPLIED_CHANGE = 'change';
const PROPOSAL = 'proposal';
const COMPUTER = 'computer';
const REMEMBERED_RUNS = 2000;

const lastStatus = new Map();

/* A working run is patched on every step and every spend. Only a change of status moves what the
 * live surfaces show, and telling every browser of each patch would cost more than the poll it replaces. */
const runMoved = (companyId, run) => {
    if (!run || !run._id) return false;
    const key = `${companyId}:${run._id}`;
    const status = String(run.status || '');
    if (lastStatus.get(key) === status) return false;
    lastStatus.delete(key);
    lastStatus.set(key, status);
    if (lastStatus.size > REMEMBERED_RUNS) lastStatus.delete(lastStatus.keys().next().value);
    return true;
};

const worthTelling = (companyId, data) => {
    if (data.kind === 'run') return runMoved(companyId, data.run);
    if (['claim', 'policy', 'master_rules', 'skills'].includes(data.kind)) return true;
    if (data.kind === 'agent') return Boolean(data.pausedAll || data.deleted || data.paused || data.agent);
    return false;
};

/* What a person's own connected agent applied goes to that person's sockets alone, with the id they read it by. */
const tellThePerson = (companyId, { userId, auditId }) => {
    const person = String(userId || '');
    if (!person || !auditId) return undefined;
    return toCompanyRoom(companyId, (entry) => entry.socket.emit(EVENT, { kind: APPLIED_CHANGE, companyId, auditId: String(auditId) }), (identity) => String(identity.uid) === person);
};

const ownersOnly = (owner) => (identity) => String(identity.uid) === owner;

/* A PC added, back, gone quiet or removed is its owner's alone (Modules/Agents/computers.js). */
const tellTheOwner = (companyId, { userId, computerId }) => {
    const owner = String(userId || '');
    if (!owner || !computerId) return undefined;
    return toCompanyRoom(companyId, (entry) => entry.socket.emit(EVENT, { kind: COMPUTER, companyId, computerId: String(computerId) }), ownersOnly(owner));
};

/* What the owner's PC acts on (Modules/Agents/computerRuns.js): only ids, which it reads again through the API. */
const AGENTS_CHANGED = 'agents.changed';
const PC_NOTES = Object.freeze({
    'run.waiting': ['runId', 'agentId'], 'run.stop': ['runId', 'computerId'], 'computer.removed': ['computerId'], [AGENTS_CHANGED]: ['agentId'], 'teams.changed': ['teamId'],
    'run.talk': ['runId', 'agentId'], 'proposal.changed': ['proposalId', 'status', 'runId'], 'proposal.change': ['proposalId', 'runId', 'agentId', 'words'],
});

const tellTheOwnersPc = (companyId, data) => {
    const owner = String(data.userId || '');
    if (!owner) return undefined;
    const ids = Object.fromEntries(PC_NOTES[data.kind].map((key) => [key, data[key] ? String(data[key]) : null]));
    return toCompanyRoom(companyId, (entry) => entry.socket.emit(EVENT, { kind: data.kind, companyId, ...ids }), ownersOnly(owner));
};

/* An agent set to run on a computer changed: everyone who may use it, before or after, re-reads their PC's list.
 * Pause-all names no agent and reaches every socket of the workspace. */
const tellWhoUsesAgent = (companyId, { agentId, audiences }) => {
    const audience = require('../../Modules/Agents/agentAudience');
    const seen = new Map();
    const uses = (uid) => {
        if (!seen.has(uid)) seen.set(uid, audience.personOf(companyId, uid).then((person) => audiences.some((reach) => audience.mayUse(reach, person))).catch(() => false));
        return seen.get(uid);
    };
    const note = { kind: AGENTS_CHANGED, companyId, agentId: agentId ? String(agentId) : null };
    return toCompanyRoom(companyId, async (entry) => {
        if (!audiences || await uses(String(entry.socket.identity.uid || ''))) entry.socket.emit(EVENT, note);
    });
};

/* A proposal is told only to the people who may read it, as the lists that show it decide (Agents/access). */
const tellWhoSeesProposal = (companyId, proposal) => {
    const access = require('../../Modules/Agents/access');
    const seen = new Map();
    const sees = (uid) => {
        if (!seen.has(uid)) seen.set(uid, access.personOf(companyId, uid).then((caller) => access.canSeeProposal(companyId, caller, proposal)).catch(() => false));
        return seen.get(uid);
    };
    return toCompanyRoom(companyId, async (entry) => {
        if (await sees(String(entry.socket.identity.uid || ''))) entry.namespace.to(entry.roomName).emit(EVENT, { kind: PROPOSAL });
    });
};

/* Only the fact of a change is sent; each client reads again through the API, which decides what it may see. */
const relay = (change) => {
    const companyId = String((change && change.companyId) || '');
    const data = (change && change.data) || {};
    if (companyId && data.kind === APPLIED_CHANGE) return tellThePerson(companyId, data);
    if (companyId && data.kind === COMPUTER) return tellTheOwner(companyId, data);
    if (companyId && data.kind === AGENTS_CHANGED && !data.userId) return tellWhoUsesAgent(companyId, data);
    if (companyId && Object.prototype.hasOwnProperty.call(PC_NOTES, data.kind)) return tellTheOwnersPc(companyId, data);
    if (companyId && data.kind === PROPOSAL) return data.proposal ? tellWhoSeesProposal(companyId, data.proposal) : undefined;
    if (!companyId || !worthTelling(companyId, data)) return undefined;
    if (data.kind === 'agent' && data.pausedAll) tellWhoUsesAgent(companyId, {});
    return toCompanyRoom(companyId, (entry) => entry.namespace.to(entry.roomName).emit(EVENT, { kind: data.kind }));
};

socketEmitter.on('agent:update', relay);

module.exports = { EVENT, PC_NOTES, relay, forget: () => lastStatus.clear() };
