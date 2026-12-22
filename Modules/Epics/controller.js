const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const mongoose = require("mongoose");
const logger = require("../../Config/loggerConfig");
const socketEmitter = require('../../event/socketEventEmitter');
const { nameFrom, descriptionFrom, validateEpicInput, validateAssignInput, isObjectIdString, isHexColor, EPIC_STATUSES, EPIC_PRIORITIES, parseEpicDates, EPIC_STATE, ARCHIVABLE_STATUSES, isArchivable, isSortIndex, sortIndexOnTop, byManualOrder } = require('./helpers/epicRules');
const { getRoleType } = require('../../Config/permissionGuard');
const { isPrivileged } = require('../../Config/roleTypes');
const { hiddenSprintFilter } = require('../Sprints/helpers/sprintVisibility');
const { isClosedTask } = require('../Tasks/helpers/taskSignals');
const { canReadTask } = require('../Tasks/helpers/taskReadAccess');
const { namedPeopleRefusal } = require('../../Config/projectPeople');
const { moveTasks } = require('../Tasks/helpers/moveTasks');
const { recordAuditFromReq } = require('../Audit/recorder');
const { announceEpic: announce, recountStored, putInEpic } = require('./helpers/epicTaskLink');
const { recordEpicChanges } = require('./helpers/epicHistory');
const { membersFrom } = require('./helpers/epicDetail');

const DIFFERENT_PROJECTS = 'The task and the epic are in different projects.';
const NOT_FOUND = 'Epic not found.';
const IS_ARCHIVED = 'This epic is archived.';
const NOT_ARCHIVABLE = 'Only a done or cancelled epic can be archived.';
const CHANGED_MEANWHILE = 'The epic changed meanwhile. Try again.';
const notDeleted = { $ne: EPIC_STATE.DELETED };

const audit = (req, action, epic) => recordAuditFromReq(req, { action, entityType: 'epic', entityId: String(epic._id), entityName: epic.name || '', meta: { projectId: String(epic.ProjectID) } });

const findEpic = (companyId, id, projection) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.EPICS,
    data: [{ _id: new mongoose.Types.ObjectId(id), deletedStatusKey: notDeleted }, projection],
}, 'findOne');

/* A project in the trash takes no new epic. */
const hasProject = async (companyId, id) => Boolean(await MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.PROJECTS,
    data: [{ _id: new mongoose.Types.ObjectId(id), deletedStatusKey: { $ne: 1 } }, { _id: 1 }],
}, 'findOne'));

/* Why `ownerUserId` cannot own an epic of this project, or '' when it is empty or names someone who can. */
const ownerRefusal = async (companyId, projectId, ownerUserId) => {
    if (ownerUserId === undefined || ownerUserId === null || ownerUserId === '') return '';
    if (typeof ownerUserId !== 'string') return 'ownerUserId must be a member id.';
    return namedPeopleRefusal(companyId, projectId, [ownerUserId]);
};

/* Progress is counted from the tasks on every read (AHE-3853): the stored taskCount and
 * completedCount were kept by $inc in the assign flow alone, so a task completed, deleted or
 * moved afterwards left them frozen. They remain as a cache that covers every task. */

/* The tasks of a project that count towards its epics, as `uid` may see them. */
const countedTasks = async (companyId, uid, projectId) => ({
    ProjectID: new mongoose.Types.ObjectId(String(projectId)),
    deletedStatusKey: { $ne: 1 },
    mainChat: { $ne: true },
    ...(await hiddenSprintFilter(companyId, uid, [String(projectId)])),
});

/* { [epicId]: { taskCount, completedCount } } for the tasks of a project that `uid` can open, or
 * null when the count fails. */
const countsForProject = async (companyId, uid, projectId) => {
    try {
        const rows = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [[
                { $match: { ...(await countedTasks(companyId, uid, projectId)), epicId: { $exists: true, $ne: null } } },
                { $group: { _id: { epicId: '$epicId', statusType: '$statusType' }, n: { $sum: 1 } } },
            ]],
        }, 'aggregate');
        const map = {};
        (rows || []).forEach((row) => {
            if (!row || !row._id || !row._id.epicId) return;
            const key = String(row._id.epicId);
            const counts = map[key] || (map[key] = { taskCount: 0, completedCount: 0 });
            const n = Number(row.n) || 0;
            counts.taskCount += n;
            if (isClosedTask({ statusType: row._id.statusType })) counts.completedCount += n;
        });
        return map;
    } catch (error) {
        logger.error(`ERROR in epic count aggregation: ${error.message}`);
        return null;
    }
};

