const mongoose = require('mongoose');
const registry = require('./registry');
const routeWrites = require('./routeWrites');
const projectPolicy = require('./projectPolicy');
const actionChoices = require('./actionChoices');
const masterRules = require('./masterRules');
const audit = require('./agentAudit');
const { resolveActor, isAgent, attribution } = require('./actor');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { readableTaskIds } = require('../Tasks/helpers/taskWritePlacement');
const { canReadProject, fieldsOf } = require('../../Config/projectAccess');
const { refuse } = require('./personDecides');
const { runForAgentOf } = require('../../Config/agentRequest');
const { runAs, markOf } = require('./actingAgent');
const { CHAT_SCOPE } = require('../../Config/mcpOAuth');
const { holdsGrant } = require('../Mcp/manageFlag');
const dataFlag = require('../Mcp/dataFlag');
const { DIRECT, CHANNEL, conversationOf } = require('../Comments/helpers/conversation');

// Middleware that applies the registry to the ordinary REST routes when the
// caller is an agent token. Humans pass straight through — the guard never
// changes what the web app can do.

const OBJECT_ID = /^[a-f0-9]{24}$/i;

const withActor = (fn) => async (req, res, next) => {
    try {
        if (!req.apiToken && !req.agentRun) return next();
        const actor = req.agentActor || await resolveActor(req);
        req.agentActor = actor;
        if (!isAgent(actor)) return next();
        return await fn(req, res, next, actor);
    } catch (e) {
        logger.error(`agent guard: ${e.message}`);
        return res.status(500).json({ status: false, message: 'Agent guard failed.' });
    }
};

const idText = (value) => {
    const named = value && typeof value === 'object' ? (value.id || value._id) : value;
    return typeof named === 'string' && OBJECT_ID.test(named.trim()) ? named.trim().toLowerCase() : '';
};

const storedRow = (companyId, type, id, fields) => (idText(id)
    ? MongoDbCrudOpration(companyId, { type, data: [{ _id: new mongoose.Types.ObjectId(idText(id)) }, fields] }, 'findOne')
    : null);

/* The project of a task the person behind the token can open; a task they cannot open reads as a missing one. */
const projectOfTask = async (companyId, uid, taskId) => {
    if (!(await readableTaskIds(companyId, uid, [idText(taskId)])).length) return '';
    const task = await storedRow(companyId, SCHEMA_TYPE.TASKS, taskId, { ProjectID: 1 });
    return task && task.ProjectID ? String(task.ProjectID).toLowerCase() : '';
};

const flatStatus = (row) => (row && row.convertStatus ? row.convertStatus : row);

/* A status is judged as its project defines it, whatever type and name the body gives it. */
const storedStatus = async (companyId, projectId, statusKey) => {
    const project = await storedRow(companyId, SCHEMA_TYPE.PROJECTS, projectId, { taskStatusData: 1 });
    const rows = ((project && project.taskStatusData) || []).map(flatStatus).filter(Boolean);
    const row = statusKey === undefined || statusKey === null ? null : rows.find((status) => String(status.key) === String(statusKey));
    return row ? { statusType: row.type, name: row.name } : {};
};

const fields = (...names) => (body, { taskId }) => ({ action: 'task.update', params: { taskId, fields: Object.fromEntries(names.map((name) => [name, 1])) } });

const ARCHIVE_ACTIONS = { 0: 'task.restore', 2: 'task.archive' };

