const setStatus = require('./actions/setStatus');
const setPriority = require('./actions/setPriority');
const addComment = require('./actions/addComment');
const createSubtaskAction = require('./actions/createSubtask');
const runAgent = require('./actions/runAgent');
const assignTask = require('./actions/assignTask');
const notify = require('./actions/notify');
const setEpicStatus = require('./actions/setEpicStatus');
const { COMPARISON_OPS, CHANGE_OPS, LOGICAL_OPS } = require('./expression');
const { STATUS_TYPES } = require('../helpers/statusConditions');
const { EPIC_STATUSES } = require('../../Epics/helpers/epicRules');
const timeTrigger = require('../../Workflows/timeTrigger');
const workflowEngine = require('../../Workflows/flag');

// The manifest the builder UI renders itself from.
//
// This is the load-bearing idea of the whole feature: if the Vue builder draws
// its forms from this document, shipping a new action is one file here and zero
// frontend changes. If instead each action needs a hand-written form, the action
// library stops growing at about a dozen — which is the state the old stub was in.

const ACTIONS = [setStatus, setPriority, addComment, createSubtaskAction, assignTask, notify, runAgent, setEpicStatus];
const ACTIONS_BY_KEY = new Map(ACTIONS.map((a) => [a.key, a]));

/* Event types the bus can emit today, with whether they carry a field diff.
 * `hasDiff:false` on a trigger means a `changedTo` condition can never match, and
 * the rule validator uses that to reject the pairing at save time. */
const TRIGGERS = [
    { key: 'task.created', label: 'Task is created', entity: 'task', hasDiff: false },
    { key: 'task.status_changed', label: 'Task status changes', entity: 'task', hasDiff: true },
    { key: 'task.assignee_changed', label: 'Task assignee changes', entity: 'task', hasDiff: true },
    { key: 'task.priority_changed', label: 'Task priority changes', entity: 'task', hasDiff: true },
    { key: 'task.lead_changed', label: 'Task lead changes', entity: 'task', hasDiff: true },
    { key: 'task.due_date_changed', label: 'Task due date changes', entity: 'task', hasDiff: true },
    { key: 'task.renamed', label: 'Task is renamed', entity: 'task', hasDiff: true },
    { key: 'task.sprint_changed', label: 'Task moves sprint', entity: 'task', hasDiff: true },
    { key: 'task.updated', label: 'Task is updated (any field)', entity: 'task', hasDiff: true },
    // Neither is a write: engine/dueDateTrigger publishes the first on a schedule,
    // engine/subtaskTrigger the second when a parent's last open subtask closes.
    { key: 'task.due_date_passed', label: 'Task due date passes', entity: 'task', hasDiff: false },
    { key: 'task.subtasks_all_done', label: 'All subtasks of a task are done', entity: 'task', hasDiff: false },
    // engine/epicTrigger, on a task of an epic whose last open task closed, left or was deleted.
    { key: 'task.epic_tasks_all_done', label: 'All tasks of an epic are done', entity: 'task', hasDiff: false },
    // Published by Modules/Forms when a public submission is recorded. `actsOn`
    // is the task the submission filed, which is why task actions are usable on
    // a form rule at all — a submission that files no task carries no task, and
    // a task action on one fails as a missing entity.
    { key: 'form.submitted', label: 'Form is submitted', entity: 'form', actsOn: 'task', hasDiff: false },
];

/* A schedule is a trigger too, and it belongs in this list rather than in one of
 * its own — the builder, the validator and the rule sentence all read from here.
 * It carries `kind: 'time'`, because nothing publishes it: what fires a due
 * schedule is the workflow engine, so it is offered only while that is on. */
const TIME_TRIGGERS = [
    {
        key: timeTrigger.EVENT,
        label: 'On a schedule',
        entity: 'schedule',
        hasDiff: false,
        kind: 'time',
        schema: {
            every: { type: 'select', label: 'Every', options: timeTrigger.EVERY, required: true },
            at: { type: 'time', label: 'At (UTC)' },
            weekday: { type: 'number', label: 'Day of the week' },
            minute: { type: 'number', label: 'Minute of the hour' },
        },
    },
];

