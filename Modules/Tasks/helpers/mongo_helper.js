// BUG-042 / #96 — replaced `moment` with luxon-backed helper.
const { escapeHtml } = require('../../../utils/escapeHtml');
const { formatDate } = require('../../../utils/dateHelpers');
const logger = require("../../../Config/loggerConfig");
const { DateTime } = require('luxon');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require("../../../utils/mongo-handler/mongoQueries");
const { default: mongoose } = require('mongoose');
const { updateSprintCount } = require('../../notification-count/controller');
const { parentCountFields } = require('../../notification-count/unreadParents');
const { updateSprintFun } = require('../../Sprints/controller');
const { dbCollections } = require('../../../Config/collections');
const { handleTaskAttachmentsDuplicateFunctionality } = require(`../../../common-storage/common-${process.env.STORAGE_TYPE}.js`);
const { isTaskStoredFile } = require('../../../common-storage/taskFileKeys');
const { getCachedCompanyData } = require('../../../utils/planHelper');
const serviceFun = require("../../serviceFunction");
const socketEmitter = require('../../../event/socketEventEmitter');
// SOCKET-PERFORMANCE-PLAN #9 (Phase 2): cache the plan-permission check
// behind getTotalSprintCount in node-cache.
const cache = require('../../../Config/cache');
const SPRINT_PLAN_CHECK_TTL_SECONDS = 30;
const { updateCommentCollection, addCommentCollection } = require('../../Comments/controller');
// BUG-033 / #87 — self-healing reconciliation for sprint task counts.
const { reconcileSprintTaskCount, scheduleReconciliation } = require('./reconcileTaskCount');
const { loadSubtree, rewriteDescendantAncestors, sprintCountChange, DELETED, LEFT_BECAUSE } = require('./taskTree');
const { storableFieldValues } = require('../../CustomField/helpers/fieldValueWrite');
const { withDescriptionBlock } = require('./descriptionBlock');
const { withoutImportMark } = require('./importMark');
const { cleanDescription } = require('./cleanRichText');
const { copyFieldFiles } = require('../../CustomField/helpers/fieldFiles');
const extraLists = require('./taskExtraLists');
const { historyFields } = require('../../Agents/actingAgent');
const epicLinks = require('../../Epics/helpers/epicTaskLink');

/* ------------- TASK ------------- */
exports.HandleTask = async (companyId, object, isUpdate, id = null, userData, { importMark = null } = {}) => {
    return new Promise(async (resolve, reject) => {
        try {
            const hasPermission = await exports.getTotalSprintCount(companyId, object.sprintId);
            if(hasPermission){
                if (isUpdate && id === null) {
                    reject("Id field should not be empty or undefined.");
                    return;
                }

                let keys = ["TaskName", "TaskKey", "TaskType", "ProjectID", "CompanyId"];
                let valid = "";

                object = withoutImportMark(JSON.parse(JSON.stringify(object)));
                if (importMark && !isUpdate) Object.assign(object, importMark);
    
                keys.forEach(key => {
                    if (typeof object[key] !== "object" && (object[key] === undefined || !object[key].length)) {
                        valid += key + ", ";
                    } else if (typeof object[key] === "object" && object[key] !== undefined && Object.keys(object[key]).length) {
                        valid += key + ", ";
                    }
                })
    
                if (valid.length) {
                    // Is invalid
                    valid += "fields should not be empty or undefined."
                    reject({ message: valid });
                    return;
                }
    
                // MAKE CHANGES FOR DUE DATE & START DATE
                if (object.startDate && object.startDate.length) {
                    object.startDate = new Date(object.startDate);
                }
                if (object.DueDate && object.DueDate.length) {
                    object.dueDateDeadLine = object.dueDateDeadLine.map((x) => new Date(x.date));
                    object.DueDate = new Date(object.DueDate);
                }

                cleanDescription(object);

                /* Every new task document is saved here: a create, an import row, a form, a template, a copy. */
                let droppedFieldValues = 0;
                if (object.customField !== undefined) {
                    const kept = await storableFieldValues({ companyId, task: object });
                    object.customField = kept.customField;
                    droppedFieldValues = kept.dropped.length;
                }

                let data;
                if (isUpdate || id !== null) {
                    data = [{
                        _id: id
                    }, {...object}]
                } else {
                    data = withDescriptionBlock({...object});

                    if(data._id) {
                        data._id = new mongoose.Types.ObjectId(data._id);
                    }
                }
    
                data.CompanyId = new mongoose.Types.ObjectId(data.CompanyId);
                data.ProjectID = new mongoose.Types.ObjectId(data.ProjectID);
                let objSchema = {
                    type: SCHEMA_TYPE.TASKS,
                    data: data
                }

                const sanitizedNewTaskName = serviceFun.sanitizeInput(object.TaskName);
                MongoDbCrudOpration(companyId, objSchema, isUpdate ? 'updateOne' : 'save')
                    .then(async (response) => {
                        socketEmitter.emit('insert', { type: "insert", data: response , module: 'task', companyId});
                        const historyObj = {
                            message: `<b>${userData.Employee_Name}</b> has created new <b>${sanitizedNewTaskName}</b> ${object.TaskType.replace(/_/g, '-')}.`,
                            key: "Task_Created",
                            sprintId: object.sprintId,
                            mainChat: object?.mainChat || false
                        }
                        // BUG-016 / #70 fix: previously this block called
                        // `resolve(...)` first and then chained two
                        // `HandleHistory(...).catch(reject)` calls. Calling
                        // `reject` on an already-settled Promise is a no-op,
                        // so history failures were silently swallowed. Await
                        // both history calls via `Promise.allSettled` (so a
                        // failure on one doesn't block the other) and log
                        // any failures before resolving.
                        await Promise.allSettled([
                            exports.HandleHistory('task', companyId, object.ProjectID, isUpdate ? id : response._id, historyObj, userData)
                                .catch((error) => {
                                    logger.error(`HandleTask task-history error: ${error && error.message ? error.message : error}`);
                                }),
                            exports.HandleHistory('project', companyId, object.ProjectID, null, historyObj, userData)
                                .catch((error) => {
                                    logger.error(`HandleTask project-history error: ${error && error.message ? error.message : error}`);
                                }),
                        ]);
                        resolve({ status: true, id: isUpdate ? id : response._id, message: "Task created successfully.", ...(droppedFieldValues ? { droppedFieldValues } : {}) });
                    }).catch(error => {
                        reject(error);
                    })
            }
            else{
                resolve({ status: false,isUpgrade: true, message: "Upgrade your plan" });
            }
        } catch (error) {
            reject(error);
        }
    })
}

