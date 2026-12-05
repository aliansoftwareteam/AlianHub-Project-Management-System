import * as env from '@/config/env';
import { apiRequest } from "../../services";
import Store from '@/store/index'
import Swal from '@/utils/lazySwal';
import { instantEdit, tellViews } from '@/utils/instantTaskEdit';
import { holdOwnLeave } from '@/utils/taskUpdateMarker';

const actorOf = (userData) => ({
    "Employee_Name": userData.Employee_Name,
    "id": userData.id,
    "companyOwnerId": userData.companyOwnerId
});

const patchTask = (body, statusText) => apiRequest("patch", env.V2_TASKS, body).then((response) => {
    if (response.data.status) return {status: true, statusText, ...(response.data.queuedOffline ? {queueId: response.data.queueId} : {})};
    throw {status: false, error: response.data.error, statusText: response.data.statusText};
}, (error) => {
    throw {status: false, error};
});

const leaving = (taskId, body) => {
    const answered = holdOwnLeave(taskId);
    return apiRequest("patch", "/api/v2/tasks", body).finally(answered);
};

/* A write shown before it is sent: in the store's row, and in each view that keeps its own copy of the task. */
const showInViews = (pid, sprintId, data, updatedFields) => {
    Store.commit('projectData/mutateUpdateFirebaseTasks', {snap: null, op: "modified", pid, sprintId, data, updatedFields});
    tellViews(data._id, updatedFields);
};

