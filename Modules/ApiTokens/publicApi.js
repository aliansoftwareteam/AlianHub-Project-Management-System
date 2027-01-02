const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const mongoose = require("mongoose");
const logger = require("../../Config/loggerConfig");
const { resolveToken, logTokenActivity } = require('./controller');
const { hasScope } = require('./helpers/apiTokenRules');
const { visibilityStage } = require('../Tasks/helpers/taskQueryGuard');
const { visibleProjectIds } = require('../Agents/scope');
const { runNarrowed } = require('../../Config/tokenNarrowing');
const { verifyCompanyMembership } = require('../../Config/jwt');

// Token-authenticated public REST namespace (/api/public-v1/*). Fully
// self-contained: its own middleware, zero coupling with the session-JWT
// auth the web app uses. Clients send:
//   Authorization: Bearer ahp_…        companyId: <company id>
//
// A token acts for the person who minted it, so every read here is narrowed to
// what that person may open in the web app — a token is not a way past project
// and sprint visibility.

const tokenAuth = async (req, res, next) => {
    const started = Date.now();
    try {
        const companyId = req.headers['companyid'] || '';
        const auth = String(req.headers['authorization'] || '');
        const rawToken = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        const { token: tokenDoc, refusal } = await resolveToken(companyId, rawToken);
        if (!tokenDoc) {
            return res.status(401).send({ status: false, statusText: refusal || 'Invalid or expired API token.' });
        }
        if (!(await verifyCompanyMembership(String(tokenDoc.userId || ''), companyId))) {
            return res.status(403).send({ status: false, statusText: 'You are no longer a member of this company.' });
        }
        req.apiToken = tokenDoc;
        req.apiCompanyId = companyId;
        res.on('finish', () => {
            logTokenActivity(companyId, tokenDoc._id, {
                method: req.method,
                path: req.originalUrl.split('?')[0],
                statusCode: res.statusCode,
                durationMs: Date.now() - started,
                ip: req.ip || '',
            });
        });
        return runNarrowed(tokenDoc, () => next());
    } catch (error) {
        logger.error(`ERROR in token auth: ${error.message}`);
        return res.status(500).send({ status: false, statusText: 'Token verification failed.' });
    }
};

const tokenUid = (req) => String((req.apiToken && req.apiToken.userId) || '');

/* What the token owner may open, as a filter to spread into a task read: for an owner or admin
 * it names no ProjectID, for everyone else it lists their projects and leaves out hidden sprints. */
const taskVisibility = async (req) => {
    const stage = await visibilityStage(req.apiCompanyId, tokenUid(req));
    return stage ? stage.$match : {};
};

const requireScope = (scope) => (req, res, next) => {
    if (!hasScope(req.apiToken, scope)) {
        return res.status(403).send({ status: false, statusText: `Token lacks the '${scope}' scope.` });
    }
    return next();
};

/* GET /api/public-v1/projects */
const listProjects = async (req, res) => {
    try {
        const visible = await visibleProjectIds(req.apiCompanyId, tokenUid(req));
        const projects = await MongoDbCrudOpration(req.apiCompanyId, {
            type: SCHEMA_TYPE.PROJECTS,
            data: [
                { _id: { $in: visible.map((id) => new mongoose.Types.ObjectId(id)) }, deletedStatusKey: { $in: [0, undefined] } },
                'ProjectName ProjectCode createdAt',
                { limit: 200 },
            ],
        }, 'find');
        return res.send({ status: true, data: projects || [] });
    } catch (error) {
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/* GET /api/public-v1/tasks?projectId=&limit=&cursor=
 * An edit moves a task to the top of the default order, so a walk by cursor goes by _id instead: no task is missed
 * or repeated when it changes between two pages. An empty cursor starts the walk. */
const listTasks = async (req, res) => {
    try {
        const projectId = String(req.query?.projectId || '');
        if (!OBJECT_ID.test(projectId)) {
            return res.status(400).send({ status: false, statusText: 'A valid projectId query param is required.' });
        }
        const cursor = req.query?.cursor;
        const walks = cursor !== undefined;
        if (walks && cursor !== '' && !(typeof cursor === 'string' && OBJECT_ID.test(cursor))) {
            return res.status(400).send({ status: false, statusText: 'cursor must be empty or the nextCursor of the page before.' });
        }
        const limit = Math.min(500, Math.max(1, Number(req.query?.limit) || 100));
        const visibility = await taskVisibility(req);
        if (visibility.ProjectID && !(visibility.ProjectID.$in || []).map(String).includes(projectId)) {
            return res.status(404).send({ status: false, statusText: 'Project not found.' });
        }
        const rows = await MongoDbCrudOpration(req.apiCompanyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [
                {
                    ...visibility,
                    ProjectID: new mongoose.Types.ObjectId(projectId),
                    deletedStatusKey: { $ne: 1 },
                    ...(cursor ? { _id: { $lt: new mongoose.Types.ObjectId(cursor) } } : {}),
                },
                'TaskKey TaskName status statusType Task_Priority AssigneeUserId DueDate sprintId epicId createdAt updatedAt',
                { limit: limit + 1, sort: walks ? { _id: -1 } : { updatedAt: -1 } },
            ],
        }, 'find') || [];
        const tasks = rows.slice(0, limit);
        const hasMore = rows.length > limit;
        const nextCursor = hasMore ? String(tasks[tasks.length - 1]._id) : null;
        return res.send({ status: true, data: tasks, hasMore, ...(walks ? { nextCursor } : {}) });
    } catch (error) {
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* GET /api/public-v1/tasks/:key — lookup by TaskKey (e.g. AH-12). */
const getTaskByKey = async (req, res) => {
    try {
        const key = String(req.params?.key || '').trim();
        if (!key || key.length > 40) {
            return res.status(400).send({ status: false, statusText: 'A task key is required.' });
        }
        const task = await MongoDbCrudOpration(req.apiCompanyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ ...(await taskVisibility(req)), TaskKey: key, deletedStatusKey: { $ne: 1 } }],
        }, 'findOne');
        if (!task) {
            return res.status(404).send({ status: false, statusText: 'Task not found.' });
        }
        return res.send({ status: true, data: task });
    } catch (error) {
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

exports.init = (app) => {
    app.get('/api/public-v1/projects', tokenAuth, requireScope('read'), listProjects);
    app.get('/api/public-v1/tasks/:key', tokenAuth, requireScope('read'), getTaskByKey);
    app.get('/api/public-v1/tasks', tokenAuth, requireScope('read'), listTasks);
};

exports.tokenAuth = tokenAuth;