/* ------------- HANDLE HISTIRY FOR ALL THE ACTIVITIES ------------- */
exports.HandleHistory = (type, companyId, projectId, taskId, object, userData) => {
    return new Promise(async (resolve, reject) => {
        try {
            const obj = {
                'Type': type,
                'Key': object.key,
                'UserId': userData.id,
                'ProjectId': projectId,
                'TaskId': taskId !== null ? taskId : "",
                'Message': object.message
            }
            if (type == "Logtask") {
                obj.Type = "task";
            }
            // BUG-046 / #100 fix: drop the manual `DateTime.utc().ts`
            // (millis) timestamps. The history schema now declares
            // `timestamps: true`, so Mongoose populates `createdAt` /
            // `updatedAt` as BSON Dates automatically — and the shape
            // stays consistent across all documents.
            const data = {
                'Type': type,
                'Key': object.key,
                'UserId': userData.id,
                'ProjectId': projectId,
                'TaskId': taskId !== null ? taskId : "",
                'Message': object.message,
                ...historyFields(),
            }
            let typeSchema = SCHEMA_TYPE.HISTORY
          
            let objSchema = {
                type: typeSchema,
                data: data
            }
            MongoDbCrudOpration(companyId, objSchema, "save")
                .then((response) => {
                    resolve({ status: true });
                }).catch(error => {
                    logger.error(`History========>Error ${error.message}`);
                    reject({ status: false, error: error });
                })
        } catch (error) {
            reject({ status: false, error: error });
        }
    });
}

/* ------------- HANDLE HISTIRY FOR ALL THE ACTIVITIES ------------- */
exports.changeDateFormat = (date, format) => {
    // BUG-042 / #96: identical replacement for the helper.js sibling.
    if (date && date.seconds) {
        return formatDate(date.seconds * 1000, format);
    }
    return formatDate(date, format);
}

/* `chain` is the converted row's new `ancestors`. Its own subtasks stay under it, so its count of them is kept. */
exports.convertToSubTaskFunction = (companyId, projectData, sprintId, convertTask, task, oldProject, isMainSubTask,isSubTask,userData,chain) => {
    return new Promise((resolve, reject) => {
        try {
            let deleteObj = {
                type: SCHEMA_TYPE.TASKS,
                data: [
                    {
                        _id: new mongoose.Types.ObjectId(convertTask._id)
                    },
                    {
                        $set: {deletedStatusKey : 1}
                    },
                    {
                        returnDocument: 'after'
                    }
                ]
            }
            MongoDbCrudOpration(companyId, deleteObj, "findOneAndUpdate").then((result) => {
                socketEmitter.emit('update', { type: "update", data: result , updatedFields: {deletedStatusKey : 1}, module: 'task', companyId, leftBecause: LEFT_BECAUSE.SUBTASK });
                const leavesEpic = epicLinks.leavesEpic(result, task.ProjectID);
                let obj = {
                    isParentTask: false,
                    ParentTaskId: task._id,
                    ancestors: chain,
                    deletedStatusKey : 0
                };
                let unsetObj = {}
                if (convertTask.sprintId !== task.sprintId && JSON.parse(JSON.stringify(convertTask)).ProjectID === JSON.parse(JSON.stringify(task)).ProjectID) {
                    obj = {
                        ...obj,
                        sprintId: task.sprintId,
                        sprintArray: task.sprintArray,
                    }
                    if(task.folderObjId){
                        obj.folderObjId = task.folderObjId;
                    }else{
                        if(convertTask.folderObjId){
                            unsetObj = {
                                folderObjId:''
                            }
                            delete convertTask.folderObjId;
                        }
                    }
                }
                else if (JSON.parse(JSON.stringify(convertTask)).ProjectID !== JSON.parse(JSON.stringify(task)).ProjectID) {
                    let Ind = oldProject.taskStatusData.findIndex((x) => { return x.key === convertTask.statusKey });
                    let typeInd = oldProject.taskTypeCounts.findIndex((x) => { return x.value === convertTask.TaskType });
                    const statusData = oldProject.taskStatusData[Ind];
                    const typeData = oldProject.taskTypeCounts[typeInd];
                    obj = {
                        ...obj,
                        ProjectID: task.ProjectID,
                        sprintId: task.sprintId,
                        sprintArray: task.sprintArray,
                        status: {
                            key: statusData.convertStatus.key,
                            value: '',
                            text: statusData.convertStatus.name,
                            type: statusData.convertStatus.type
                        },
                        statusType: statusData.convertStatus.type,
                        statusKey: statusData.convertStatus.key,
                        TaskType: typeData.convertType.value,
                        TaskTypeKey: typeData.convertType.key
                    }
                    if(task.folderObjId){
                        obj.folderObjId = task.folderObjId;
                    }else{
                        if(convertTask.folderObjId){
                            unsetObj = {
                                folderObjId:''
                            }
                            delete convertTask.folderObjId;
                        }
                    }
                } else {
                    obj = {
                        ...obj,
                    }
                }
                const hadLists = extraLists.extraListsOf(convertTask).map((entry) => ({ projectId: String(entry.projectId), sprintId: String(entry.sprintId) }));
                let queryObj = {
                    type: SCHEMA_TYPE.TASKS,
                    data: [
                        {
                            _id: new mongoose.Types.ObjectId(convertTask._id)
                        },
                        {
                            $set: {...obj},
                            $unset: {...unsetObj, cascadedBy: '', extraLists: '', planIndex: '', ...(leavesEpic ? epicLinks.UNLINK : {})}
                        },
                        {
                            returnDocument: 'after'
                        }
                    ]
                }
                const before = result;
                MongoDbCrudOpration(companyId, queryObj, "findOneAndUpdate").then((result) => {
                    socketEmitter.emit('update', { type: "update", data: result , updatedFields: { ...obj, ...(hadLists.length ? { extraLists: [] } : {}), ...(leavesEpic ? epicLinks.UNLINKED : {}) }, module: 'task', companyId, ...(hadLists.length ? { leftLists: hadLists } : {}) });
                    if (leavesEpic) epicLinks.epicLeft(companyId, before, { projectId: task.ProjectID, userData }).catch((error) => logger.error(`convert to subtask, the epic it left: ${error && error.message}`));
                    /*When a subtask is converted to another subtask within a parent task, and a subtask is removed, the count of the parent task is reduced.*/
                    if (isMainSubTask === true) {
                        let object = {
                            type:SCHEMA_TYPE.TASKS,
                            data: [
                                { _id: new mongoose.Types.ObjectId(convertTask.ParentTaskId) },
                                {$inc: {"subTasks": -1}}
                            ]
                        }
                        MongoDbCrudOpration(companyId, object, "updateOne").then((mainRes)=>{
                            if (mainRes) socketEmitter.emit('update', { type: "update", data: mainRes , updatedFields: {subTasks: mainRes.subTasks}, module: 'task', companyId });
                        }).catch((error) => logger.error(`convert to subtask, the old parent's count: ${error && error.message}`));
                    }
                    /*When a task is converted into  asubtask, at that moment, if a subtask is added to the selected task, the count needs to be increased.*/
                    let object = {
                        type:SCHEMA_TYPE.TASKS,
                        data: [
                            { _id: new mongoose.Types.ObjectId(task._id) },
                            {$inc: {"subTasks": 1}},
                            {returnDocument: 'after'}
                        ]
                    }
                    MongoDbCrudOpration(companyId, object, "findOneAndUpdate").then((taskres)=>{
                        if (taskres) socketEmitter.emit('update', { type: "update", data: taskres , updatedFields: {subTasks: taskres.subTasks}, module: 'task', companyId });
                    }).catch((error) => logger.error(`convert to subtask, the parent's count: ${error && error.message}`));
                    // update comment count
                    exports.removeCommentCount(companyId,projectData.id,convertTask.sprintId,convertTask._id,convertTask.ParentTaskId).catch((error) => {
                        logger.error(`${error} ERROR IN REMOVE COMMENT COUNT`);
                    })
                    resolve({ status: true, statusText: "Converted in to subtask successfully"});
                    if(convertTask.isParentTask === true){
                        const historyObj = {
                            key: "Task_Convert_To_SubTask",
                            sprintId: sprintId,
                            mainChat: false
                        }
                        if(convertTask.sprintId === task.sprintId){
                            historyObj.message = `<b>${userData.Employee_Name}</b> has converted the <b>${serviceFun.sanitizeInput(convertTask.TaskName)}</b> task to subtask of <b>${serviceFun.sanitizeInput(task.TaskName)}</b> task ${isSubTask === true ? '<b>with all its sub tasks</b>' : ''}.`
                        }else if(convertTask.sprintId !== task.sprintId && JSON.parse(JSON.stringify(convertTask))?.ProjectID === JSON.parse(JSON.stringify(task))?.ProjectID){
                            historyObj.message = `<b>${userData.Employee_Name}</b> has converted the <b>${serviceFun.sanitizeInput(convertTask.TaskName)}</b> task of <b>(${convertTask.folderObjId ?  escapeHtml(convertTask.sprintArray.folderName) + '/' : ''}${escapeHtml(convertTask.sprintArray.name)})</b> sprint to subtask of <b>${serviceFun.sanitizeInput(task.TaskName)}</b> task <b>(${task.folderObjId ? escapeHtml(task.sprintArray.folderName) + '/'  : ''}${escapeHtml(task.sprintArray.name)})</b>${isSubTask === true ? '<b>with all its sub tasks</b>' : ''}.`
                        }else{
                            historyObj.message = `<b>${userData.Employee_Name}</b> has converted the <b>${serviceFun.sanitizeInput(convertTask.TaskName)}</b> task of <b>(${escapeHtml(oldProject.ProjectName)}${convertTask.folderObjId ? '/' + escapeHtml(convertTask.sprintArray.folderName) : ''}/${escapeHtml(convertTask.sprintArray.name)})</b> sprint to subtask of <b>${serviceFun.sanitizeInput(task.TaskName)}</b> task <b>(${escapeHtml(projectData.ProjectName)}${task.folderObjId ? '/' + escapeHtml(task.sprintArray.folderName) : ''}/${escapeHtml(task.sprintArray.name)})</b> ${isSubTask === true ? '<b>with all its sub tasks</b>' : ''}.`
                        }
                        exports.HandleHistory('task', companyId, projectData.id, convertTask._id, historyObj, userData)
                            .catch((error) => { logger.error(`ERROR IN CONVERT TASK HISTORY: ${error && error.message}`); });
                    }
                    if(convertTask.sprintId !== task.sprintId || JSON.parse(JSON.stringify(convertTask)).ProjectID !== JSON.parse(JSON.stringify(task)).ProjectID){
                        const incObj = {
                            body: {
                                companyId: companyId,
                                projectId: task.ProjectID,
                                updateObject: {$inc: {tasks: 1}},
                                folderId: task?.folderObjId,
                            },
                            params : {
                                id: task.sprintId
                            }
                        }
                        updateSprintFun(incObj).catch((error) => {
                            logger.error(`error in update task count : ${error}`)
                            // BUG-033 / #87 fix: reconcile drift on count failure.
                            scheduleReconciliation(companyId, task.sprintId);
                        });
                        const decObj = {
                            body: {
                                companyId: companyId,
                                projectId: convertTask.ProjectID,
                                updateObject: {$inc: {tasks: -1}},
                                folderId: convertTask?.folderObjId || null,
                            },
                            params : {
                                id: convertTask.sprintId
                            }
                        }
                        updateSprintFun(decObj).catch((error) => {
                            logger.error(`error in update task count : ${error}`)
                            // BUG-033 / #87 fix: reconcile drift on count failure.
                            scheduleReconciliation(companyId, convertTask.sprintId);
                        });
                    }
                }).catch((error) => {
                    // BUG-016 / #70 fix: this `.catch` is chained to the
                    // inner `MongoDbCrudOpration().then(...)`. By the time
                    // this fires, the outer Promise may already have been
                    // resolved by the inner `resolve({status:true, ...})`,
                    // so `reject(error)` would be a no-op. Log instead so
                    // the failure is visible.
                    logger.error(`convertToSubTaskFunction inner update error: ${error && error.message ? error.message : error}`);
                    reject(error);
                })
            }).catch(reject)
        } catch (error) {
            reject(error);
        }
    })
}

