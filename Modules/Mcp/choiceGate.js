const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const actionChoices = require('../Agents/actionChoices');
const actions = require('../Agents/actions');

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/* A run pass acts for one agent, read again on every call so a choice changed mid-job holds from the next call (PRD 12.4). */
const agentOfPass = (ctx) => {
    const token = ctx && ctx.token;
    if (!token || !token.runId || !OBJECT_ID.test(String(token.agentId || ''))) return Promise.resolve(null);
    return MongoDbCrudOpration(ctx.companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: new mongoose.Types.ObjectId(String(token.agentId)) }] }, 'findOne');
};

/* '' when the person's choice lets the call go on, the reason when a change waits for their yes. "Never", and "ask" on a
 * read, throw the audited refusal. */
const heldByChoice = async (ctx, action) => {
    const agent = await agentOfPass(ctx);
    if (!actionChoices.hasChoices(agent)) return '';
    const chosen = actionChoices.choiceFor(agent, action);
    if (chosen.choice === actionChoices.CHOICE.SELF) return '';
    if (chosen.choice === actionChoices.CHOICE.ASK && chosen.write) return chosen.reason;
    throw await actions.refusal(ctx.companyId, ctx.actor, { action, params: {}, reason: chosen.reason, ip: ctx.ip, taint: ctx.taint });
};

module.exports = { heldByChoice };