/* The tasks of a project in no epic, as `uid` may see them, or null when the count fails. Asked for by the
 * Epics panel only, so other readers of the list pay nothing for it. */
const noEpicCount = async (companyId, uid, projectId) => {
    try {
        const rows = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [[{ $match: { ...(await countedTasks(companyId, uid, projectId)), epicId: null } }, { $count: 'n' }]],
        }, 'aggregate');
        return Number(rows && rows[0] && rows[0].n) || 0;
    } catch (error) {
        logger.error(`ERROR in no-epic count: ${error.message}`);
        return null;
    }
};

/* The epics as `uid` may see them. The stored counters cover every task, so when the live count
 * fails they are left only to someone who reads past sprint privacy. */
const withViewerCounts = async (companyId, uid, projectId, epics) => {
    const counts = await countsForProject(companyId, uid, projectId);
    const keepStored = !counts && isPrivileged(await getRoleType(companyId, uid));
    return (epics || []).map((epic) => {
        const plain = epic && epic.toObject ? epic.toObject() : { ...epic };
        if (keepStored) return plain;
        const live = counts && counts[String(plain._id)];
        return { ...plain, taskCount: live ? live.taskCount : 0, completedCount: live ? live.completedCount : 0 };
    });
};

/* POST /api/v2/epics  body: { name, description?, color?, projectId, sortIndex? } */
exports.createEpic = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { name, description, color, projectId, priority, ownerUserId, startDate, dueDate, sortIndex } = req.body || {};
        const check = validateEpicInput({ companyId, name, projectId, color, priority, description });
        if (!check.valid) {
            return res.status(400).send({ status: false, statusText: check.reason });
        }
        const placed = sortIndex !== undefined && sortIndex !== null;
        if (placed && !isSortIndex(sortIndex)) {
            return res.status(400).send({ status: false, statusText: 'sortIndex must be a number.' });
        }
        const dateCheck = parseEpicDates({ startDate, dueDate });
        if (!dateCheck.valid) {
            return res.status(400).send({ status: false, statusText: dateCheck.reason });
        }
        if (!(await hasProject(companyId, projectId))) return res.status(404).send({ status: false, statusText: 'Project not found.' });
        const refusal = await ownerRefusal(companyId, projectId, ownerUserId);
        if (refusal) return res.status(400).send({ status: false, statusText: refusal });
        const [lowest] = placed ? [] : await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.EPICS,
            data: [{ ProjectID: new mongoose.Types.ObjectId(projectId), deletedStatusKey: notDeleted, sortIndex: { $type: 'number' } }, { sortIndex: 1 }, { sort: { sortIndex: 1 }, limit: 1 }],
        }, 'find') || [];
        const created = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.EPICS,
            data: {
                ...nameFrom(name),
                ...descriptionFrom(description),
                ProjectID: new mongoose.Types.ObjectId(projectId),
                color: color || '#7b68ee',
                status: 'open',
                priority: priority ? String(priority) : 'medium',
                ownerUserId: ownerUserId ? String(ownerUserId) : '',
                startDate: dateCheck.startDate || null,
                dueDate: dateCheck.dueDate || null,
                createdBy: String(req.uid || ''),
                taskCount: 0,
                completedCount: 0,
                deletedStatusKey: EPIC_STATE.LIVE,
                sortIndex: placed ? sortIndex : sortIndexOnTop(lowest && lowest.sortIndex),
            },
        }, 'save');
        announce('insert', companyId, created);
        return res.send({ status: true, statusText: 'Epic created.', data: created });
    } catch (error) {
        logger.error(`ERROR in create epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* GET /api/v2/epics?projectId=&archived=1&noEpic=1 — `noEpic=1` adds { noEpic: { taskCount } } beside `data`. */
exports.listEpics = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const projectId = String(req.query?.projectId || '');
        if (!companyId || !isObjectIdString(projectId)) {
            return res.status(400).send({ status: false, statusText: 'companyId and a valid projectId are required.' });
        }
        const archived = String(req.query?.archived || '') === '1';
        const epics = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.EPICS,
            data: [{ ProjectID: new mongoose.Types.ObjectId(projectId), deletedStatusKey: archived ? EPIC_STATE.ARCHIVED : EPIC_STATE.LIVE }],
        }, 'find');

        const withNoEpic = !archived && String(req.query?.noEpic || '') === '1';
        const [counted, noEpic] = await Promise.all([
            withViewerCounts(companyId, req.uid, projectId, epics),
            withNoEpic ? noEpicCount(companyId, req.uid, projectId) : null,
        ]);
        const data = counted.sort(byManualOrder);
        return res.send({ status: true, statusText: 'Epics fetched.', data, ...(noEpic === null ? {} : { noEpic: { taskCount: noEpic } }) });
    } catch (error) {
        logger.error(`ERROR in list epics: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* GET /api/v2/epics/:id — live or archived, with the caller's counts. */
exports.getEpic = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.status(400).send({ status: false, statusText: 'companyId and a valid epic id are required.' });
        }
        const epic = await findEpic(companyId, id);
        if (!epic) return res.status(404).send({ status: false, statusText: NOT_FOUND });
        const [data] = await withViewerCounts(companyId, req.uid, String(epic.ProjectID), [epic]);
        return res.send({ status: true, statusText: 'Epic fetched.', data });
    } catch (error) {
        logger.error(`ERROR in get epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* PUT /api/v2/epics/:id  body: { name?, color?, status?, description?, priority?, ownerUserId?, startDate?, dueDate?, sortIndex?, memberIds? } */
exports.updateEpic = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.status(400).send({ status: false, statusText: 'companyId and a valid epic id are required.' });
        }
        const { name, color, status, description, priority, ownerUserId, startDate, dueDate, sortIndex, memberIds } = req.body || {};
        const stored = await findEpic(companyId, id, { ProjectID: 1, startDate: 1, dueDate: 1, deletedStatusKey: 1, memberIds: 1 });
        if (!stored) return res.status(404).send({ status: false, statusText: NOT_FOUND });
        if (stored.deletedStatusKey === EPIC_STATE.ARCHIVED) return res.status(409).send({ status: false, statusText: IS_ARCHIVED });
        const update = {};
        const texts = { ...(name === undefined ? {} : nameFrom(name)), ...(description === undefined ? {} : descriptionFrom(description)) };
        if (texts.reason) return res.status(400).send({ status: false, statusText: texts.reason });
        Object.assign(update, texts);
        if (color !== undefined) {
            if (!isHexColor(color)) return res.status(400).send({ status: false, statusText: 'color must be a #rrggbb hex value.' });
            update.color = color;
        }
        if (status !== undefined) {
            if (!EPIC_STATUSES.includes(status)) return res.status(400).send({ status: false, statusText: 'Invalid status.' });
            update.status = status;
        }
        if (priority !== undefined) {
            if (priority !== '' && priority !== null && !EPIC_PRIORITIES.includes(String(priority))) {
                return res.status(400).send({ status: false, statusText: 'Invalid priority.' });
            }
            update.priority = priority ? String(priority) : '';
        }
        if (sortIndex !== undefined) {
            if (!isSortIndex(sortIndex)) return res.status(400).send({ status: false, statusText: 'sortIndex must be a number.' });
            update.sortIndex = sortIndex;
        }
        if (ownerUserId !== undefined) {
            const refusal = await ownerRefusal(companyId, stored.ProjectID, ownerUserId);
            if (refusal) return res.status(400).send({ status: false, statusText: refusal });
            update.ownerUserId = ownerUserId ? String(ownerUserId) : '';
        }
        if (memberIds !== undefined) {
            const members = membersFrom(memberIds);
            /* Someone already on the epic may stay after leaving the project; only a new name is checked. */
            const already = new Set((stored.memberIds || []).map(String));
            const added = (members.memberIds || []).filter((memberId) => !already.has(memberId));
            const refusal = members.reason || (added.length ? await namedPeopleRefusal(companyId, stored.ProjectID, added) : '');
            if (refusal) return res.status(400).send({ status: false, statusText: refusal });
            update.memberIds = members.memberIds;
        }
        if (startDate !== undefined || dueDate !== undefined) {
            const dateCheck = parseEpicDates({ startDate, dueDate });
            if (!dateCheck.valid) return res.status(400).send({ status: false, statusText: dateCheck.reason });
            if (startDate !== undefined) update.startDate = dateCheck.startDate || null;
            if (dueDate !== undefined) update.dueDate = dateCheck.dueDate || null;
            if ((startDate === undefined) !== (dueDate === undefined)) {
                const start = startDate !== undefined ? update.startDate : stored.startDate;
                const due = dueDate !== undefined ? update.dueDate : stored.dueDate;
                if (start && due && new Date(start).getTime() > new Date(due).getTime()) {
                    return res.status(400).send({ status: false, statusText: 'startDate must be on or before dueDate.' });
                }
            }
        }
        if (!Object.keys(update).length) {
            return res.status(400).send({ status: false, statusText: 'Nothing to update.' });
        }
        // Matched on the live state, so an archive that lands between the read and this write still wins.
        const updated = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.EPICS,
            data: [{ _id: stored._id, deletedStatusKey: EPIC_STATE.LIVE }, { $set: update }, { returnDocument: 'after' }],
        }, 'findOneAndUpdate');
        if (!updated) {
            return res.status(409).send({ status: false, statusText: IS_ARCHIVED });
        }
        announce('update', companyId, updated);
        const [data] = await withViewerCounts(companyId, req.uid, String(updated.ProjectID), [updated]);
        return res.send({ status: true, statusText: 'Epic updated.', data });
    } catch (error) {
        logger.error(`ERROR in update epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

const setArchived = (archive) => async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.status(400).send({ status: false, statusText: 'companyId and a valid epic id are required.' });
        }
        const epic = await findEpic(companyId, id);
        if (!epic) return res.status(404).send({ status: false, statusText: NOT_FOUND });
        const [from, to] = archive ? [EPIC_STATE.LIVE, EPIC_STATE.ARCHIVED] : [EPIC_STATE.ARCHIVED, EPIC_STATE.LIVE];
        let saved = epic;
        if (epic.deletedStatusKey === from) {
            if (archive && !isArchivable(epic)) return res.status(409).send({ status: false, statusText: NOT_ARCHIVABLE });
            const change = archive
                ? { $set: { deletedStatusKey: to, archivedAt: new Date(), archivedBy: String(req.uid || '') } }
                : { $set: { deletedStatusKey: to }, $unset: { archivedAt: '', archivedBy: '' } };
            // The status is matched again so a reopen that lands between the read and this write cannot be archived.
            const match = archive
                ? { _id: epic._id, deletedStatusKey: from, status: { $in: ARCHIVABLE_STATUSES } }
                : { _id: epic._id, deletedStatusKey: from };
            saved = await MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.EPICS,
                data: [match, change, { returnDocument: 'after' }],
            }, 'findOneAndUpdate');
            if (saved) {
                announce('update', companyId, saved);
                audit(req, archive ? 'epic.archived' : 'epic.restored', saved);
            } else {
                const now = await findEpic(companyId, id);
                if (!now) return res.status(404).send({ status: false, statusText: NOT_FOUND });
                if (now.deletedStatusKey !== to) {
                    const refusal = archive && !isArchivable(now) ? NOT_ARCHIVABLE : CHANGED_MEANWHILE;
                    return res.status(409).send({ status: false, statusText: refusal });
                }
                saved = now;
            }
        }
        const [data] = await withViewerCounts(companyId, req.uid, String(saved.ProjectID), [saved]);
        return res.send({ status: true, statusText: archive ? 'Epic archived.' : 'Epic restored.', data });
    } catch (error) {
        logger.error(`ERROR in ${archive ? 'archive' : 'restore'} epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* POST /api/v2/epics/:id/archive — only a done or cancelled epic; its tasks keep it. */
exports.archiveEpic = setArchived(true);

/* POST /api/v2/epics/:id/restore — back to live with the status it had. */
exports.restoreEpic = setArchived(false);

const releaseTasks = async (companyId, epicObjId) => {
    const unlink = { $unset: { epicId: '' } };
    // A board is told only about tasks it may show: an update for a trashed task could put it back on screen.
    const unlinked = await moveTasks(companyId, { epicId: epicObjId, deletedStatusKey: { $ne: 1 } }, unlink, { epicId: null });
    await moveTasks(companyId, { epicId: epicObjId }, unlink, { epicId: null }, { announce: false });
    return unlinked;
};

/* DELETE /api/v2/epics/:id — soft delete; member tasks keep living, just unlinked, and open boards are told about each. */
exports.deleteEpic = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.status(400).send({ status: false, statusText: 'companyId and a valid epic id are required.' });
        }
        const epicObjId = new mongoose.Types.ObjectId(id);
        // Marked first, so of deletes that overlap one lets the tasks go and tells their history.
        const epic = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.EPICS,
            data: [{ _id: epicObjId, deletedStatusKey: notDeleted }, { $set: { deletedStatusKey: EPIC_STATE.DELETED } }, { returnDocument: 'before' }],
        }, 'findOneAndUpdate');
        if (!epic) return res.status(404).send({ status: false, statusText: NOT_FOUND });
        const unlinked = await releaseTasks(companyId, epicObjId).catch(async (error) => {
            await MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.EPICS,
                data: [{ _id: epicObjId }, { $set: { deletedStatusKey: epic.deletedStatusKey || EPIC_STATE.LIVE } }],
            }, 'updateOne');
            throw error;
        });
        announce('update', companyId, epic);
        audit(req, 'epic.deleted', epic);
        await recordEpicChanges(req, { companyId, projectId: epic.ProjectID, changes: unlinked.taskIds.map((taskId) => ({ taskId, from: id, to: null })) });
        const released = Number(unlinked.modifiedCount || 0);
        return res.send({ status: true, statusText: 'Epic deleted.', data: { released } });
    } catch (error) {
        logger.error(`ERROR in delete epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* POST /api/v2/epics/assign  body: { taskId, epicId|null, userData } */
exports.assignTask = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { taskId, epicId } = req.body || {};
        const check = validateAssignInput({ companyId, taskId, epicId });
        if (!check.valid) {
            return res.status(400).send({ status: false, statusText: check.reason });
        }

        const taskObjId = new mongoose.Types.ObjectId(taskId);
        const task = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ _id: taskObjId, deletedStatusKey: { $ne: 1 } }],
        }, 'findOne');
        if (!task || !(await canReadTask(companyId, req.uid, task))) {
            return res.status(404).send({ status: false, statusText: 'Task not found.' });
        }

        const targetEpicId = epicId && String(epicId).length ? String(epicId) : null;
        if (targetEpicId) {
            const epic = await MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.EPICS,
                data: [{ _id: new mongoose.Types.ObjectId(targetEpicId), deletedStatusKey: notDeleted }],
            }, 'findOne');
            if (!epic) {
                return res.status(404).send({ status: false, statusText: NOT_FOUND });
            }
            if (epic.deletedStatusKey === EPIC_STATE.ARCHIVED) {
                return res.status(409).send({ status: false, statusText: IS_ARCHIVED });
            }
            if (String(task.ProjectID) !== String(epic.ProjectID)) {
                return res.status(400).send({ status: false, statusText: DIFFERENT_PROJECTS });
            }
        }

        const [before] = await putInEpic(companyId, [taskId], targetEpicId);
        if (before) {
            const updated = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: taskObjId }] }, 'findOne');
            socketEmitter.emit('update', { type: "update", data: updated, updatedFields: { epicId: updated?.epicId || null }, module: 'task', companyId });
            announce('update', companyId, { _id: targetEpicId || before.epicId, ProjectID: task.ProjectID });

            const touched = [...new Set([before.epicId, targetEpicId].filter(Boolean).map((epicId) => String(epicId).toLowerCase()))];
            await Promise.all(touched.map((epicId) => recountStored(companyId, epicId).catch((error) => logger.error(`ERROR in epic recount: ${error.message}`))));

            await recordEpicChanges(req, { companyId, projectId: task.ProjectID, changes: [{ taskId, from: before.epicId, to: targetEpicId }] });
        }

        return res.send({ status: true, statusText: targetEpicId ? 'Task added to epic.' : 'Task removed from epic.', data: { taskId, epicId: targetEpicId } });
    } catch (error) {
        logger.error(`ERROR in assign epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* POST /api/v2/epics/:id/recount — rebuild counters from the tasks. */
exports.recountEpic = async (req, res) => {
    try {
        const companyId = req.headers['companyid'] || '';
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.status(400).send({ status: false, statusText: 'companyId and a valid epic id are required.' });
        }
        const updated = await recountStored(companyId, id);
        if (!updated) {
            return res.status(404).send({ status: false, statusText: NOT_FOUND });
        }
        announce('update', companyId, updated);
        const [data] = await withViewerCounts(companyId, req.uid, String(updated.ProjectID), [updated]);
        return res.send({ status: true, statusText: 'Epic counters rebuilt.', data });
    } catch (error) {
        logger.error(`ERROR in recount epic: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

exports.shared = { findEpic, countedTasks, withViewerCounts, NOT_FOUND, IS_ARCHIVED };
