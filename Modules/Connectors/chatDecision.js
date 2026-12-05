const logger = require('../../Config/loggerConfig');
const connection = require('./connection');
const chatGrants = require('./chatGrants');
const toolPermissions = require('./toolPermissions');
const connectionTools = require('./connectionTools');
const writes = require('./writes');

/* An approval given on the card in an Ask chat: this request alone, this tool for this chat, or this tool from now on.
 * Nothing is remembered unless the change itself went through. */
const CHOICE = Object.freeze({ ONCE: 'once', CHAT: 'chat', ALWAYS: 'always' });

const refused = (error, status) => ({ error, status });
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

const keep = async ({ companyId, proposal, change, choice, userId, ip }) => {
    const connectionId = String((change.params || {}).connectionId || '');
    if (choice === CHOICE.CHAT) {
        return chatGrants.grant({ companyId, userId, threadId: proposal.askThreadId, key: change.action, connectionId });
    }
    const row = await connection.byId(companyId, connectionId);
    if (!row || String(row.userId) !== userId) return false;
    await toolPermissions.change({ companyId, row, key: change.action, body: { permission: connectionTools.PERMISSION.ALLOW }, actor: { id: userId, ip } });
    return true;
};

const remember = async (args, changes) => {
    let kept = true;
    for (const change of changes) {
        // eslint-disable-next-line no-await-in-loop
        kept = (await keep({ ...args, change })) && kept;
    }
    return kept;
};

const approve = async (companyId, id, { chatDecision, viaToken = false, ...decision }) => {
    if (!Object.values(CHOICE).includes(chatDecision)) return refused('An approval given in a chat is "once", "chat" or "always".', 400);
    const { decider, ip = '' } = decision;
    if (viaToken || !decider || decider.kind !== 'human' || decider.tokenId) return refused('Only a person signed in to AlianHub approves from a chat.', 403);
    if (Array.isArray(decision.changes) && decision.changes.length) return refused('A change is edited in the Inbox, not in the chat.', 400);

    const proposals = require('../Agents/proposals');
    const proposal = plain(await proposals.get(companyId, id));
    if (!proposal) return refused('Proposal not found.', 404);
    if (proposal.source !== proposals.SOURCE_ASK) return refused('This was not asked for in a chat.', 400);
    if (chatDecision === CHOICE.CHAT && !proposal.askThreadId) return refused('This card belongs to no saved chat, so it cannot be allowed for one.', 409);

    const out = await proposals.approve(companyId, id, { ...decision, fromChat: true });
    if (out.error || chatDecision === CHOICE.ONCE) return out;
    const applied = out.applied || [];
    if (!applied.length || !applied.every((change) => change.ok)) return out;

    try {
        const gated = (proposal.changes || []).filter(writes.isGated);
        const kept = await remember({ companyId, proposal, choice: chatDecision, userId: String(decider.userId), ip }, gated);
        return kept ? { ...out, remembered: chatDecision } : { ...out, rememberFailed: true };
    } catch (error) {
        logger.error(`chat decision of ${id}: ${error.message}`);
        return { ...out, rememberFailed: true };
    }
};

module.exports = { CHOICE, approve };
