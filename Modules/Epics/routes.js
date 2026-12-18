const ctrl = require('./controller');
const detail = require('./detailController');
const bulk = require('./bulkController');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { READ, requireProjectAccess, projectIdsFrom } = require('../../Config/projectAccess');
const { projectAsked } = require('../Agents/guard');

const ofEpic = projectIdsFrom({ records: [[SCHEMA_TYPE.EPICS, (req) => req.params.id]] });
const ofManyAssignment = projectIdsFrom({ records: [[SCHEMA_TYPE.TASKS, (req) => req.body && req.body.taskIds], [SCHEMA_TYPE.EPICS, (req) => req.body && req.body.epicId]] });
const ofAssignment = projectIdsFrom({ records: [[SCHEMA_TYPE.TASKS, (req) => req.body && req.body.taskId], [SCHEMA_TYPE.EPICS, (req) => req.body && req.body.epicId]] });

// The permission catalogue has no epic key until task 031, so an epic write needs what creating a
// task needs: a role left read-only in the project (a guest, by default) does not change its epics.
const TASK_CREATE = 'task.task_create';
const changesEpics = (projectIds, notFound) => requireProjectAccess({ projectIds, permissions: () => [TASK_CREATE], passMissing: () => true, notFound });
const EPIC_NOT_FOUND = 'Epic not found.';
const changesEpic = changesEpics(ofEpic, EPIC_NOT_FOUND);
const readsEpic = requireProjectAccess({ mode: READ, projectIds: ofEpic, notFound: EPIC_NOT_FOUND });

const text = (value) => (typeof value === 'string' ? value : '');
const ofNamedEpic = projectIdsFrom({ records: [[SCHEMA_TYPE.EPICS, (req) => req.body && req.body.epicId]] });
const first = async (projectIds, req) => (await projectIds(req))[0] || '';

const created = projectAsked((req, body) => ({ action: 'epic.create', params: { projectId: text(body.projectId) } }));
const updated = projectAsked(async (req) => ({ action: 'epic.update', params: { projectId: await first(ofEpic, req) } }));
const assignedMany = projectAsked(async (req) => ({ action: 'epic.assign', params: { projectId: await first(ofManyAssignment, req) } }));
const assigned = projectAsked(async (req, body) => ({ action: 'epic.assign', params: { taskId: text(body.taskId), projectId: await first(ofNamedEpic, req) } }));

exports.init = (app) => {
    app.post('/api/v2/epics/assign-many', bulk.limitAssignMany, changesEpics(ofManyAssignment), assignedMany, bulk.assignMany);
    app.post('/api/v2/epics/assign', changesEpics(ofAssignment), assigned, ctrl.assignTask);
    app.post('/api/v2/epics/:id/recount', changesEpic, updated, ctrl.recountEpic);
    app.post('/api/v2/epics/:id/archive', changesEpic, updated, ctrl.archiveEpic);
    app.post('/api/v2/epics/:id/restore', changesEpic, updated, ctrl.restoreEpic);
    app.post('/api/v2/epics/:id/links', changesEpic, updated, detail.addLink);
    app.delete('/api/v2/epics/:id/links/:linkId', changesEpic, detail.removeLink);
    app.get('/api/v2/epics/:id/summary', readsEpic, detail.epicSummary);
    app.get('/api/v2/epics/:id/tasks', readsEpic, detail.epicTasks);
    app.post('/api/v2/epics', changesEpics((req) => req.body && req.body.projectId), created, ctrl.createEpic);
    app.get('/api/v2/epics', requireProjectAccess({ mode: READ, projectIds: (req) => req.query && req.query.projectId }), ctrl.listEpics);
    app.get('/api/v2/epics/:id', readsEpic, ctrl.getEpic);
    app.put('/api/v2/epics/:id', changesEpic, updated, ctrl.updateEpic);
    app.delete('/api/v2/epics/:id', changesEpic, ctrl.deleteEpic);
}
