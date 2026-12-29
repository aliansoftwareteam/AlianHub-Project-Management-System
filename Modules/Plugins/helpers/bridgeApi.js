const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { dbCollections } = require('../../../Config/collections');
const { ACTIVE_SEAT } = require('../../../Config/seatStatus');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { idForms } = require('../../../utils/mongo-handler/objectIdKeys');
const visibility = require('../../Mcp/visibility');
const { createPluginApi } = require('./pluginApi');

// What an app plugin's iframe reads through the host bridge: only what the person using it could open in the
// web app, never more than the plugin's manifest permits, and never a raw query — filters are named fields
// with plain values, so no operator from the iframe ever reaches MongoDB.

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_VALUES = 100;
const MAX_TEXT = 200;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const TASK_FIELDS = Object.freeze({ TaskName: 1, TaskKey: 1, ProjectID: 1, sprintId: 1, status: 1, statusType: 1, AssigneeUserId: 1, DueDate: 1, Task_Priority: 1, createdAt: 1, updatedAt: 1 });
const PROJECT_FIELDS = Object.freeze({ ProjectName: 1, ProjectCode: 1, isPrivateSpace: 1, status: 1, StartDate: 1, DueDate: 1 });
const COMMENT_FIELDS = Object.freeze({ message: 1, taskId: 1, projectId: 1, userId: 1, parentId: 1, createdAt: 1 });

const bridgeError = (code, message, statusCode) => Object.assign(new Error(message), { code, statusCode });
const invalid = (message) => bridgeError('invalid_request', message, 400);

const isPlainObject = (value) => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const toOid = (id) => new mongoose.Types.ObjectId(String(id));

const KINDS = {
    id: (value) => {
        if (typeof value !== 'string' || !OBJECT_ID.test(value)) throw invalid('An id filter takes a 24-character id.');
        return toOid(value);
    },
    text: (value) => {
        if (typeof value !== 'string' || value.length > MAX_TEXT) throw invalid(`A text filter takes a string of at most ${MAX_TEXT} characters.`);
        return value;
    },
};

/* `{ field: value }` or `{ field: [values] }` on the fields a method names; anything else is refused. */
function cleanFilter(filter, allowed) {
    if (filter === undefined || filter === null) return {};
    if (!isPlainObject(filter)) throw invalid('filter must be an object.');
    const query = {};
    for (const [key, value] of Object.entries(filter)) {
        const kind = Object.hasOwn(allowed, key) && allowed[key];
        if (!kind) throw invalid(`Filtering on "${key}" is not supported.`);
        if (Array.isArray(value)) {
            if (value.length > MAX_VALUES) throw invalid(`A filter takes at most ${MAX_VALUES} values.`);
            query[key] = { $in: value.map(KINDS[kind]) };
        } else {
            query[key] = KINDS[kind](value);
        }
    }
    return query;
}

function limitOf(args) {
    if (args.limit === undefined) return DEFAULT_LIMIT;
    const limit = Number(args.limit);
    if (!Number.isInteger(limit) || limit < 1) throw invalid('limit must be a positive whole number.');
    return Math.min(limit, MAX_LIMIT);
}

/* Projects where an admin switched this plugin off stay closed to it. */
async function disabledProjectIds(companyId, plugin) {
    if (!plugin.projectToggle) return [];
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PLUGIN_SETTINGS,
        data: [{ pluginId: plugin.pluginId, enabled: false }, { projectId: 1 }],
    }, 'find');
    return (rows || []).map((row) => String(row.projectId)).filter((id) => OBJECT_ID.test(id));
}

async function readerFor(companyId, uid, plugin) {
    const [vis, disabled] = await Promise.all([
        visibility.forCaller({ companyId, userId: uid }),
        disabledProjectIds(companyId, plugin),
    ]);
    const closed = new Set(disabled);
    const opens = (projectId) => vis.allowsProject(projectId) && !closed.has(String(projectId));
    return { vis, closed, opens };
}

