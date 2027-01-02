const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { HEX_ID } = require('../../utils/mongo-handler/objectIdKeys');
const { ROLE_GUEST } = require('../../Config/roleTypes');
const { ACTIVE_SEAT } = require('../../Config/seatStatus');
const logger = require('../../Config/loggerConfig');

const GUESTS_READ = 200;
const REASON = 'a guest can read this task, so a comment on it always waits for the person\'s yes';

/* Whether a guest of the workspace can open the task's project (Agents/scope decides, as for anyone). When it cannot be
 * told, or the guests are too many to ask for each, the answer is yes: asking once too often is safe, posting where a
 * guest reads without a yes is not. */
const guestCanReadTask = async (companyId, taskId) => {
    if (!HEX_ID.test(String(taskId || ''))) return false;
    try {
        const guests = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.COMPANY_USERS, data: [{ roleType: ROLE_GUEST, ...ACTIVE_SEAT }, { userId: 1 }, { limit: GUESTS_READ + 1 }],
        }, 'find');
        if (!guests || !guests.length) return false;
        const task = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: new mongoose.Types.ObjectId(String(taskId)) }, { ProjectID: 1 }] }, 'findOne');
        if (!task || !task.ProjectID) return false;
        if (guests.length > GUESTS_READ) return true;
        const { visibleProjectIds } = require('./scope');
        const projectId = String(task.ProjectID);
        for (const guest of guests) {
            // eslint-disable-next-line no-await-in-loop
            if ((await visibleProjectIds(companyId, String(guest.userId))).includes(projectId)) return true;
        }
        return false;
    } catch (e) {
        logger.error(`[agent-guest-reach] task ${taskId}: ${e.message}`);
        return true;
    }
};

const COMMENT_KIND = 'comment';
const isComment = (action) => require('./actionChoices').kindOf(action) === COMMENT_KIND;

/* The rule narrows a person's choice of "By itself" for comments, so an agent on AlianHub's server that
 * nobody made choices for keeps posting as it did. */
const asksFirst = (agent, action) => isComment(action) && require('./actionChoices').heldToChoices(agent);

module.exports = { REASON, guestCanReadTask, isComment, asksFirst };