/* The registry key, or keys, each task action is; every one must be allowed. An action absent here is refused. */
const TASK_PATCH_ACTIONS = {
    updateStatus: async (body, { companyId, uid, taskId }) => {
        const sent = body.newStatus && typeof body.newStatus === 'object' ? body.newStatus : {};
        const stored = await storedStatus(companyId, await projectOfTask(companyId, uid, taskId), sent.statusKey);
        return [stored, { statusType: sent.statusType, name: sent.status && sent.status.text }]
            .map((status) => ({ action: 'task.status.set', params: { taskId, status } }));
    },
    updateAssignee: (body, { taskId }) => ({ action: 'task.assign', params: { taskId } }),
    updatePriority: fields('Task_Priority'),
    updateDueDate: fields('DueDate'),
    updateStartDate: fields('startDate'),
    updateStartDateAndDueDate: fields('startDate', 'DueDate'),
    updateDates: fields('startDate', 'DueDate'),
    updateDescription: fields('description'),
    updateTaskName: fields('TaskName'),
    updatePoints: fields('points'),
    updateFlag: fields('flagged'),
    updateTaskTotalEstimate: fields('totalEstimatedTime'),
    updateChecklists: fields('checklistArray'),
    updateTags: fields('tagsArray'),
    moveTask: async (body, { companyId, uid, taskId }) => {
        const home = await projectOfTask(companyId, uid, taskId);
        const stays = Boolean(home) && idText(body.projectData && body.projectData.id) === home;
        return { action: stays ? 'task.sprint.move' : 'task.move', params: { taskId } };
    },
    updateArchiveDelete: (body, { taskId }) => ({ action: ARCHIVE_ACTIONS[body.deletedStatusKey === undefined ? 0 : body.deletedStatusKey] || 'task.delete', params: { taskId } }),
};

const taskPatchChecks = async (body, at) => {
    const name = typeof body.action === 'string' ? body.action : '';
    if (!Object.hasOwn(TASK_PATCH_ACTIONS, name)) return [{ action: `tasks.${name || 'unknown'}`, params: { taskId: at.taskId } }];
    return [].concat(await TASK_PATCH_ACTIONS[name](body, at));
};

/* An action behind a flag reaches a task through its MCP tool alone, where the token's grant, the
 * workspace's proposal policy and the undo record apply; a task route has none of the three. */
const evaluateOnRoute = (action, params) => {
    const check = registry.evaluate(action, params);
    if (check.allowed && !registry.ACTIONS.includes(check.action)) return { allowed: false, reason: `An agent is not allowed to do this (${action}). The person has to do it in AlianHub.` };
    return check;
};

/* A write the route leaves to an agent as its person may (./routeWrites) passes: the route's own guards are the
 * person's rule. Anything else is judged as on every guarded route. */
const evaluateTaken = (action, params) => {
    const taken = routeWrites.get(action);
    return taken ? { allowed: true, reason: '', action: taken } : evaluateOnRoute(action, params);
};

const TASK_PARAMS = ['taskId', 'relatedTaskId'];
const PROJECT_PARAMS = ['projectId', 'listProjectId'];

/* What the person behind the token cannot open reads as what is not there: the project's rule is asked of neither,
 * so its answer says nothing of a project they cannot open and takes no place in that project's count. */
const withinReach = async (companyId, uid, params) => {
    const seen = { ...params };
    const open = new Set(await readableTaskIds(companyId, uid, TASK_PARAMS.map((name) => idText(seen[name])).filter(Boolean)));
    TASK_PARAMS.filter((name) => seen[name] !== undefined && !open.has(idText(seen[name]))).forEach((name) => { delete seen[name]; });
    for (const name of PROJECT_PARAMS.filter((key) => seen[key] !== undefined)) {
        const id = idText(seen[name]);
        if (!id || !(await canReadProject(companyId, uid, id)).allowed) delete seen[name];
    }
    return seen;
};

/* A route cannot file a proposal, so what a project holds for a person is refused here and named as the MCP tool's to file. */
const heldOnRoute = (rule) => (rule.decision === projectPolicy.DECISION.PROPOSE ? `${rule.reason}, and a route cannot propose one: the agent's MCP tool files it for approval` : rule.reason);

const plain = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
const named = (value) => [].concat(value === undefined || value === null ? [] : value).map((entry) => idText(entry) || String(entry || '')).filter(Boolean);

