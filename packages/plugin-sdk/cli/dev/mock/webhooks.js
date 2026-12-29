import { randomBytes } from 'node:crypto';
import { hookSpecOf } from '../../../rules/manifest.cjs';
import { HOOK_PERMISSIONS } from '../../advice.js';
import { refusal } from './errors.js';
import { postSigned, receiverOf } from './signed.js';

export const TEST_EVENT = 'plugin.test';
const DELIVERY_TIMEOUT_MS = 8000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/* What each event changes on the mock task: the fields AlianHub names, and how they were before. */
const TASK_CHANGES = {
    'task.created': { changedFields: [] },
    'task.status_changed': { changedFields: ['status', 'statusType', 'statusKey'], before: { statusType: 'default_active', statusKey: 1 } },
    'task.assignee_changed': { changedFields: ['AssigneeUserId'], before: { AssigneeUserId: [] } },
    'task.priority_changed': { changedFields: ['Task_Priority'], before: { Task_Priority: 'LOW' } },
    'task.due_date_changed': { changedFields: ['DueDate'], before: { DueDate: null } },
    'task.updated': { changedFields: ['description'], before: {} },
};

const familyOf = (event) => event.split('.')[0];

function newDeliveryId(now = Date.now()) {
    let time = '';
    for (let rest = now; time.length < 10; rest = Math.floor(rest / 32)) time = CROCKFORD[rest % 32] + time;
    return time + [...randomBytes(16)].map((byte) => CROCKFORD[byte % 32]).join('');
}

const taskData = (task) => ({
    _id: task._id,
    TaskKey: task.TaskKey,
    TaskName: task.TaskName,
    statusType: task.statusType,
    statusKey: task.status.key,
    Task_Priority: task.Task_Priority,
    AssigneeUserId: task.AssigneeUserId,
    Task_Leader: task.AssigneeUserId[0],
    DueDate: task.DueDate,
    startDate: null,
    taskType: null,
    isParentTask: true,
    ParentTaskId: null,
    ProjectID: task.ProjectID,
    sprintId: task.sprintId,
    epicId: null,
    deletedStatusKey: 0,
});

function changeOf(event, { tasks, comments, projects }) {
    const [task] = tasks;
    if (event === TEST_EVENT) return { entity: null, scope: null, data: { message: 'A test delivery from AlianHub.' } };
    if (familyOf(event) === 'task') {
        const { changedFields, before } = TASK_CHANGES[event];
        const data = taskData(task);
        return {
            entity: { kind: 'task', id: task._id, key: task.TaskKey },
            scope: { projectId: task.ProjectID, sprintId: task.sprintId },
            data,
            changedFields,
            previous: before ? { ...data, ...before } : null,
        };
    }
    if (familyOf(event) === 'comment') {
        const [comment] = comments;
        return {
            entity: { kind: 'comment', id: comment._id },
            scope: { projectId: comment.projectId, sprintId: task.sprintId },
            data: { _id: comment._id, projectId: comment.projectId, sprintId: task.sprintId, taskId: comment.taskId, isDeleted: false },
        };
    }
    const id = `9${'0'.repeat(22)}1`;
    return {
        entity: { kind: 'page', id },
        scope: { projectId: projects[0]._id, sprintId: null },
        data: { _id: id, ids: [id], ProjectID: projects[0]._id, visibility: 'project', createdByAgent: false, deletedStatusKey: 0 },
    };
}

/** The events a person can send from the mock page: a test, and what the manifest asks for that AlianHub sends. */
export const sendableEvents = (manifest) => [TEST_EVENT, ...hookSpecOf(manifest).events.filter((event) => familyOf(event) !== 'project')];

export async function sendWebhook({ event, manifest, workspace, secret, locate }) {
    const { webhookUrl } = hookSpecOf(manifest);
    if (!webhookUrl) throw refusal('no_webhook', 'manifest.json has no hooks.webhookUrl.');
    if (!sendableEvents(manifest).includes(event)) throw refusal('invalid_request', `hooks.events in manifest.json does not name "${event}".`);
    const needs = HOOK_PERMISSIONS[familyOf(event)];
    if (needs && !(manifest.permissions || []).includes(needs)) throw refusal('permission_denied', `AlianHub sends ${event} only to an app with the permission ${needs}.`);

    const deliveryId = newDeliveryId();
    const { entity, scope, data, changedFields = [], previous = null } = changeOf(event, workspace);
    return postSigned({
        url: receiverOf(webhookUrl, locate),
        secret,
        timeoutMs: DELIVERY_TIMEOUT_MS,
        headers: {
            'X-AlianHub-Event': event,
            'X-AlianHub-Plugin': manifest.id,
            'X-AlianHub-Delivery': deliveryId,
            'X-AlianHub-Delivery-Attempt': '1',
        },
        body: {
            deliveryId,
            event,
            occurredAt: new Date().toISOString(),
            pluginId: manifest.id,
            companyId: workspace.companyId,
            actor: { userId: workspace.userId, kind: 'user' },
            entity,
            scope,
            data,
            changedFields,
            previous,
        },
    });
}