/* A `carried` row moves because the task above it did: it keeps the state it holds, and its sprints count it in that state. */
exports.moveTaskFunction = (companyId, projectData, sprintObj, moveTask, oldSprintObj, oldProject,assignee,watcher,userData,isSubTask,carried = false) => {
    return new Promise((resolve, reject) => {
        try {
            const keptKey = carried ? (moveTask.deletedStatusKey || 0) : 0;
            const counted = sprintCountChange(DELETED, keptKey);
            const left = Object.fromEntries(Object.entries(counted).map(([field, by]) => [field, -by]));
            let deleteObj = {
                type: SCHEMA_TYPE.TASKS,
                data: [
                    {
                        _id: new mongoose.Types.ObjectId(moveTask._id)
                    },
                    {
                        $set: {deletedStatusKey : 1}
                    },
                    {
                        returnDocument: 'after'
                    }
                ]
            }
            Promise.all([
                MongoDbCrudOpration(companyId, deleteObj, "findOneAndUpdate"),
                extraLists.afterHomeMove(companyId, moveTask, { projectId: projectData.id, sprintId: sprintObj.id }),
            ]).then(([result, extras]) => {
                socketEmitter.emit('update', { type: "update", data: result , updatedFields: {deletedStatusKey : 1}, module: 'task', companyId, leftBecause: LEFT_BECAUSE.MOVED });
                const leavesEpic = epicLinks.leavesEpic(result, projectData.id);
                let obj = {};
                let unsetObj = {}
                if (JSON.parse(JSON.stringify(moveTask.ProjectID)) !== JSON.parse(JSON.stringify(projectData.id))) {
                    let Ind = oldProject.taskStatusData.findIndex((x) => { return x.key === moveTask.statusKey });
                    let typeInd = oldProject.taskTypeCounts.findIndex((x) => { return x.value === moveTask.TaskType });
                    const statusData = oldProject.taskStatusData[Ind];
                    const typeData = oldProject.taskTypeCounts[typeInd];
                    obj = {
                        ProjectID: projectData.id,
                        sprintId: sprintObj.id,
                        sprintArray: sprintObj,
                        status: {
                            key: statusData.convertStatus.key,
                            value: '',
                            text: statusData.convertStatus.name,
                            type: statusData.convertStatus.type
                        },
                        statusType: statusData.convertStatus.type,
                        statusKey: statusData.convertStatus.key,
                        TaskType: typeData.convertType.value,
                        TaskTypeKey: typeData.convertType.key,
                        deletedStatusKey : keptKey,
                    }
                    if(sprintObj.folderId){
                        obj.folderObjId = sprintObj.folderId;
                    }else{
                        if(moveTask.folderObjId){
                            delete moveTask.folderObjId;
                            unsetObj = {
                                folderObjId:''
                            }
                        }
                    }
                }
                else {
                    obj = {
                        ProjectID: new mongoose.Types.ObjectId(moveTask.ProjectID),
                        sprintId: new mongoose.Types.ObjectId(sprintObj.id),
                        sprintArray: sprintObj,
                        deletedStatusKey: keptKey,
                    }
                    if(sprintObj.folderId){
                        obj.folderObjId = sprintObj.folderId;
                    }else{
                        if(moveTask.folderObjId){
                            unsetObj = {
                                folderObjId:''
                            }
                            delete moveTask.folderObjId;
                        }
                    }
                }
                if (!carried || assignee) obj.AssigneeUserId = assignee || [];
                if (!carried || watcher) obj.watchers = watcher || [];
                let queryObj = {
                    type: SCHEMA_TYPE.TASKS,
                    data: [
                        {
                            _id: new mongoose.Types.ObjectId(moveTask._id)
                        },
                        {
                            $set: {...obj},
                            $unset: {...unsetObj, planIndex: '', ...(leavesEpic ? epicLinks.UNLINK : {})},
                            $pull: extras.pull
                        },
                        {
                            returnDocument: 'after'
                        }
                    ]
                }
                if (userData && userData.id) {
                const historyObj = {
                    key: "Task_Moved",
                    sprintId: sprintObj.id,
                    mainChat: false
                }
                if(JSON.parse(JSON.stringify(moveTask))?.ProjectID !== projectData.id){
                    historyObj.message = `<b>${userData.Employee_Name}</b> has moved <b>${escapeHtml(moveTask.TaskName)}</b> task from <b>(${escapeHtml(oldProject.ProjectName)}${oldSprintObj.folderId ? '/' + escapeHtml(oldSprintObj.folderName) : ''}/${escapeHtml(oldSprintObj.name)})</b> to <b>(${escapeHtml(projectData.ProjectName)}${sprintObj.folderId ? '/' + escapeHtml(sprintObj.folderName) : ''}/${escapeHtml(sprintObj.name)})</b> project ${isSubTask === true ? '<b>with all its sub tasks</b>' : ''}.`
                }else{
                    historyObj.message = `<b>${userData.Employee_Name}</b> has moved <b>${escapeHtml(moveTask.TaskName)}</b> task from <b>(${oldSprintObj.folderId ?  escapeHtml(oldSprintObj.folderName) + '/' : ''}${escapeHtml(oldSprintObj.name)})</b> to <b>(${sprintObj.folderId ? escapeHtml(sprintObj.folderName) + '/'  : ''}${escapeHtml(sprintObj.name)})</b> sprint ${isSubTask === true ? '<b>with all its sub tasks</b>' : ''}.`
                }
                // Unhandled, this rejects the whole process rather than losing one
                // history line: HandleHistory writes a REQUIRED UserId from
                // userData.id, so any caller that omits it took the server down.
                exports.HandleHistory('task', companyId, projectData.id, moveTask._id, historyObj, userData)
                    .catch((error) => { logger.error(`ERROR IN MOVE TASK HISTORY: ${error && error.message}`); });
                if (extras.dropped.length) {
                    const where = extras.dropped.map(({ entry, list }) => extraLists.listPhrase({ ProjectID: projectData.id }, entry, list, escapeHtml)).join(', ');
                    exports.HandleHistory('task', companyId, projectData.id, moveTask._id, {
                        key: extraLists.HISTORY_KEY,
                        sprintId: sprintObj.id,
                        message: `<b>${escapeHtml(moveTask.TaskName)}</b> moved to another project and is no longer in ${where}.`,
                    }, userData).catch((error) => { logger.error(`ERROR IN MOVE TASK HISTORY: ${error && error.message}`); });
                }
                }
                MongoDbCrudOpration(companyId, queryObj, "findOneAndUpdate").then((ele) => {
                    socketEmitter.emit('update', { type: "update", data: ele , updatedFields: { ...obj, ...(extraLists.extraListsOf(moveTask).length ? { extraLists: extraLists.extraListsOf(ele) } : {}), ...(leavesEpic ? epicLinks.UNLINKED : {}) }, module: 'task', companyId, ...(extras.dropped.length ? { leftLists: extras.dropped.map(({ entry }) => entry) } : {}) });
                    resolve({ status: true, statusText: "MOVE" });
                    if (leavesEpic) epicLinks.epicLeft(companyId, result, { projectId: projectData.id, userData }).catch((error) => logger.error(`move task, the epic it left: ${error && error.message}`));

                    updateCommentCollection(companyId, moveTask,sprintObj,projectData,moveTask._id).catch((err) => { logger.error(`${err},ERROR IN ADD COMMENTS IN SUBTASK`); })
                    if(moveTask.ProjectID !== projectData.id){
                        exports.updateHistoryCollection(companyId, moveTask,projectData,moveTask._id).catch((err) => { logger.error(`${err},ERROR IN ADD HISTORY COLLECTION IN SUBTASK`);});
                        exports.updateTimesheetCollection(companyId, moveTask,projectData,moveTask._id).catch((err) => { logger.error(`${err},ERROR IN ADD TIMESHEET COLLECTION IN SUBTASK`);});
                        exports.updateEstimatedTimeCollection(companyId, moveTask,projectData,moveTask._id).catch((err) => { logger.error(`${err},ERROR IN ADD ESTIMATED TIME COLLECTION IN SUBTASK`);});
                    }
                    exports.removeCommentCount(companyId,oldProject.id,oldSprintObj.id,moveTask._id,moveTask.ParentTaskId).catch((error) => {
                        logger.error(`${error} ERROR IN REMOVE COMMENT COUNT`);
                    })
                    if (!Object.keys(counted).length) return;
                    const incObj = {
                        body: {
                            companyId: companyId,
                            projectId: projectData.id,
                            updateObject :{$inc: counted},
                            folderId: sprintObj?.folderId || null,
                        },
                        params : {
                            id : sprintObj.id
                        }
                    }
                    updateSprintFun(incObj).catch((error) => {
                        logger.error(`error in update task count : ${error}`)
                        // BUG-033 / #87 fix: a failed `$inc` here leaves the
                        // sprint's denormalised `tasks` count drifted from
                        // reality. Trigger an off-loop reconciliation that
                        // recomputes from the tasks collection.
                        scheduleReconciliation(companyId, sprintObj.id);
                    });
                    const decObj = {
                        body: {
                            companyId: companyId,
                            projectId: oldProject.id,
                            updateObject :{$inc: left},
                            folderId: oldSprintObj?.folderId || null,
                        },
                        params : {
                            id : oldSprintObj.id
                        }
                    }
                    updateSprintFun(decObj).catch((error) => {
                        logger.error(`error in update task count : ${error}`)
                        // BUG-033 / #87 fix: same drift risk on the source
                        // sprint when the dec call fails.
                        scheduleReconciliation(companyId, oldSprintObj.id);
                    });
                }).catch((error)=>{
                    logger.error(`${error} ERROR IN MONGO QUERY`);
                    // BUG-033 / #87 fix: the primary findOneAndUpdate above
                    // marked the source task `deletedStatusKey:1`. If the
                    // re-insert into the destination sprint fails here we're
                    // left with both sprints' counts mid-flight. Reconcile
                    // both ends so the user sees correct numbers.
                    scheduleReconciliation(companyId, [sprintObj?.id, oldSprintObj?.id]);
                })
            }).catch(reject)
        } catch (error) {
            reject(error);
        }
    })
}