/* What a task an agent files may carry besides where it lands: the fields task.update lets it write afterwards. */
const FILED_FIELDS = new Set([
    ...registry.get('task.update').fields,
    'CompanyId', 'ProjectID', 'sprintId', 'sprintArray', 'folderObjId', 'ParentTaskId', 'isParentTask',
    'status', 'statusKey', 'statusType', 'TaskType', 'TaskTypeKey', 'AssigneeUserId', 'Task_Leader', 'watchers', 'deletedStatusKey',
]);
const OPENING_STATUS_TYPE = 'default_active';

/* The project a new task names, when the person behind the token can open it; one they cannot open reads as a missing one. */
const openProjectOf = async (companyId, uid, projectId) => {
    if (!idText(projectId) || !(await canReadProject(companyId, uid, idText(projectId))).allowed) return null;
    return storedRow(companyId, SCHEMA_TYPE.PROJECTS, projectId, { taskStatusData: 1, taskTypeCounts: 1 });
};

/* The fields of a new task that task.create does not cover: someone assigned, led or watching other than the
 * person behind the token, a status other than the project's opening one, a type other than its first. */
const fieldsBeyondFiling = async (companyId, uid, data) => {
    const beyond = Object.keys(data).filter((field) => !FILED_FIELDS.has(field));
    if (named(data.AssigneeUserId).length) beyond.push('AssigneeUserId');
    ['Task_Leader', 'watchers'].forEach((field) => { if (named(data[field]).some((id) => id !== String(uid).toLowerCase())) beyond.push(field); });
    if (data.deletedStatusKey !== undefined && data.deletedStatusKey !== 0) beyond.push('deletedStatusKey');

    const sentStatus = plain(data.status);
    const statusKey = data.statusKey === undefined ? sentStatus.key : data.statusKey;
    const sentTypes = [data.statusType, sentStatus.type].filter((type) => type !== undefined);
    const namesStatus = statusKey !== undefined || sentTypes.length > 0 || data.status !== undefined;
    const namesType = data.TaskType !== undefined || data.TaskTypeKey !== undefined;
    if (!namesStatus && !namesType) return beyond;

    const project = await openProjectOf(companyId, uid, data.ProjectID);
    const statuses = ((project && project.taskStatusData) || []).map(flatStatus).filter(Boolean);
    const stored = statuses.find((status) => String(status.key) === String(statusKey));
    const opening = Boolean(stored) && stored.type === OPENING_STATUS_TYPE && sentTypes.every((type) => type === OPENING_STATUS_TYPE)
        && (sentStatus.key === undefined || String(sentStatus.key) === String(statusKey));
    if (namesStatus && !opening) beyond.push('status');

    const [firstType] = (project && project.taskTypeCounts) || [];
    const sameType = Boolean(firstType)
        && (data.TaskTypeKey === undefined || String(data.TaskTypeKey) === String(firstType.key))
        && (data.TaskType === undefined || String(data.TaskType) === String(firstType.value));
    if (namesType && !sameType) beyond.push('TaskType');
    return beyond;
};

const taskCreateChecks = async (req, body, companyId) => {
    const data = plain(body.data);
    const kind = idText(data.ParentTaskId) ? 'subtask' : 'task';
    const params = { projectId: idText(data.ProjectID), ...(kind === 'subtask' ? { taskId: idText(data.ParentTaskId) } : {}) };
    const beyond = await fieldsBeyondFiling(companyId, req.uid, data);
    if (!beyond.length) return { action: `${kind}.create`, params };
    return { action: `${kind}.add`, params: { ...params, fields: Object.fromEntries(beyond.map((field) => [field, 1])) } };
};

const RELATION_ROUTE_ACTIONS = { list: 'task.get', openBlockers: 'task.get', add: 'task.relation.add', remove: 'task.relation.remove' };

const relationChecks = (req, body) => {
    const name = typeof body.action === 'string' && Object.hasOwn(RELATION_ROUTE_ACTIONS, body.action) ? body.action : '';
    return { action: name ? RELATION_ROUTE_ACTIONS[name] : 'task.relation.unknown', params: { taskId: idText(body.taskId) } };
};

/* What a doc an agent drafts may carry, which is what page.draft takes. The company is here because clients
 * send it on every route; the page handlers take theirs from the header. */