class Task {
    create({ data, user, projectData ,indexObj = {}, groupBy}) {
        return new Promise((resolve,reject) => {
            try {
                apiRequest("post", env.V2_TASKS, {
                    data,
                    user: {
                        "Employee_Name": user.Employee_Name,
                        "id": user.id,
                        "companyOwnerId": user.companyOwnerId
                    },
                    projectData,
                    indexObj
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task created successfully", id: response.data.id});
                        Store.commit('projectData/mutateUpdateFirebaseTasks', {snap:null, op: "added", pid:data.ProjectID, sprintId: data.sprintId, data: {...data, _id: response.data.id}, updatedFields:{...data, _id: response.data.id}, groupBy})
                    }else if(response.data.isUpgrade) {
                        resolve(response.data);
                    } 
                    else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    console.error("error:", error);
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        });
    }

    /* -------------- UPDATE KANBAN INDEX FUNCTION FOR TASK -----------------*/

    updateIndex({ indexType, indexValue, project, taskId}) {
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", "/api/v2/tasks", {action: "updateIndex", indexType, indexValue, project, taskId})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task index updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* -------------- UPDATE DUE DATE FUNCTION FOR TASK -----------------*/

    updateDueDate({firebaseObj, project, task, obj,userData, commonDateFormatString,isUpdateTask, announce = false}) {
        return instantEdit({
            task,
            fields: firebaseObj,
            failure: announce ? "Toast.Due_date_not_updated" : "",
            send: () => patchTask({
                action: "updateDueDate",
                commonDateFormatString,
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                firebaseObj,
                project,
                task,
                obj,
                userData: actorOf(userData),
                isUpdateTask
            }, "Task due date updated successfully")
        });
    }

    /* -------------- UPDATE START DATE FUNCTION FOR TASK -----------------*/

    updateStartDate({firebaseObj, project, task, obj,userData, commonDateFormatString,isUpdateTask = true}) {
        return new Promise((resolve,reject) => {
            try {
                const {sprintId,ProjectID} = task;
                showInViews(ProjectID, sprintId, {...task,...firebaseObj}, {...firebaseObj});
                apiRequest("patch", env.V2_TASKS, {
                    action: "updateStartDate",
                    commonDateFormatString,
                    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    firebaseObj,
                    project,
                    task,
                    obj,
                    userData: {
                        "Employee_Name": userData.Employee_Name,
                        "id": userData.id,
                        "companyOwnerId": userData.companyOwnerId
                    },
                    isUpdateTask
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task due date updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* -------------- UPDATE STATUS FUNCTION FOR TASK -----------------*/

    /* Completed-type statuses have type 'close'. When a task that is still
     * blocked by open tasks gets completed, surface a non-blocking warning —
     * the change itself proceeds unchanged. Fire-and-forget. */
    warnIfBlocked({ task, newStatus }) {
        try {
            const isCompleting = newStatus?.statusType === 'close' || newStatus?.status?.type === 'close';
            const hasBlockers = (task?.relations || []).some((rel) => rel.type === 'blocked_by');
            if (!isCompleting || !hasBlockers) return;

            apiRequest('post', '/api/v2/tasks/relations', { action: 'list', taskId: task._id })
            .then((response) => {
                if (!response.data?.status) return;
                const openBlockers = (response.data.data || []).filter((item) =>
                    item.type === 'blocked_by' && item.task && item.task.deletedStatusKey !== 1 && item.task.statusType !== 'close'
                );
                if (openBlockers.length) {
                    const keys = openBlockers.map((item) => item.task.TaskKey).join(', ');
                    Swal.fire({
                        toast: true,
                        position: 'top-end',
                        icon: 'warning',
                        title: `This task is still blocked by ${keys}`,
                        showConfirmButton: false,
                        timer: 6000,
                        timerProgressBar: true,
                    });
                }
            })
            .catch((error) => {
                console.error('ERROR in blocked-task warning: ', error);
            });
        } catch (error) {
            console.error('ERROR in blocked-task warning: ', error);
        }
    }

    updateStatus({ newStatus, prevStatus, projectData, task, userData , isUpdateTask = true, announce = false}) {
        this.warnIfBlocked({ task, newStatus });
        return instantEdit({
            task,
            fields: newStatus,
            failure: announce ? "Toast.Status_not_updated" : "",
            send: () => patchTask({
                action: "updateStatus",
                newStatus,
                prevStatus,
                projectData,
                task,
                isUpdateTask,
                userData: actorOf(userData)
            }, "Task status updated successfully")
        });
    }

    /* -------------- UPDATE PRIORITY FUNCTION FOR TASK -----------------*/

    /* `priorityObj` may be a promise: the icon links it carries are for the history entry, and the row does not wait for them. */
    updatePriority({ firebaseObj ,projectData ,taskData ,priorityObj, userData,isUpdateTask = true, announce = false}) {
        return instantEdit({
            task: taskData,
            fields: firebaseObj,
            failure: announce ? "Toast.Priority_not_updated" : "",
            send: () => Promise.resolve(priorityObj).then((history) => patchTask({
                action: "updatePriority",
                firebaseObj,
                projectData,
                taskData,
                priorityObj: history,
                isUpdateTask,
                userData: actorOf(userData)
            }, "Task priority updated successfully"), (error) => {
                throw {status: false, error};
            })
        });
    }

    /* -------------- UPDATE TASK NAME FUNCTION -----------------*/

    updateTaskName({ firebaseObj,projectData ,taskData ,obj, userData, announce = false}) {
        return instantEdit({
            task: taskData,
            fields: firebaseObj,
            failure: announce ? "Toast.something_went_wrong" : "",
            send: () => patchTask({
                action: "updateTaskName",
                firebaseObj,
                projectData,
                taskData,
                obj,
                userData: actorOf(userData)
            }, "Task name updated successfully")
        });
    } 

      updateTotalEstimatedTime({ firebaseObj,projectData ,taskData ,obj, userData}) {
        return new Promise((resolve,reject) => {
            try {
                const {sprintId,ProjectID} = taskData;
                showInViews(ProjectID, sprintId, {...taskData, ...firebaseObj}, {...firebaseObj});
                apiRequest("patch", env.V2_TASKS, {
                    action: "updateTaskTotalEstimate",
                    firebaseObj,
                    projectData,
                    taskData,
                    obj,
                    userData: {
                        "Employee_Name": userData.Employee_Name,
                        "id": userData.id,
                        "companyOwnerId": userData.companyOwnerId
                    }
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task total estimate update successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    } 

    updateFlag({ task, flagged, reason = "", userData }) {
        const fields = flagged
            ? { flagged: true, flagReason: reason, flaggedBy: userData.id, flaggedAt: new Date().toISOString() }
            : { flagged: false, flagReason: "", flaggedBy: "", flaggedAt: null };
        const previous = { flagged: task.flagged === true, flagReason: task.flagReason || "", flaggedBy: task.flaggedBy || "", flaggedAt: task.flaggedAt || null };
        showInViews(task.ProjectID, task.sprintId, { ...task, ...fields }, fields);
        return patchTask({
            action: "updateFlag",
            companyId: task.CompanyId || localStorage.getItem("selectedCompany") || "",
            taskId: String(task._id),
            flagged,
            reason,
            userData: actorOf(userData)
        }, flagged ? "Task flagged" : "Flag removed").catch((error) => {
            showInViews(task.ProjectID, task.sprintId, { ...task, ...previous }, previous);
            throw error;
        });
    }

    /* -------------- UPDATE STORY POINTS FUNCTION FOR TASK -----------------*/

    updatePoints({ firebaseObj, projectData, taskData, userData }) {
        return new Promise((resolve,reject) => {
            try {
                const {sprintId,ProjectID} = taskData;
                showInViews(ProjectID, sprintId, {...taskData, ...firebaseObj}, {...firebaseObj});
                apiRequest("patch", env.V2_TASKS, {
                    action: "updatePoints",
                    firebaseObj,
                    projectData,
                    taskData,
                    userData: {
                        "Employee_Name": userData.Employee_Name,
                        "id": userData.id,
                        "companyOwnerId": userData.companyOwnerId
                    }
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Story points updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* -------------- UPDATE DATES (start + due together) — Gantt drag / resize -----------------*/

    updateDates({ firebaseObj, projectData, taskData, userData }) {
        return new Promise((resolve,reject) => {
            try {
                const {sprintId,ProjectID} = taskData;
                // Optimistic store update so the Gantt (and every other open view) moves immediately.
                showInViews(ProjectID, sprintId, {...taskData, ...firebaseObj}, {...firebaseObj});
                apiRequest("patch", env.V2_TASKS, {
                    action: "updateDates",
                    firebaseObj,
                    projectData,
                    taskData,
                    userData: {
                        "Employee_Name": userData.Employee_Name,
                        "id": userData.id,
                        "companyOwnerId": userData.companyOwnerId
                    }
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task dates updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* rows: [{ task, startDate, DueDate }], written in one request; a failed write puts every task's old dates back. */
    async updateDatesBatch({ rows, userData }) {
        const commitDates = (task, dates) => Store.commit('projectData/mutateUpdateFirebaseTasks', {
            snap: null, op: "modified", pid: task.ProjectID, sprintId: task.sprintId, data: { ...task, ...dates }, updatedFields: { ...dates },
        });
        const previous = rows.map(({ task }) => ({ startDate: task.startDate, DueDate: task.DueDate }));
        rows.forEach(({ task, startDate, DueDate }) => commitDates(task, { startDate, DueDate }));
        try {
            const response = await apiRequest("post", env.V2_TASKS_BULK, {
                action: "bulkUpdateDates",
                dates: rows.map(({ task, startDate, DueDate }) => ({ taskId: task._id, startDate, DueDate })),
                userData: { Employee_Name: userData.Employee_Name, id: userData.id, companyOwnerId: userData.companyOwnerId },
            });
            if (!response?.data?.status) throw new Error(response?.data?.statusText || "bulkUpdateDates failed");
            return response.data.data;
        } catch (error) {
            rows.forEach(({ task }, at) => commitDates(task, previous[at]));
            throw error;
        }
    }

    /* -------------- UPDATE ASSIGNEE ADD OR ASSIGNEE REMOVE FUNCTION FOR TASK -----------------*/

    updateAssignee({ firebaseObj,projectData ,taskData,employeeName,type,userData,isUpdateTask = true, announce = false}) {
        const uid = firebaseObj.AssigneeUserId;
        const held = taskData.AssigneeUserId || [];
        let assignee = held.filter((id) => id !== uid);
        if(type === 'assigneeAdd') assignee = [...new Set([...held, uid])];
        else if(type === 'replace') assignee = [].concat(uid || []);
        return instantEdit({
            task: taskData,
            fields: { AssigneeUserId: assignee },
            failure: announce ? "Toast.Assignee_not_updated" : "",
            send: () => patchTask({
                action: "updateAssignee",
                firebaseObj,
                projectData,
                taskData,
                employeeName,
                type,
                isUpdateTask,
                userData: actorOf(userData)
            }, "Task assignee updated successfully")
        });
    }

    /* -------------- UPDATE TASK LEADER (CREATED BY) -----------------*/

    updateTaskLeader({ firebaseObj, projectData, taskData, employeeName, userData, isUpdateTask = true }) {
        return new Promise((resolve, reject) => {
            try {
                const newLeaderId = firebaseObj && firebaseObj.Task_Leader;
                if (!newLeaderId) {
                    reject({ status: false, error: new Error("Task_Leader is required") });
                    return;
                }

                const { sprintId, ProjectID } = taskData;

                showInViews(ProjectID, sprintId, { ...taskData, Task_Leader: newLeaderId }, { ...firebaseObj });

                apiRequest("patch", env.V2_TASKS, {
                    action: "updateTaskLeader",
                    firebaseObj,
                    projectData,
                    taskData,
                    employeeName,
                    isUpdateTask,
                    userData: {
                        "Employee_Name": userData.Employee_Name,
                        "id": userData.id,
                        "companyOwnerId": userData.companyOwnerId
                    }
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({ status: true, statusText: "Task leader updated successfully" });
                    } else {
                        reject({ status: false, error: response.data.error });
                    }
                })
                .catch((error) => {
                    reject({ status: false, error: error });
                });
            } catch (error) {
                reject({ status: false, error: error });
            }
        });
    }

    /* -------------- UPDATE TASK WATCHER -----------------*/
    updateWatcher({companyId, projectId, sprintId, taskId, userId, add,userData,employeeName, watchers: watchersArr}) {
        return new Promise((resolve,reject) => {
            try {
                const held = watchersArr || [];
                const watchers = add ? Array.from(new Set([...held, userId])) : held.filter((id) => id !== userId);
                showInViews(projectId, sprintId, {_id: taskId, watchers}, {watchers});
                apiRequest("patch", env.V2_TASKS, {action: "updateWatcher", companyId, projectId, sprintId, taskId, userId, add,userData,employeeName})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task watcher updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* -------------- UPDATE TAGS -----------------*/
    updateTags({companyId, projectId, sprintId, taskId, tagsArray, tagId, operation}) {
        return new Promise((resolve,reject) => {
            try {
                let tags = tagsArray;
                
                if(operation === 'add'){
                    tags.push(tagId);
                    tags = Array.from(new Set(tags));
                }else{
                    tags = tags.filter((id) => id!== tagId);
                }
                showInViews(projectId, sprintId, {_id: taskId, tagsArray: tags}, {tagsArray: tags});
                apiRequest("patch", env.V2_TASKS, {action: "updateTags", companyId, projectId, sprintId, taskId, tagId, operation})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task tags updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* `localUpdateArray` is the checklist as it will be once saved; without it nothing is shown before the answer. */
    updateChecklistsv2({data, projectId,taskId,historyObj,sprintId,companyId,ops,taskData,localUpdateArray}){
        const send = () => patchTask({action: "updateChecklists", companyId, projectId, sprintId, taskId, data, operation:ops,historyObj,taskData}, "Checklist updated successfully");
        if (!Array.isArray(localUpdateArray)) return send();
        return instantEdit({
            task: {...taskData, _id: taskId, ProjectID: projectId, sprintId},
            fields: {checklistArray: localUpdateArray},
            failure: "Toast.Checklist_not_saved",
            send
        });
    }

    /* -------------- UPDATE ATTACHMENTS -----------------*/
    updateAttachments({companyId, sprintId, taskId, taskData, id = "", operation, data = {}, userData,projectData }) {
        return new Promise((resolve,reject) => {
            try {
                let attachments = taskData.attachments;

                const index = attachments.findIndex((x) => x.id === id);
                if(operation === 'add'){
                    if(index === -1) {
                        attachments.push(data);
                    }
                }else{
                    attachments.splice(index, 1);
                }
                
                const {ProjectID} = taskData;
                showInViews(ProjectID, sprintId, {...taskData, attachments}, {attachments});
                apiRequest("patch", env.V2_TASKS, {action: "updateAttachments", companyId, sprintId, taskId, taskData, id, operation, data, userData,projectData})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task attachments updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* -------------- UPDATE DESCRIPTION -----------------*/
    updateDescription({companyId, projectData, sprintId, task = {}, userData, text = ""}) {
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", env.V2_TASKS, {action: "updateDescription", companyId, projectData, sprintId, task, userData, text})
                .then((response) => {
                    if (response.data.status) {
                        if (task._id && text?.blocks) tellViews(task._id, {descriptionBlock: text.blocks, rawDescription: text.text});
                        resolve({status: true, statusText: "Task description updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    /* -------------- MARK AS FAVOURITE -----------------*/
    markAsFavourite({companyId,taskData, userId}) {
        return new Promise((resolve, reject) => {
            try {
                const index = taskData && taskData.favouriteTasks ? taskData.favouriteTasks.findIndex((item) => item === userId) : -1;
                let favouriteTasks = taskData.favouriteTasks;
                let type = "";
                let updateFavouriteTasks;

                if(index === -1) {
                    type = "add";
                    updateFavouriteTasks = userId;
                    favouriteTasks.push(userId);
                    favouriteTasks = Array.from(new Set(favouriteTasks));
                } else {
                    type = "remove";
                    updateFavouriteTasks = taskData.favouriteTasks[index];
                    favouriteTasks = favouriteTasks.filter((id) => id!== userId);
                }
                
                const {sprintId,ProjectID} = taskData;
                Store.commit('projectData/mutateUpdateFirebaseTasks', {snap:null, op: "modified", pid:ProjectID, sprintId, data: {...taskData, favouriteTasks: favouriteTasks},updatedFields:{favouriteTasks}});

                apiRequest("patch", env.V2_TASKS, {action: "updateMarkAsFavourite",companyId,taskId:taskData._id,updateDetail:updateFavouriteTasks,type})
                .then((response) => {
                    if(response.status === 200){
                        resolve({status: response.status, statusText: `${type === "add" ? "Added to" : "Removed from"} favorite`});
                    }else{
                        resolve({status: response.status});
                    }
                })
                .catch((error) => {
                    reject(error)
                    console.error("ERROR in update task watcher: ", error.message);
                })
            } catch (error) {
                reject(error)
            }
        });
    }

    /* -------------- UPDATE ARV+CHIEVE/DELETE/RESTORE -----------------*/
    updateArchiveDelete({companyId, projectData, sprintId, task = {}, userData, deletedStatusKey = 0}) {
        return new Promise((resolve,reject) => {
            try {
                const {ProjectID} = task;
                Store.commit('projectData/mutateUpdateFirebaseTasks', {snap:null, op: "modified", pid:ProjectID, sprintId, data: {...task, deletedStatusKey},updatedFields:{deletedStatusKey}});
                apiRequest("patch", env.V2_TASKS, {action: "updateArchiveDelete", companyId, projectData, sprintId, task, userData, deletedStatusKey})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Task description updated successfully"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    convertToSubTask({companyId, projectData, sprintId, selectedTaskId,taskId,oldProject,isSubTask,userData}) {
        return new Promise((resolve,reject) => {
            try {
                leaving(selectedTaskId, {action: "convertToSubTask", companyId, projectData, sprintId, selectedTaskId,taskId,oldProject,isSubTask,userData})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "converted",data:response.data.data});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    moveTask({companyId, projectData, sprintObj, moveTaskId,oldSprintObj,oldProject,isSubTask,assignee,watcher,userData}) {
        return new Promise((resolve,reject) => {
            try {
                leaving(moveTaskId, {action: "moveTask", companyId, projectData, sprintObj, moveTaskId, oldSprintObj,oldProject,isSubTask,assignee,watcher,userData})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "moved",data:response.data.data});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    convertToList({companyId, projectData, taskId, userData, folderData, sprintObj,isSubTask}) {
        return new Promise((resolve,reject) => {
            try {
                leaving(taskId, {action: "convertToList", companyId, projectData, taskId, userData, folderData, sprintObj,isSubTask})
                .then((response) => {
                    if (response.data.status) {
                        Store.commit('projectData/mutateSprints', {op: "added", data: response.data.data});
                        resolve({status: true, statusText: "convert To List",data:response.data.data});
                    } else {
                        reject({status: false, error: response.data.error});
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error});
                })
            } catch (error) {
                reject({status: false, error: error});
            }
        });
    }

    mergeTask({companyId, projectData, taskId, mergeTaskId,oldProject,isSubTask,userData}) {
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", "/api/v2/tasks", {action: "mergeTask", companyId, projectData, taskId, mergeTaskId,oldProject,isSubTask,userData})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "merge",data:response.data.data});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    duplicateTask({companyId, projectData, sprintObj, selectedTaskId,oldProject,userData,isSubTask,duplicateData,assignee,watcher,taskName,oldSprintObj}) {
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", "/api/v2/tasks", {action: "duplicateTask", companyId, projectData, sprintObj, selectedTaskId,oldProject,userData,isSubTask,duplicateData,assignee,watcher,taskName,oldSprintObj})
                .then((response) => {
                    if (response.data.data.status) {
                        resolve(response.data);
                    } 
                    else if(response.data.data.isUpgrade) {
                        resolve(response.data);
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }
    updateQueueList({CompanyId, projectId, sprintId, taskId,userId,actionType,taskName,userData, queueListArray: queueList}) {
        return new Promise((resolve,reject) => {
            try {
                let axiosData = {
                    CompanyId : CompanyId,
                    projectId : projectId,
                    action: "updateQueueList",
                    sprintId:sprintId,
                    taskId:taskId,
                    userId:userId,
                    actionType:actionType,
                    taskName:taskName,
                    userData:userData
                }

                let queueListArray = queueList;
                if(actionType === 'add'){
                    queueListArray.push(userId);
                    queueListArray = Array.from(new Set(queueListArray));
                }else{
                    queueListArray = queueListArray.filter((id) => id!== userId);
                }

                Store.commit('projectData/mutateUpdateFirebaseTasks', {snap:null, op: "modified", pid:projectId, sprintId, data: {_id: taskId, queueListArray},updatedFields:{queueListArray}});
                
                apiRequest("patch", env.V2_TASKS, axiosData)
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "updateQueueList",taskId: response.data.data.taskId});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    convertToTask({companyId, projectData, taskId, sprintObj,parentTaskId,oldSprintObj,oldProject}) {
        return new Promise((resolve,reject) => {
            try {
                leaving(taskId, {action: "convertToTask", companyId, projectData, taskId, sprintObj,parentTaskId,oldSprintObj,oldProject})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "convertToTask"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    createSubTaskWithAi({companyId,userId,subTitles,sprintObj,projectData,userData,parentTask,type}){
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", "/api/v2/tasks", {action: "createSubTaskWithAi", companyId,userId,subTitles,sprintObj,projectData,userData,parentTask,type})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Created",data : response.data.data});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    updateTaskCustomField({companyId,taskId,updateDetail,customFieldId,taskObj}){
        return new Promise((resolve,reject) => {
            try {
                const updateTask = taskObj;
                updateTask.customField = {...updateTask?.customField,[updateDetail._id]:{
                    fieldValue:updateDetail.fieldValue,
                    _id:updateDetail._id
                }}
                Store.commit('projectData/mutateUpdateFirebaseTasks', {snap:null, op: "modified", pid:updateTask.ProjectID || '', sprintId:updateTask?.sprintId || '', data: {...updateTask},updatedFields:{...updateTask}});
                apiRequest("patch", env.V2_TASKS, {action: "updateTaskCustomField", companyId,taskId,updateDetail,customFieldId})
                .then((response) => {
                    if (response.data.status && response?.data?.data?.data && Object.keys(response?.data?.data?.data)?.length) {
                        resolve({status: true, statusText: "Created",data : response.data.data});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    updateLastMessageTime({ companyId, taskId, msgObj }) {
        return new Promise((resolve, reject) => {
            try {
                apiRequest("patch", env.V2_TASKS, { action: "updateLastMessageTime", companyId, taskId, msgObj }).then(() => {
                    resolve({ status: true, statusText: "updateLastMessageTime updated successfully" });
                })
                .catch((error) => {
                    reject({ status: false, error: error })
                })
            } catch (error) {
                reject({ status: false, error: error })
            }
        })
    }

    updateAiChecklist({companyId,taskId,checklistArray,userData,sprintId,projectId}){
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", env.V2_TASKS, {action: "AddAiChecklist", companyId,taskId,checklistArray,userData,sprintId,projectId})
                .then((response) => {
                    Store.commit('projectData/mutateUpdateFirebaseTasks', {snap:null, op: "modified", pid:projectId, sprintId, data: {_id: taskId, checklistArray: checklistArray},updatedFields:{checklistArray: checklistArray}});
                    if (response.data.status === 200) {
                        resolve({status: true, statusText: "Created",data : response.data.data});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    updateTaskType({firebaseObj,projectData,taskData,prevStatus,userData,isUpdateTask}){
        return new Promise((resolve, reject) => {
            try {
                const {sprintId,ProjectID} = taskData;
                showInViews(ProjectID, sprintId, {...taskData, ...firebaseObj}, {...firebaseObj});
                apiRequest("patch", env.V2_TASKS, {
                    action: "updateTaskType",
                    newStatus:firebaseObj,
                    prevStatus,
                    projectData,
                    taskData,
                    isUpdateTask,
                    userData: {
                        "Employee_Name": userData.Employee_Name,
                        "id": userData.id,
                        "companyOwnerId": userData.companyOwnerId
                    }
                })
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "updateTaskType"});
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                })
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }

    createMultipleTasks({tasks, userData, projectData, indexObj, statusArray, sprint, eventId}){
        return new Promise((resolve,reject) => {
            try {
                apiRequest("patch", env.V1_TASKS_IMPORT, {action: "createMultipleTasks", tasks, userData, projectData, indexObj, statusArray, sprint, eventId})
                .then((response) => {
                    if (response.data.status) {
                        resolve({status: true, statusText: "Created All Tasks",data : response.data.createdTasks});
                        response.data.data.customFields.forEach((field) => {
                            Store.commit("settings/mutateFinalCustomFields", {data: field || {},op: "added"});
                        })
                    } else {
                        reject({status: false, error: response.data.error})
                    }
                })
                .catch((error) => {
                    reject({status: false, error: error})
                }) 
            } catch (error) {
                reject({status: false, error: error})
            }
        })
    }
}

export default new Task();