/* The rows under `topId` go where it went: each takes the chain its new place gives and, when the
 * place is another sprint or project, the target placement through the per-row move, keeping its
 * own people and state. `chain` is the top's new `ancestors`. A deleted row keeps its place, as
 * in the app's own move, but not its old chain. */
exports.carrySubtree = async (companyId, topId, chain, { projectData, sprintObj, oldProject, userData }) => {
    const rows = await loadSubtree(companyId, topId);
    if (!rows.length) return 0;
    await rewriteDescendantAncestors(companyId, topId, chain);
    for (const row of rows) {
        const inPlace = String(row.sprintId) === String(sprintObj.id) && String(row.ProjectID) === String(projectData.id);
        if (inPlace || row.deletedStatusKey === DELETED) continue;
        const from = { id: row.sprintId, folderId: row.folderObjId || null, name: (row.sprintArray && row.sprintArray.name) || '', folderName: (row.sprintArray && row.sprintArray.folderName) || '' };
        await exports.moveTaskFunction(companyId, projectData, sprintObj, row, from, oldProject, null, null, userData, false, true)
            .catch((error) => { logger.error(`carrySubtree ${row._id}: ${error && error.message}`); });
    }
    return rows.length;
};

exports.convertToListSubTask = (companyId, projectData, subTask, sprintObj, oldSprintObj) => {
    return new Promise((resolve, reject) => {
        try {
            let sprintObjData = sprintObj;
            let sprintId = sprintObjData._id
            let sprintName = sprintObjData.name;
            let parseSubTask = JSON.parse(JSON.stringify(subTask))
            let obj = {
                ...parseSubTask,
                sprintId: sprintId,
                sprintArray: {
                    id: sprintId,
                    name: sprintName,
                    value: sprintName.replace(/\s/g, "_").toUpperCase(),
                },
                ParentTaskId: '',
                isParentTask: true,
                ancestors: [],
            }
            delete obj.cascadedBy;
            delete obj.extraLists;
            let unsetObj = {};
            if (sprintObjData.folderId !== undefined && sprintObjData?.folderId) {
                obj.sprintArray.folderId = sprintObjData.folderId,
                obj.sprintArray.folderName = sprintObjData.folderName
                obj.folderObjId = sprintObjData.folderId
            }else{
                if(parseSubTask.folderObjId){
                    unsetObj = {
                        folderObjId:''
                    }
                    delete parseSubTask.folderObjId;
                }
            }

            const schema = SCHEMA_TYPE.TASKS
            const query = {
                type: schema,
                data: [
                    { _id: new mongoose.Types.ObjectId(parseSubTask._id) },
                    { 
                        $set: { ...obj } ,
                        $unset: { ...unsetObj, cascadedBy: '', extraLists: '' }
                    },
                ]
            }
            MongoDbCrudOpration(companyId, query, "updateOne").then(() => {
                exports.removeCommentCount(companyId,projectData.id,oldSprintObj.id,parseSubTask._id).catch((error) => {
                    logger.error(`${error} ERROR IN REMOVE COMMENT COUNT`);
                })
                resolve();
                const decObj = {
                    body: {
                        companyId: companyId,
                        projectId: projectData.id,
                        folderId: oldSprintObj?.folderId || null,
                        updateObject :{$inc: { tasks: -1}},
                    },
                    params : {
                        id : oldSprintObj.id
                    }
                }
                updateSprintFun(decObj).catch((error) => {
                    logger.error(`error in update task count : ${error}`)
                });
                const incObj = {
                    body: {
                        companyId: companyId,
                        projectId: projectData.id,
                        folderId: sprintObj?.folderId || null,
                        updateObject :{$inc: { tasks: 1}},
                    },
                    params : {
                        id : sprintId
                    }
                }
                updateSprintFun(incObj).catch((error) => {
                    logger.error(`error in update task count : ${error}`)
                });
            }).catch((error) => {
                logger.error(`ERROR: ${error}`);
                reject(error);
            });
        } catch (error) {
            reject(error);
        }
    })
}