const DRAFTED_PAGE_FIELDS = new Set(['title', 'projectId', 'linkedTasks', 'contentBlocks', 'createdByAgent', 'agentName', 'companyId', 'CompanyId']);

const pageCreateChecks = (req, body) => {
    const beyond = Object.keys(body).filter((field) => !DRAFTED_PAGE_FIELDS.has(field));
    if (Array.isArray(body.linkedTasks) && body.linkedTasks.length > 1) beyond.push('linkedTasks');
    const params = { projectId: idText(body.projectId) };
    if (!beyond.length) return { action: 'page.draft', params };
    return { action: 'page.create', params: { ...params, fields: Object.fromEntries(beyond.map((field) => [field, 1])) } };
};

/* What the handler answered, once it has: the handlers behind these routes answer most failures as HTTP 200
 * with `status: false`, so the HTTP status alone does not say whether the write happened. */
const answerOf = (res) => {
    const answer = {};
    ['send', 'json'].filter((name) => typeof res[name] === 'function').forEach((name) => {
        const original = res[name];
        res[name] = function answered(body, ...rest) {
            if (answer.body === undefined && body && typeof body === 'object' && !Buffer.isBuffer(body)) answer.body = body;
            return original.call(this, body, ...rest);
        };
    });
    return answer;
};

const failureOf = (res, answer) => {
    if (res.statusCode >= 400) return `HTTP ${res.statusCode}`;
    const body = answer.body || {};
    return body.status === false ? String(body.statusText || body.message || 'status false') : '';
};

/* `checksOf(req, body, companyId)` names the registry action, or actions, the request is; every one must be
 * allowed without a flag. A write is recorded, a read is not. */
const routeGuard = (checksOf, evaluate = evaluateOnRoute) => withActor(async (req, res, next, actor) => {
    const companyId = req.headers['companyid'] || '';
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const checks = [].concat(await checksOf(req, body, companyId));
    let writes = false;
    for (const { action, params } of checks) {
        const check = evaluate(action, params);
        if (!check.allowed) return refuse(req, res, actor, { action, reason: check.reason, params, entityId: params.taskId });
        writes = writes || Boolean(check.action.write);
    }
    if (!writes) return next();
    for (const { action, params } of checks) {
        const rule = await projectPolicy.ask({ companyId, actor, action, params: await withinReach(companyId, req.uid, params), applying: true, onRoute: true });
        if (rule.decision !== projectPolicy.DECISION.ACT) return refuse(req, res, actor, { action, reason: heldOnRoute(rule), params, entityId: params.taskId });
    }
    const [{ action, params }] = checks;
    let auditId;
    try {
        auditId = await audit.openAction(companyId, actor, { action, reason: 'via REST', params, entityId: params.taskId, ip: req.ip || '' });
    } catch (e) {
        return res.status(503).json({ status: false, message: e.message, statusText: audit.AUDIT_UNAVAILABLE });
    }
    const answer = answerOf(res);
    res.on('finish', () => {
        const failure = failureOf(res, answer);
        const settle = failure
            ? audit.failAction(companyId, auditId, failure)
            : audit.applyAction(companyId, auditId, { undo: null });
        settle.catch((e) => logger.error(`agent guard: ${e.message}`));
    });
    return next();
});

/* `taskIdOf(body)` is the task the route's own preparation will write. */
const taskPatchGuard = (taskIdOf) => routeGuard((req, body, companyId) => taskPatchChecks(body, { companyId, uid: req.uid, taskId: taskIdOf(body) }));
const taskCreateGuard = routeGuard(taskCreateChecks);
const relationGuard = routeGuard(relationChecks);

const pageCreateChecked = routeGuard(pageCreateChecks);

/* A doc an agent creates is its draft whatever the body says, so that a person signs it off. */
const pageCreateGuard = (req, res, next) => pageCreateChecked(req, res, () => {
    if (isAgent(req.agentActor)) req.agentDraft = { agentName: attribution(req.agentActor).label };
    return next();
});

