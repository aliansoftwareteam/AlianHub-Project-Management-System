const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const actionChoices = require('./actionChoices');
const guestReach = require('./guestReach');
const masterRules = require('./masterRules');
const outsideWords = require('./outsideWords');

const COMMENT = 'task.comment';

/* What the person's choice for comments, held to the workspace's master rules, makes of a PC run's result: null to post
 * it, else the answer for the PC. "Ask me" files the comment for their yes in the Inbox; "Never" keeps it on the run.
 * "By itself" asks too where a guest can read the task and after the job read words from outside. */
const heldResult = async (companyId, { run, agent, body }) => {
    const chosen = actionChoices.choiceFor(agent, COMMENT, (await masterRules.read(companyId)).limits);
    if (chosen.choice === actionChoices.CHOICE.NEVER) return { posted: false, reason: chosen.reason };
    let why = chosen.reason;
    if (chosen.choice === actionChoices.CHOICE.SELF) {
        why = outsideWords.whyHeld(run) || ((await guestReach.guestCanReadTask(companyId, run.taskId)) ? guestReach.REASON : '');
        if (!why) return null;
    }
    const saved = await require('./proposals').create(companyId, {
        agent, runId: String(run._id), taskId: String(run.taskId), projectId: run.projectId ? String(run.projectId) : null,
        computerId: run.computerId ? String(run.computerId) : null,
        what: `${agent.name || 'Agent'} wants to post its answer on the task`, why,
        changes: [{ action: COMMENT, params: { taskId: String(run.taskId), body }, label: 'Post the answer', rating: require('./actions').rating(COMMENT) }],
    });
    return { posted: false, proposed: true, proposalId: String(saved._id), reason: why };
};

/* A job's passes end with it, so the one question it files on its task afterwards is this one. */
const askedAlready = async (companyId, run) => {
    const asked = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_PROPOSALS, data: [{ taskId: String(run.taskId), runId: String(run._id), createdAt: { $gte: run.finishedAt } }, '_id why'],
    }, 'findOne');
    return asked ? { posted: false, proposed: true, proposalId: String(asked._id), reason: asked.why } : null;
};

module.exports = { heldResult, askedAlready };