/* `slot` is where the caller placed the subtask: the kept task, or the nearest task above it that can take the subtask's own subtree. */
exports.mergeSubTask = (companyId, subTask, mergeTask, projectData, oldProject, slot, userData) => {
    return new Promise((resolve, reject) => {
        try {
            const placedUnder = { ParentTaskId: String(slot.parent._id), ancestors: slot.ancestors, isParentTask: false };
            const leavesEpic = epicLinks.leavesEpic(subTask, mergeTask.ProjectID);
            const unsetObj = { cascadedBy: '', ...(leavesEpic ? epicLinks.UNLINK : {}) };
            if (mergeTask.folderObjId) placedUnder.folderObjId = mergeTask.folderObjId;
            else unsetObj.folderObjId = '';
            let obj;
            if (String(subTask.ProjectID) !== String(mergeTask.ProjectID)) {
                let Ind = oldProject.taskStatusData.findIndex((x) => { return x.key === subTask.statusKey });
                let typeInd = oldProject.taskTypeCounts.findIndex((x) => { return x.value === subTask.TaskType });
                const statusData = oldProject.taskStatusData[Ind];
                const typeData = oldProject.taskTypeCounts[typeInd];
                obj = {
                    sprintId: mergeTask.sprintId,
                    sprintArray: {
                        id: mergeTask.sprintId,
                        name: mergeTask.sprintArray.name,
                        value: mergeTask.sprintArray.value,
                    },
                    ...placedUnder,
                    ProjectID: mergeTask.ProjectID,
                    status: {
                        key: statusData.convertStatus.key,
                        value: '',
                        text: statusData.convertStatus.name,
                        type: statusData.convertStatus.type
                    },
                    statusType: statusData.convertStatus.type,
                    statusKey: statusData.convertStatus.key,
                    TaskType: typeData.convertType.value,
                    TaskTypeKey: typeData.convertType.key,
                }
            } else {
                obj = {
                    sprintId: mergeTask.sprintId,
                    sprintArray: {
                        id: mergeTask.sprintId,
                        name: mergeTask.sprintArray.name,
                        value: mergeTask.sprintArray.value,
                    },
                    ...placedUnder,
                    ProjectID: mergeTask.ProjectID,
                }
            }
            let queryObj = {
                type: SCHEMA_TYPE.TASKS,
                data: [
                    {
                        _id: new mongoose.Types.ObjectId(subTask._id)
                    },
                    {
                        $set: {...obj},
                        $unset: unsetObj
                    },
                    {
                        returnDocument: 'after'
                    }
                ]
            }
            MongoDbCrudOpration(companyId,queryObj,"findOneAndUpdate").then((result) => {
                socketEmitter.emit('update', { type: "update", data: result , updatedFields: leavesEpic ? { ...obj, ...epicLinks.UNLINKED } : obj, module: 'task', companyId });
                resolve({ status: true, statusText: "Sub Task merged Successfully" });
                if (leavesEpic) epicLinks.epicLeft(companyId, subTask, { projectId: mergeTask.ProjectID, userData }).catch((error) => logger.error(`merge subtask, the epic it left: ${error && error.message}`));
                let mergeId = slot.parent._id;
                let incObj = {
                    type: SCHEMA_TYPE.TASKS,
                    data: [
                        { _id: new mongoose.Types.ObjectId(mergeId) },
                        {$inc: {"subTasks": 1}},
                        {returnDocument: 'after'}
                    ]
                }
                MongoDbCrudOpration(companyId,incObj,"findOneAndUpdate").then((res)=>{
                    socketEmitter.emit('update', { type: "update", data: res , updatedFields: {subTasks: res.subTasks}, module: 'task', companyId });
                }).catch((err) => {
                    logger.error(`ERROR in ${err}`);
                })
                if(subTask.sprintId !== mergeTask.sprintId || JSON.parse(JSON.stringify(subTask)).ProjectID !== JSON.parse(JSON.stringify(mergeTask)).ProjectID){
                    const incCountObj = {
                        body: {
                            companyId: companyId,
                            projectId: mergeTask.ProjectID,
                            folderId: mergeTask?.folderObjId || null,
                            updateObject :{$inc: { tasks: 1}},
                        },
                        params : {
                            id : mergeTask.sprintId
                        }
                    }
                    updateSprintFun(incCountObj).catch((error) => {
                        logger.error(`error in update task count : ${error}`)
                        // BUG-033 / #87 fix: reconcile drift on count failure.
                        scheduleReconciliation(companyId, mergeTask.sprintId);
                    });
                    const decObj = {
                        body: {
                            companyId: companyId,
                            projectId: String(subTask.ProjectID),
                            folderId: subTask?.folderObjId || null,
                            updateObject :{$inc: { tasks: -1}},
                        },
                        params : {
                            id : subTask.sprintId
                        }
                    }
                    updateSprintFun(decObj).catch((error) => {
                        logger.error(`error in update task count : ${error}`)
                        // BUG-033 / #87 fix: reconcile drift on count failure.
                        scheduleReconciliation(companyId, subTask.sprintId);
                    });
                }
                exports.removeCommentCount(companyId,projectData.id,subTask.sprintId,subTask._id).catch((error) => {
                    logger.error(`${error} ERROR IN REMOVE COMMENT COUNT`);
                })
            }).catch((err) => {
                logger.error(`ERROR in merge task ${err}`);
                reject(err);
            })
        } catch (error) {
            reject(error);
        }
    })
}