/* For a write the route leaves to an agent as its person may: `checksOf` names the change and the task or project
 * it lands in, the project's rule for agents is asked of it as of the MCP tool for the same change, and it is recorded. */
const projectAsked = (checksOf) => routeGuard(checksOf, evaluateTaken);

/* For a write route the registry has no action for, or only one behind a flag: `action` names it in the refusal and
 * its audit row. `refusesAs` is read by the perimeter, which answers before a route is chosen. */
const agentsRefused = (action) => Object.assign(routeGuard(() => ({ action, params: {} })), { refusesAs: action });

/* For a read that makes what it does not find. An agent's request is marked before anything else on the route to
 * read alone; where there is nothing to read, the handler answers it through `req.refuseMaking`, as `action` refused. */
const agentsReadAlone = (action) => {
    const refused = agentsRefused(action);
    return Object.assign(withActor((req, res, next) => {
        req.refuseMaking = () => refused(req, res, () => {});
        return next();
    }), { refusesAs: action });
};

/* The reminder an agent sets is the registry's: on a task its person can open, in that task's project. Any other,
 * one with no task or with a task that is hidden or missing alike, is a person's to set. */
const reminderChecks = async (req, body, companyId) => {
    const taskId = idText(body.taskId);
    const home = taskId ? await projectOfTask(companyId, req.uid, taskId) : '';
    const inItsProject = body.projectId === undefined || idText(body.projectId) === home;
    return home && inItsProject ? { action: 'reminder.create', params: { taskId } } : { action: 'reminder.manage', params: {} };
};

const reminderCreateGuard = routeGuard(reminderChecks);

/* What the project update takes from an agent, as its person may: what the project is called and says, when it is
 * due, where the work came from, what is attached to it, and the person's own marks on it. */
const AGENT_PROJECT_FIELDS = new Set([
    'ProjectName', 'Description', 'description', 'descriptionBlock', 'projectIcon', 'DueDate', 'dueDateDeadLine', 'StartDate', 'EndDate',
    'source', 'proposalId', 'skills', 'attachments', 'customField', 'checklistArray', 'favouriteTasks', 'watchers',
]);

/* An agent puts a tag the project has on a task; the list of tags itself shows on every task of the project. */
const PROJECT_TAGS_EDIT = 'project.tags.edit';

/* Every other field is a person's to change. These are refused under the name of what they are: where the project
 * sits (the trash, the archive and the way back, its open or closed state), who is on it and which rules it follows,
 * how it is billed, its task types, the tags its tasks choose from, and the statuses and saved views an agent
 * proposes through its MCP tools. */
const PROJECT_FIELD_ACTIONS = {
    deletedStatusKey: 'project.delete', status: 'project.status.set', statusType: 'project.status.set',
    AssigneeUserId: 'member.remove', LeadUserId: 'member.remove',
    isPrivateSpace: 'permissions.edit', isGlobalPermission: 'permissions.edit',
    ProjectType: 'billing.project', ProjectCurrency: 'billing.project', BillingPeriod: 'billing.project',
    taskStatusData: 'project.setup', TemplateTaskStatusId: 'project.setup', projectStatusData: 'project.setup', projectStatusTemplateId: 'project.setup',
    taskTypeCounts: 'task_types.edit', TaskTypeTemplateId: 'task_types.edit',
    tagsArray: PROJECT_TAGS_EDIT,
    ProjectRequiredComponent: 'view.create', ProjectRequiredDefaultComponent: 'view.create', viewColumn: 'view.create',
};
/* A field in neither list is a setting of the project, so one added later is closed to an agent until it is listed. */
const PROJECT_SETTINGS = 'project.settings';
const projectFieldRefused = Object.fromEntries([...new Set([...Object.values(PROJECT_FIELD_ACTIONS), PROJECT_SETTINGS])].map((action) => [action, agentsRefused(action)]));

const projectUpdateGuard = (req, res, next) => {
    const held = fieldsOf(req.body && req.body.updateObject).find((field) => !AGENT_PROJECT_FIELDS.has(field));
    if (held === undefined) return next();
    return projectFieldRefused[Object.hasOwn(PROJECT_FIELD_ACTIONS, held) ? PROJECT_FIELD_ACTIONS[held] : PROJECT_SETTINGS](req, res, next);
};

