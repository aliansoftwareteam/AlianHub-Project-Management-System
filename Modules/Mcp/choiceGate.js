const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const actionChoices = require('../Agents/actionChoices');
const masterRules = require('../Agents/masterRules');
const actions = require('../Agents/actions');
const { READ_AN_APP, whyRunHeld } = require('../Agents/outsideWords');

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/* A run pass acts for one agent, read again on every call so a choice changed mid-job holds from the next call. */
const agentOfPass = (ctx) => {
    const token = ctx && ctx.token;
    if (!token || !token.runId || !OBJECT_ID.test(String(token.agentId || ''))) return Promise.resolve(null);
    return MongoDbCrudOpration(ctx.companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: new mongoose.Types.ObjectId(String(token.agentId)) }] }, 'findOne');
};

/* '' when the person's choice and the workspace's master rules let the call go on, the reason when a change waits for a
 * yes. "Never", and "ask" on a read, throw the audited refusal. The master rules hold every caller, with or without an
 * agent record. */
const heldByChoice = async (ctx, action) => {
    const [agent, rules] = await Promise.all([agentOfPass(ctx), masterRules.read(ctx.companyId)]);
    // A job's agent reaches a connected app only where its owner switched that app on for it, read on every call.
    const notTicked = agent ? require('../Agents/agentConnectors').refusalFor(agent.connectors, action) : '';
    if (notTicked) throw await actions.refusal(ctx.companyId, ctx.actor, { action, params: {}, reason: notTicked, ip: ctx.ip, taint: ctx.taint });
    const chosen = actionChoices.choiceFor(agent, action, rules.limits);
    if (chosen.choice === actionChoices.CHOICE.SELF) return chosen.write && agent ? whyRunHeld(ctx.companyId, ctx.token.runId) : '';
    if (chosen.choice === actionChoices.CHOICE.ASK && chosen.write) return chosen.reason;
    throw await actions.refusal(ctx.companyId, ctx.actor, { action, params: {}, reason: chosen.reason, ip: ctx.ip, taint: ctx.taint });
};

/* A job's comment on a task a guest can read waits for the person's yes, whatever the choice for comments. */
const heldForGuests = async (ctx, action, params = {}) => {
    if (!ctx || !ctx.token || !ctx.token.runId) return '';
    const guestReach = require('../Agents/guestReach');
    if (!guestReach.isComment(action) || !params.taskId) return '';
    return (await guestReach.guestCanReadTask(ctx.companyId, params.taskId)) ? guestReach.REASON : '';
};

module.exports = { READ_AN_APP, agentOfPass, heldByChoice, heldForGuests };