/* `chain` is the copy's `ancestors`: the copies above it, root first. The source's own subtasks are copied under the copy. */
exports.duplicateSubTaskFunction = (companyId, projectData, sprintObj, subtask, parentId, userData, oldProject, duplicateData, chain = [String(parentId)], copied = null) => {
    return new Promise((resolve, reject) => {
        try {
            let obj = {};
            let parsedMap = JSON.parse(JSON.stringify(subtask))
            if (JSON.parse(JSON.stringify(subtask))?.ProjectID !== projectData.id) {
                let Ind = oldProject.taskStatusData.findIndex((x) => { return x.key === subtask.statusKey });
                let typeInd = oldProject.taskTypeCounts.findIndex((x) => { return x.value === subtask.TaskType });
                let statusData = oldProject.taskStatusData[Ind];
                let typeData = oldProject.taskTypeCounts[typeInd];
                obj = {
                    ...parsedMap,
                    ProjectID: projectData.id,
                    sprintId: sprintObj.id,
                    sprintArray: sprintObj,
                    status: JSON.stringify({
                        key: statusData.convertStatus.key,
                        value: '',
                        text: statusData.convertStatus.name,
                        type: statusData.convertStatus.type
                    }),
                    statusType: statusData.convertStatus.type,
                    statusKey: statusData.convertStatus.key,
                    TaskType: typeData.convertType.value,
                    TaskTypeKey: typeData.convertType.key,
                    AssigneeUserId: [],
                    ParentTaskId: parentId,
                    attachments: duplicateData.includes('Attachments') && subtask.attachments ? subtask.attachments || [] : [],
                    DueDate: duplicateData.includes('Due Date') && subtask.DueDate !== undefined && subtask.DueDate !== null ? new Date(subtask.DueDate) || null : null,
                    dueDateDeadLine: duplicateData.includes('Due Date') && subtask.dueDateDeadLine && subtask.dueDateDeadLine.length ? subtask.dueDateDeadLine.map((x) => ({ date: x && x.date ? new Date(x.date) : '' })) : [],
                    checklistArray: duplicateData.includes('Checklists') && subtask.checklistArray ? subtask.checklistArray : [],
                    startDate: subtask.startDate !== undefined ? new Date(subtask.startDate) || null : null,
                }
            } else {
                obj = {
                    ...parsedMap,
                    ProjectID: subtask.ProjectID,
                    sprintId: sprintObj.id,
                    sprintArray: sprintObj,
                    ParentTaskId: parentId,
                    AssigneeUserId: [],
                    attachments:  [],
                    DueDate: duplicateData.includes('Due Date') && subtask.DueDate !== undefined && subtask.DueDate !== null ? new Date(subtask.DueDate) || null : null,
                    dueDateDeadLine: duplicateData.includes('Due Date') && subtask.dueDateDeadLine && subtask.dueDateDeadLine.length ? subtask.dueDateDeadLine.map((x) => ({ date: x && x.date ? new Date(x.date) : '' })) : [],
                    checklistArray: duplicateData.includes('Checklists') && subtask.checklistArray ? subtask.checklistArray : [],
                    startDate: subtask.startDate !== undefined ? new Date(subtask.startDate) || null : null,
                }
            }
            if(sprintObj.folderId){
                obj.folderObjId = sprintObj.folderId;
            }else{
                delete obj.folderObjId;
            }
            delete obj._id;
            delete obj.cascadedBy;
            obj.ancestors = chain;
            let object = {
                type:SCHEMA_TYPE.PROJECTS,
                data: [
                    { _id : new mongoose.Types.ObjectId(obj.ProjectID)},
                    {$inc: {
                        'taskTypeCounts.$[elementIndex].taskCount': 1,
                        lastTaskId:1
                    }},
                    {
                        arrayFilters: [
                            { "elementIndex.key": obj.TaskTypeKey}
                        ],
                        returnDocument: 'after'
                    }
                ]
            }
            MongoDbCrudOpration(companyId, object, "findOneAndUpdate").then(async (response) => {
                obj.TaskKey = projectData.ProjectCode + '-' +  response.lastTaskId;
                const keptEpic = await epicLinks.epicOfCopy(companyId, subtask, obj.ProjectID);
                if (keptEpic) obj.epicId = keptEpic;
                else delete obj.epicId;
                exports.HandleTask(companyId, obj, false, null, userData).then(async (taskResult) => {
                    if (copied) copied.set(String(subtask._id), String(taskResult.id));
                    if (taskResult.status) epicLinks.epicJoined(companyId, keptEpic, obj).catch((error) => logger.error(`duplicate subtask, the epic of the copy: ${error && error.message}`));
                    if(duplicateData.includes('Attachments')){
                        copyFieldFiles({ companyId, source: subtask, target: { _id: taskResult.id, ProjectID: projectData.id } })
                            .catch((error) => logger.error(`field files copy on duplicate: ${error && error.message}`));
                        if(subtask.attachments.length > 0) {
                            /* Only a file stored for the source task is copied; any other key stays as it was, read under its own owner. */
                            const promises = subtask.attachments.map(async (x) => {
                                const previousUrl = x.url;
                                if (!(await isTaskStoredFile(companyId, subtask, previousUrl))) return;
                                let lastSlashIndex = previousUrl.lastIndexOf('/');
                                let fileName = previousUrl.substring(lastSlashIndex + 1);
                                x.url = `Project/${projectData.id}/Sprint/${taskResult.id}/Attachment/${fileName}`;
                                await handleTaskAttachmentsDuplicateFunctionality(companyId, previousUrl, x.url);
                            });
                            Promise.allSettled(promises).then(() => {
                                let updateObj = {
                                    type: SCHEMA_TYPE.TASKS,
                                    data: [
                                        {
                                            _id: new mongoose.Types.ObjectId(taskResult.id)
                                        },
                                        {
                                            $set: {attachments : subtask.attachments}
                                        },
                                        {
                                            returnDocument: 'after'
                                        }
                                    ]
                                }
                                MongoDbCrudOpration(companyId, updateObj, "findOneAndUpdate").then((ele)=>{
                                    socketEmitter.emit('update', { type: "update", data: ele , updatedFields: {attachments : subtask.attachments}, module: 'task', companyId });
                                })
                            })
                        }
                    }
                    let updateObject = {
                        $inc: { tasks: 1}
                    }
                    const countObj = {
                        body: {
                            companyId: companyId,
                            projectId: projectData.id,
                            updateObject :updateObject
                        },
                        params : {
                            id :obj.sprintId
                        }
                    }
                    if(obj.folderObjId){
                        countObj.body.folder = {
                            folderId: obj.folderObjId,
                            folderName: obj.sprintArray.folderName
                        }
                    }

                    updateSprintFun(countObj).catch((error) => {
                        logger.error(`error in update task count : ${error}`)
                    });
                    const ownSubtasks = await MongoDbCrudOpration(companyId, {
                        type: SCHEMA_TYPE.TASKS,
                        data: [{ ParentTaskId: String(subtask._id), deletedStatusKey: { $nin: [1] } }],
                    }, 'find').catch(() => []);
                    await Promise.allSettled((ownSubtasks || []).map((own) => exports.duplicateSubTaskFunction(companyId, projectData, sprintObj, own, taskResult.id, userData, oldProject, duplicateData, [...chain, String(taskResult.id)], copied)));
                    resolve({ status: true, statusText: "Duplicate Task Added"});
                    try {
                        if (duplicateData.includes('Activity')) {
                            exports.addHistoryCollection(companyId, projectData, subtask, taskResult, sprintObj).catch((err) => { logger.error(`${err},ERROR IN ADD HISTORY IN SUBTASK`); })
                        }
                        if (duplicateData.includes('Comments')) {
                            addCommentCollection(companyId, projectData, subtask, taskResult, sprintObj, userData)
                            .catch((err) => { logger.error(`${err},ERROR IN ADD COMMENTS IN SUBTASK`); })
                        }
                    } catch (error) {
                        reject()
                        logger.error(`${error}ERROR add comment and Activity collection`);
                    }
                }).catch((error) => {
                    logger.error(`${error}ERROR in create task`);
                    reject(error)
                })
            }).catch((err) => {
                reject(err)
            })
        } catch (error) {
            reject(error);
        }
    })
}