/* Chat is given to a token by name, and the grant unlocks nothing while the tools it belongs to are off. */
const holdsChat = (token) => dataFlag.enabled() && holdsGrant(token, CHAT_SCOPE);

const CHAT_REFUSED = { [DIRECT]: 'chat.direct', [CHANNEL]: 'chat.channel' };

/* An agent never reads or writes a direct message, and a channel only with a token that was given chat. A task's own
 * thread stays the agent's as its person may. `threadOf(req, companyId)` is the comment thread the route reads or
 * writes, the kind of conversation when the route is about one kind alone, or null when it names neither. */
const chatGuard = (threadOf) => withActor(async (req, res, next, actor) => {
    const companyId = req.headers['companyid'] || '';
    const named = await threadOf(req, companyId);
    const kind = named && typeof named === 'object' ? await conversationOf(companyId, named) : named;
    const held = kind === DIRECT || (kind === CHANNEL && !holdsChat(req.apiToken));
    if (!held) return next();
    return refuse(req, res, actor, { action: CHAT_REFUSED[kind], reason: `An agent is not allowed to do this (${CHAT_REFUSED[kind]}). The person has to do it in AlianHub.`, params: {} });
});

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const WORD = /^[a-z][a-z-]*$/;
const sourcesAlone = (body) => Object.keys(body).length === 1 && body.sources !== undefined;

/* The action each goal write is, by its method and its path below the goal routes, `:id` standing for an id. */
const GOAL_WRITES = {
    'POST /': 'goal.create',
    'PATCH /:id': 'goal.update',
    'POST /:id/archive': 'goal.archive',
    'POST /:id/restore': 'goal.restore',
    'POST /:id/targets': 'goal.target.add',
    'PATCH /:id/targets/:id': (body) => (sourcesAlone(body) ? ['goal.target.sources.add', 'goal.target.sources.remove'] : 'goal.target.edit'),
    'DELETE /:id/targets/:id': 'goal.target.remove',
    'PUT /:id/targets/:id/value': 'goal.target.set',
};

/* A goal write that is not listed is still judged, under the name of its last word, so a route added later is
 * closed to an agent token until it is given an action here. */
const goalChecks = (req, body) => {
    const segments = String(req.url || '').split('?')[0].split('/').filter(Boolean);
    const ids = segments.filter((segment) => OBJECT_ID.test(segment));
    const listed = GOAL_WRITES[`${req.method} /${segments.map((segment) => (OBJECT_ID.test(segment) ? ':id' : segment)).join('/')}`];
    const last = segments[segments.length - 1] || '';
    const actions = listed ? [].concat(typeof listed === 'function' ? listed(body) : listed) : [`goal.${WORD.test(last) ? last : 'write'}`];
    const params = { ...(ids[0] ? { goalId: ids[0] } : {}), ...(ids[1] ? { targetId: ids[1] } : {}) };
    return actions.map((action) => ({ action, params }));
};

const goalWriteGuard = routeGuard(goalChecks);

/* Mounted on the goal routes' prefix, so it runs before every handler under it. */
const goalGuard = (req, res, next) => (READ_METHODS.has(req.method) ? next() : goalWriteGuard(req, res, next));

/* The perimeter: paths no agent token may reach whatever the body says. These
 * correspond to the actions absent from the registry. */