const METHODS = {
    async getTasks({ api, reader, args }) {
        const filter = cleanFilter(args.filter, { _id: 'id', ProjectID: 'id', sprintId: 'id', AssigneeUserId: 'text', statusType: 'text' });
        const narrowTo = filter.ProjectID && !filter.ProjectID.$in ? String(filter.ProjectID) : undefined;
        if (narrowTo && !reader.opens(narrowTo)) return [];
        const clauses = [filter, reader.vis.taskClause(narrowTo), { deletedStatusKey: { $ne: 1 } }];
        if (reader.closed.size) clauses.push({ ProjectID: { $nin: [...reader.closed].map(toOid) } });
        return api.getTasks({ $and: clauses }, TASK_FIELDS, { limit: limitOf(args), lean: true });
    },

    async getProjects({ api, reader, args }) {
        const filter = cleanFilter(args.filter, { _id: 'id' });
        const { projectIds, excludedProjectIds } = reader.vis;
        const scope = projectIds === null
            ? { _id: { $nin: [...excludedProjectIds, ...reader.closed].filter((id) => OBJECT_ID.test(id)).map(toOid) } }
            : { _id: { $in: projectIds.filter(reader.opens).map(toOid) } };
        return api.getProjects({ $and: [filter, scope, { deletedStatusKey: { $nin: [1] } }] }, PROJECT_FIELDS, { limit: limitOf(args), lean: true });
    },

    async getUsers({ api, args }) {
        const filter = cleanFilter(args.filter, { userId: 'text' });
        const seats = await api.getUsers({ ...filter, ...ACTIVE_SEAT }, { userId: 1, roleType: 1 }, { limit: limitOf(args), lean: true });
        const ids = (seats || []).map((seat) => String(seat.userId)).filter((id) => OBJECT_ID.test(id));
        const people = ids.length
            ? await MongoDbCrudOpration(dbCollections.GLOBAL, {
                type: SCHEMA_TYPE.USERS,
                data: [{ _id: { $in: ids.map(toOid) } }, { Employee_Name: 1, Employee_FName: 1, Employee_LName: 1 }],
            }, 'find')
            : [];
        const nameOf = new Map((people || []).map((u) => [String(u._id), u.Employee_Name || [u.Employee_FName, u.Employee_LName].filter(Boolean).join(' ') || null]));
        return (seats || []).map((seat) => ({ userId: String(seat.userId), name: nameOf.get(String(seat.userId)) || null, roleType: seat.roleType }));
    },

    async getComments({ api, companyId, reader, args }) {
        if (!isPlainObject(args.filter) || typeof args.filter.taskId !== 'string' || !OBJECT_ID.test(args.filter.taskId)) {
            throw invalid('getComments needs filter.taskId.');
        }
        const filter = cleanFilter(args.filter, { taskId: 'id' });
        const taskId = String(filter.taskId);
        const [task] = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ _id: toOid(taskId), deletedStatusKey: { $ne: 1 } }, { ProjectID: 1 }],
        }, 'find') || [];
        const seen = task && reader.opens(String(task.ProjectID)) && await visibility.opensNamed(companyId, reader.vis, { taskId });
        if (!seen) return [];
        return api.getComments({ taskId: { $in: idForms([taskId]) }, isDeleted: { $ne: true } }, COMMENT_FIELDS, { limit: limitOf(args), lean: true, sort: { createdAt: 1 } });
    },

    async getConfig({ api }) {
        return api.getConfig();
    },

    getData: ({ api, args }) => api.getData({ key: args.key, scope: args.scope }),
    listData: ({ api, args }) => api.listData({ scope: args.scope, prefix: args.prefix }),
    setData: ({ api, args }) => api.setData({ key: args.key, value: args.value, scope: args.scope }),
    deleteData: ({ api, args }) => api.deleteData({ key: args.key, scope: args.scope }),
};

const NEEDS_NO_READER = new Set(['getConfig', 'getUsers', 'getData', 'listData', 'setData', 'deleteData']);

const BRIDGE_METHODS = Object.freeze(Object.keys(METHODS));

/* The plugin must be installed and active in this company; `plugin` is its stored row. */
async function callBridge({ companyId, uid, plugin, method, args }) {
    if (!Object.prototype.hasOwnProperty.call(METHODS, method)) throw bridgeError('unknown_method', `Unknown method "${method}".`, 400);
    if (args !== undefined && !isPlainObject(args)) throw invalid('args must be an object.');
    if (!plugin || plugin.status !== 'active') throw bridgeError('not_active', 'This plugin is not active.', 404);
    const api = createPluginApi(companyId, plugin, { uid });
    const reader = NEEDS_NO_READER.has(method) ? null : await readerFor(companyId, String(uid), plugin);
    try {
        return await METHODS[method]({ api, companyId, reader, args: args || {} });
    } catch (error) {
        if (error.statusCode === 403 && !error.code) error.code = 'permission_denied';
        throw error;
    }
}

module.exports = { callBridge, cleanFilter, BRIDGE_METHODS, MAX_LIMIT, DEFAULT_LIMIT };