exports.addHistoryCollection = (companyId, projectData, task, newTaskData, sprintObj) => {
    return new Promise(async (resolve, reject) => {
        try {
            const history = await MongoDbCrudOpration(companyId, {type: SCHEMA_TYPE.HISTORY,data: [{TaskId : task._id}]}, "find").then((querySnapshot) => {
                if (querySnapshot.length == 0) {
                    return [];
                } else {
                    return querySnapshot;
                }
            })
            let historyToInsert = [];
            history.filter((x) => x.Key !== 'Task_Created').forEach((data) => {
                const obj = {
                    'Type': data.Type,
                    'Key': data.Key,
                    'UserId': data.UserId,
                    'ProjectId': projectData.id,
                    'TaskId': newTaskData.id,
                    'Message': data.Message,
                    createdAt:data.createdAt,
                    updatedAt:data.updatedAt,
                }
                historyToInsert.push(obj);
            });

            let obj = {
                type: SCHEMA_TYPE.HISTORY,
                data: [historyToInsert]
            }
            MongoDbCrudOpration(companyId,obj,'insertMany').then(()=>{
                resolve({ 'status': true, statusText: 'Added HISTORY'});
            }).catch((err) => {
                reject({ status: false, error: err });
            })
        } catch (error) {
            reject({status: false, error: error});
        }
    })
}

/* A row's unread count comes off every task above it: the parent named by the caller (the one
 * the row is leaving) and the tasks above that, or the row's own stored chain. */