const PERIMETER = [
    { test: (m) => m === 'DELETE', action: 'delete' },
    { test: (m, p) => /\/company\/delete|\/project-close|\/projectClose/i.test(p), action: 'project.delete' },
    { test: (m, p) => /\/api\/v2\/tasks\/bulk|mergeDuplicate/i.test(p), action: 'task.delete' },
    { test: (m, p) => /chargebee|subscription|invoice|billing|milestone|refundamount|paymentplan|customer-update/i.test(p), action: 'billing.*' },
    { test: (m, p) => m !== 'GET' && /\/api\/v1\/members|\/teams|\/company-invitation|\/root-members/i.test(p), action: 'member.remove' },
    // The same handler as /company-invitation. POST on this path and on /find below it are reads.
    { test: (m, p) => m === 'PUT' && /\/api\/v1\/admin\/company$/i.test(p), action: 'workspace.settings' },
    { test: (m, p) => m !== 'GET' && /securityPermissions|\/setting\/roles|\/sso\/|\/scim\//i.test(p), action: 'permissions.edit' },
    { test: (m, p) => m !== 'GET' && /\/projectRules\/|\/importSettings(ProjectFunction)?$/i.test(p), action: 'permissions.edit' },
    { test: (m, p) => m !== 'GET' && /\/manageTrackerUserPermission/i.test(p), action: 'member.seat' },
    { test: (m, p) => m !== 'GET' && /\/sendInvitationEmail|\/importUser$/i.test(p), action: 'member.invite' },
    { test: (m, p) => /\/deploy|\/git\/merge/i.test(p), action: 'deploy.production' },
    { test: (m, p) => m !== 'GET' && /\/api\/v2\/api-tokens/i.test(p) && !/\/me$/.test(p), action: 'token.manage' },
];

/* The name the route's own guard refuses an agent under, or '' where the route has none. */
const ownRefusalOf = (req, path) => {
    try {
        const router = req.app && (req.app._router || req.app.router);
        const method = String(req.method || '').toLowerCase();
        const layer = ((router && router.stack) || []).find((entry) => entry.route && entry.route.methods[method] && entry.match(path));
        const guard = layer && layer.route.stack.map((entry) => entry.handle).find((handle) => handle && handle.refusesAs);
        return guard ? guard.refusesAs : '';
    } catch (e) {
        return '';
    }
};

const WEB_READS = new Set(['GET', 'HEAD']);
const READ_ACTION = 'task.get';

/* Why the workspace's master rules (./masterRules.js) keep an agent from reading through the web API, or ''. "Ask first"
 * refuses too: a read cannot wait for a yes. */
const readRuledOut = async (req, actor, path) => {
    if (!WEB_READS.has(req.method) || !/^\/api\//.test(path)) return '';
    const companyId = String(req.headers['companyid'] || '');
    if (!companyId) return '';
    const chosen = actionChoices.choiceFor({ name: actor.agentName || '' }, READ_ACTION, (await masterRules.read(companyId)).limits);
    return chosen.choice === actionChoices.CHOICE.SELF ? '' : chosen.reason;
};

const agentPerimeter = withActor(async (req, res, next, actor) => {
    const path = String(req.originalUrl || req.path || '').split('?')[0];
    const hit = PERIMETER.find((r) => r.test(req.method, path));
    if (!hit) {
        const ruledOut = await readRuledOut(req, actor, path);
        if (ruledOut) return refuse(req, res, actor, { action: READ_ACTION, reason: ruledOut, params: {} });
        if (req.apiToken) req.agentMark = markOf(actor, actor.userId);
        return runForAgentOf(actor.userId, { chat: holdsChat(req.apiToken) }, () => runAs(req.agentMark, next));
    }
    const body = req.body || {};
    const removal = `${/task/i.test(path) ? 'task' : 'project'}.delete`;
    const refusedAs = (action, named = action) => refuse(req, res, actor, { action, reason: `An agent is not allowed to do this (${named}). The person has to do it in AlianHub.`, params: {} });
    if (hit.action === 'delete') return refusedAs(ownRefusalOf(req, path) || removal);
    if (body.action === 'deleteTask') return refusedAs('task.delete', removal);
    return refusedAs(hit.action);
});

module.exports = { taskPatchGuard, taskCreateGuard, relationGuard, pageCreateGuard, goalGuard, projectUpdateGuard, agentsRefused, agentsReadAlone, projectAsked, reminderCreateGuard, chatGuard, agentPerimeter, TASK_PATCH_ACTIONS, PROJECT_TAGS_EDIT };
