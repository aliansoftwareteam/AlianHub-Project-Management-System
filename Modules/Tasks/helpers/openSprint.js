const { sprintState, isCompleted } = require('../../Sprints/helpers/completedSprint');
const { CLOSED_SPRINT } = require('../../Sprints/helpers/planningRules');
const { TaskWriteRefusal } = require('./taskWriteFields');
const { sprintPlacementOf } = require('./sprintPlacement');
const logger = require('../../../Config/loggerConfig');

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const SPRINT_IS_COMPLETED = 'SPRINT_IS_COMPLETED';

/* The planning screen shows no completed sprint, so open work put into one is never seen again. */
const refuseCompletedSprint = async (companyId, sprintId) => {
    if (!OBJECT_ID.test(String(sprintId || ''))) return;
    if (isCompleted(await sprintState(companyId, sprintId))) throw new TaskWriteRefusal(409, CLOSED_SPRINT, SPRINT_IS_COMPLETED);
};

/* A form, an inbox, a repeat, an import or an automation goes on naming its list after that sprint was completed. Nobody
 * is there to choose another, so its new task goes to the backlog. Answers the list to use, or null to keep the one named. */
const backlogInstead = async (companyId, projectId, sprintId, user) => {
    if (!OBJECT_ID.test(String(sprintId || '')) || !isCompleted(await sprintState(companyId, sprintId))) return null;
    // Required here: scrum.js requires the task layer.
    const { backlog, error } = await require('../../Sprints/scrum').ensureBacklog(companyId, String(projectId), user);
    if (!backlog) logger.error(`new task for completed sprint ${sprintId}, no backlog: ${error}`);
    return backlog || null;
};

const placeOffCompletedSprint = async (companyId, data, user) => {
    if (data.mainChat || data.ParentTaskId) return;
    const backlog = await backlogInstead(companyId, data.ProjectID, data.sprintId, user);
    if (!backlog) return;
    delete data.folderObjId;
    Object.assign(data, (await sprintPlacementOf(companyId, backlog)).set);
};

module.exports = { refuseCompletedSprint, backlogInstead, placeOffCompletedSprint, SPRINT_IS_COMPLETED };