exports.removeCommentCount = async (companyId,projectId,sprintId,taskId,parentTaskId = '') => {
    const parentTaskField = await parentCountFields(companyId, { projectId, sprintId, taskId, parentTaskId })
        .catch(() => (parentTaskId ? [`parentTask_${projectId}_${sprintId}_${parentTaskId}_comments`] : []));
    return new Promise((resolve,reject) => {
        try {
            const sprintFieldName = `sprint_${projectId}_${sprintId}_comments`;
            const taskFieldName = `task_${projectId}_${sprintId}_${taskId}_comments`;
            let obj = {
                type: dbCollections.USERID,
                data: [{
                    [taskFieldName]: {
                        $gte: 0
                    }
                }]
            }
            MongoDbCrudOpration(companyId,obj,"find").then((responsee) => {
                if(responsee.length > 0){
                    let obj = {
                        type: dbCollections.USERID,
                        data: [{
                            [taskFieldName]: {
                                $gte: 0
                            }
                        }]
                    }
                    MongoDbCrudOpration(companyId,obj,"find").then((ele)=>{
                        if (ele && ele.length) {
                            let count = 0;
                            let countFunction = (row) => {
                                if (count >= ele.length) {
                                    responsee.forEach((x) => {
                                        let prevCount = x[taskFieldName] || 0;
                                        updateSprintCount(companyId,[x], taskFieldName, sprintFieldName, parentTaskField, -prevCount, () => {
                                            resolve(true);
                                        })
                                    })
                                } else {
                                    let upObj = {
                                        type: dbCollections.USERID,
                                        data: [
                                            { _id: row._id },
                                            { 
                                                $unset: {
                                                    [taskFieldName]: ""
                                                }
                                            },
                                            { returnDocument: 'after' }
                                        ]
                                    }
                                    MongoDbCrudOpration(companyId,upObj,"findOneAndUpdate").then((dty)=>{
                                        socketEmitter.emit('update', { 
                                            type: "update", 
                                            data: dty, 
                                            module: 'userIdNotification',
                                            companyId
                                        });
                                        count++;
                                        countFunction(ele[count]);
                                    }).catch((error) => {
                                        logger.error(`${error} ERROR IN MONGO QUERY`);
                                        count++;
                                        countFunction(ele[count]);
                                    });
                                }
                            }
                            countFunction(ele[count]);
                        }
                    }).catch((error) => {
                        logger.error(`${error} ERROR IN MONGO QUERY`);
                    })
                }else{
                    resolve(true);
                }
            })
        } catch (error) {
            reject(error)
        }
    })
}

exports.updateHistoryCollection = (companyId,task,newProjectData,taskId) => {
    return new Promise((resolve,reject) => {
        try {
            let obj = {
                type: SCHEMA_TYPE.HISTORY,
                data: [
                    {
                        TaskId: new mongoose.Types.ObjectId(task._id)
                    },
                    {
                        ProjectId : newProjectData.id,
                        TaskId : taskId
                    },
                    { timestamps: false }
                ]
            }
            MongoDbCrudOpration(companyId,obj,"updateMany").then(() => {
                resolve();
            }).catch((error) => {
                logger.error(`${error}ERROR IN UPDATE COMMENTS`);
            })
        } catch (error) {
            reject(error)
        }
    })
}

exports.getTaskCount = async(companyId, sprintId) => {
    try {
        return new Promise(async(resolve,reject) => {
            try {
                const query = {
                    type: dbCollections.TASKS,
                    data: [
                        [
                            {
                                $match: {
                                    sprintId: new mongoose.Types.ObjectId(sprintId),
                                    deletedStatusKey: { $in: [0, 2, undefined] }
                                }
                            },
                            { $count: "count" }
                        ]
                    ]
                };

                const response = await MongoDbCrudOpration(companyId, query, "aggregate");

                const taskCount = response[0]?.count || 0;

                resolve({ success: true, count: taskCount });
            } catch (error) {
                reject(error);
            }
        })
    } catch (error) {
        console.error(`Error fetching task count: ${error}`);
        return { success: false, error: "Error fetching task count" };
    }
}

// SOCKET-PERFORMANCE-PLAN #9 (Phase 2): every task create awaited this
// function, and the inner `getTaskCount` fires an aggregate pipeline
// against the tasks collection. Under task-heavy load (bulk imports, AI
// project plan generation) it serialized every write behind a sequential
// DB round-trip and inflated the time the connection pool spent saturated.
//
// Cache the boolean result for SPRINT_PLAN_CHECK_TTL_SECONDS keyed by
// `companyId:sprintId`. Trade-offs:
//   - up to TTL seconds of over-allocation after a sprint hits its task
//     ceiling (next attempt within the window still sees the cached
//     `true`). Plan limits are soft caps — the tolerance is acceptable.
//   - up to TTL seconds of denial after a plan upgrade flips a previously
//     blocked sprint. Same window, opposite direction. Documented so we
//     can shorten TTL later if a customer complaint surfaces it.
exports.getTotalSprintCount = async (companyId, sprintId) => {
    const cacheKey = `sprintPlanCheck:${companyId}:${sprintId}`;
    const cached = await cache.get(cacheKey);
    if (cached !== undefined) return cached;

    return new Promise(async (resolve, reject) => {
        try {
            Promise.allSettled([exports.getTaskCount(companyId, sprintId), getCachedCompanyData(companyId)]).then(async (results) => {
                const resolvedPromises = results.filter((result) => result.status === 'fulfilled');
                if (resolvedPromises.length === 2) {
                    const [sprintCountResult, cachedCompanyResult] = resolvedPromises.map((result) => result.value);

                    const hasPermission = await exports.checkPlanPermission(cachedCompanyResult.data, sprintCountResult.count);

                    await cache.set(cacheKey, hasPermission, SPRINT_PLAN_CHECK_TTL_SECONDS);
                    resolve(hasPermission);
                } else {
                    // Don't cache transient failures — we want the next call
                    // to re-try fresh once Mongo / company-data come back.
                    resolve(false);
                }
            })
        } catch (error) {
            reject(error);
        }
    })
}

exports.checkPlanPermission = async (companyData, totalCreated) => {
    try {
        let planfeatures = JSON.parse(JSON.stringify(companyData.planFeature));

        let perProjectData = planfeatures?.maxTaskPerSprint;

        if (planfeatures === undefined) {
            return false;
        }

        if (perProjectData === null) {
            return true;
        } else {
            if (perProjectData > totalCreated) {
                return true;
            } else {
                return false;
            }
        }
    } catch (error) {
        logger.error(`Error ${error}`);
        return false;
    }
};

exports.updateTimesheetCollection = (companyId,task,newProjectData,taskId) => {
    return new Promise((resolve,reject) => {
        try {
            let obj = {
                type: SCHEMA_TYPE.TIMESHEET,
                data: [
                    {
                        TicketID: task._id
                    },
                    {
                        ProjectId : newProjectData.id,
                        TicketID : taskId
                    },
                    { timestamps: false }
                ]
            }
            MongoDbCrudOpration(companyId,obj,"updateMany").then(() => {
                resolve();
            }).catch((error) => {
                logger.error(`${error}ERROR IN UPDATE TIMESHEET COLLECTION`);
            })
        } catch (error) {
            reject(error)
        }
    })
}

exports.updateEstimatedTimeCollection = (companyId,task,newProjectData,taskId) => {
    return new Promise((resolve,reject) => {
        try {
            let obj = {
                type: SCHEMA_TYPE.ESTIMATES_TIME,
                data: [
                    {
                        TaskId: task._id
                    },
                    {
                        ProjectId : newProjectData.id ,
                        TaskId : taskId  
                    },
                    { timestamps: false }
                ]
            }
            MongoDbCrudOpration(companyId,obj,"updateMany").then(() => {
                resolve();
            }).catch((error) => {
                logger.error(`${error}ERROR IN UPDATE ESTIMATE TIME COLLECTION`);
            })
        } catch (error) {
            reject(error)
        }
    })
}