const availableTriggers = () => (workflowEngine.enabled() ? TRIGGERS.concat(TIME_TRIGGERS) : TRIGGERS);

/* Fields a condition may read, with the operators that make sense for each — so
 * the builder offers "is empty" for assignees and "greater than" for subtask
 * counts, rather than every operator against every field. */
const CONDITION_FIELDS = [
    // A named status is held by `<projectId>:<key>` refs (helpers/statusConditions), a list because one name is a different key per project.
    { field: 'statusRef', label: 'Status', type: 'status', ops: ['in', 'notIn', 'changed', 'changedTo', 'changedFrom'] },
    { field: 'statusType', label: 'Status type', type: 'select', options: STATUS_TYPES, ops: ['eq', 'neq', 'changed', 'changedTo', 'changedFrom'] },
    { field: 'Task_Priority', label: 'Priority', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH'], ops: ['eq', 'neq', 'in', 'notIn', 'changed', 'changedTo', 'changedFrom'] },
    { field: 'taskType', label: 'Task type', type: 'task_type', ops: ['eq', 'neq', 'in', 'notIn'] },
    { field: 'AssigneeUserId', label: 'Assignees', type: 'user_multi', ops: ['contains', 'empty', 'notEmpty', 'changed'] },
    { field: 'Task_Leader', label: 'Task lead', type: 'user', ops: ['eq', 'neq', 'empty', 'notEmpty', 'changed'] },
    { field: 'TaskName', label: 'Title', type: 'text', ops: ['contains', 'eq', 'neq', 'changed'] },
    { field: 'isParentTask', label: 'Is a parent task', type: 'boolean', ops: ['eq'] },
    { field: 'epicStatus', label: 'Epic status', type: 'select', options: EPIC_STATUSES, ops: ['eq', 'neq', 'empty', 'notEmpty'] },
];

/* Fields a `form.submitted` condition may read. Kept out of CONDITION_FIELDS so
 * the task builder is not offered a form id to compare against; `answers.<id>`
 * is per-form, so the form screen supplies those from its own questions. */
const FORM_CONDITION_FIELDS = [
    { field: 'formId', label: 'Form', type: 'text', ops: ['eq', 'neq', 'in', 'notIn'] },
    { field: 'formTitle', label: 'Form title', type: 'text', ops: ['eq', 'neq', 'contains'] },
    { field: 'taskId', label: 'Filed a task', type: 'text', ops: ['empty', 'notEmpty'] },
    { field: 'answers', label: 'Answer', type: 'answer_map', ops: ['eq', 'neq', 'contains', 'in', 'notIn', 'empty', 'notEmpty'] },
];

/* Strip the run function — the manifest is data for the client, and shipping a
 * function reference would only serialise as null anyway. */
const describeAction = (action) => ({
    key: action.key,
    label: action.label,
    appliesTo: action.appliesTo,
    scopes: action.scopes,
    schema: action.schema,
});

const manifest = () => ({
    triggers: availableTriggers(),
    conditionFields: CONDITION_FIELDS,
    conditionFieldsByEntity: { task: CONDITION_FIELDS, form: FORM_CONDITION_FIELDS },
    operators: { logical: LOGICAL_OPS, comparison: COMPARISON_OPS, change: CHANGE_OPS },
    actions: ACTIONS.map(describeAction),
});

const getAction = (key) => ACTIONS_BY_KEY.get(String(key)) || null;
const hasAction = (key) => ACTIONS_BY_KEY.has(String(key));
const actionKeys = () => ACTIONS.map((a) => a.key);
const getTrigger = (key) => availableTriggers().find((t) => t.key === String(key)) || null;

module.exports = { manifest, getAction, hasAction, actionKeys, getTrigger, availableTriggers, describeAction, TRIGGERS, TIME_TRIGGERS, CONDITION_FIELDS, FORM_CONDITION_FIELDS };
