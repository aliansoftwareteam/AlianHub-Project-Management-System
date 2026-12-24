const { sprintState, isCompleted } = require('../../Sprints/helpers/completedSprint');
const { CLOSED_SPRINT } = require('../../Sprints/helpers/planningRules');
const { TaskWriteRefusal } = require('./taskWriteFields');

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const SPRINT_IS_COMPLETED = 'SPRINT_IS_COMPLETED';

/* The planning screen shows no completed sprint, so open work put into one is never seen again. */
const refuseCompletedSprint = async (companyId, sprintId) => {
    if (!OBJECT_ID.test(String(sprintId || ''))) return;
    if (isCompleted(await sprintState(companyId, sprintId))) throw new TaskWriteRefusal(409, CLOSED_SPRINT, SPRINT_IS_COMPLETED);
};

module.exports = { refuseCompletedSprint, SPRINT_IS_COMPLETED };
