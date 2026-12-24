const { getTask, ruleOwner, recordAutomationAudit, DeterministicError } = require('../tools');
const { EPIC_STATUSES, EPIC_WRITE_PERMISSION } = require('../../../Epics/helpers/epicRules');
const { changeEpicStatus, REFUSAL } = require('../../../Epics/helpers/epicStatusChange');
const { evaluatePermission, isWritable } = require('../../../../Config/permissionGuard');

const NO_EPIC = 'the task has no epic';

/* An epic is changed by whoever may create its project's tasks, so the rule's owner must hold that right. */
const ownerMayChangeEpics = async (companyId, ownerId, projectId) => Boolean(ownerId && projectId)
    && isWritable(await evaluatePermission(companyId, ownerId, EPIC_WRITE_PERMISSION, { projectId: String(projectId), strict: true }).catch(() => null));

module.exports = {
    key: 'set_epic_status',
    label: 'Change the status of the task\'s epic',
    appliesTo: ['task'],
    scopes: ['task.update'],
    schema: {
        status: { type: 'select', label: 'Epic status', required: true, options: EPIC_STATUSES },
    },
    async run({ companyId, entity, config, context }) {
        const status = String(config.status || '');
        if (!EPIC_STATUSES.includes(status)) {
            throw new DeterministicError(`status must be one of ${EPIC_STATUSES.join(', ')} — got "${config.status}"`);
        }
        const task = await getTask(companyId, entity.id);
        if (!task.epicId) return { changed: false, skipped: NO_EPIC };
        const ownerId = context.actingUserId || await ruleOwner(companyId, context.ruleId);
        if (!(await ownerMayChangeEpics(companyId, ownerId, task.ProjectID))) {
            throw new DeterministicError('the rule\'s owner may not create tasks in this project, so it may not change its epics');
        }
        const result = await changeEpicStatus(companyId, String(task.epicId), status);
        if (result.refusal === REFUSAL.ARCHIVED) throw new DeterministicError('the task\'s epic is archived');
        if (result.refusal) throw new DeterministicError('the task\'s epic was not found');
        if (result.changed) {
            recordAutomationAudit(companyId, context, {
                action: 'automation.epic.set_status',
                entityType: 'epic',
                entityId: String(result.epic._id),
                entityName: result.epic.name || '',
                meta: { runId: context.runId || null, ruleId: context.ruleId || null, taskId: String(task._id), from: result.from, to: status },
            });
        }
        return { changed: Boolean(result.changed), epicId: String(task.epicId), status };
    },
};
