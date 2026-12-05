const mongoose = require('mongoose');
const logger = require('../../Config/loggerConfig');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const tools = require('../Connectors/tools');
const registry = require('../Connectors/registry');
const threads = require('./askThreads');

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const NOT_FOUND = 'That approval does not exist, or it is not yours.';

const appOf = (action, provider) => {
    const tool = tools.get(action);
    return (tool && tool.definition.name) || (registry.get(provider) || {}).name || String(provider || '');
};

const viewOf = (row) => {
    const change = (row.changes || [])[0] || {};
    // The card's editable fields are for the Inbox, which edits a change; the chat only decides on it.
    const card = { ...(change.card || {}) };
    delete card.fields;
    const sent = (row.delivery || [])[0];
    return {
        proposalId: String(row._id),
        status: row.status,
        revision: row.revision || 0,
        inChat: Boolean(row.askThreadId),
        read: change.approval === true,
        app: appOf(change.action, card.provider),
        card,
        targets: change.targets || [],
        delivery: sent ? { ok: Boolean(sent.ok), answer: sent.answer || '', error: sent.error || '', link: sent.link || '' } : null,
    };
};

/* GET /api/v1/ai/ask/approvals/:id — the card of a change asked for in Ask, for the person whose connection it uses. */
const getApproval = async (req, res) => {
    try {
        const caller = threads.callerOf(req, res);
        if (!caller) return undefined;
        const id = String((req.params && req.params.id) || '');
        const row = OBJECT_ID.test(id) ? await MongoDbCrudOpration(caller.companyId, {
            type: SCHEMA_TYPE.AGENT_PROPOSALS,
            data: [{ _id: new mongoose.Types.ObjectId(id), source: 'ask', connectionOwner: caller.uid }, null, { lean: true }],
        }, 'findOne') : null;
        if (!row) return res.status(404).send({ status: false, statusText: NOT_FOUND, code: 'approval_not_found' });
        return res.send({ status: true, data: viewOf(row) });
    } catch (error) {
        logger.error(`ask approval read: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

module.exports = { getApproval, viewOf };
