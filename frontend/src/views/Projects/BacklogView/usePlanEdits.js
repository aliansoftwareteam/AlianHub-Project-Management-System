import taskClass from "@/utils/TaskOperations";
import { defaultStatus } from "@/components/organisms/QuickCreateTask/quickCreateTask";
import { placedSprint } from "../composables/taskPlacement";
import { dismissUndoToast, showUndoToast } from "@/composable/useUndoToast";
import { assigneeInverse, nextAssignees } from "../ListView/listRowEdit";
import { isShownIn, shiftTotals } from "./planMath";

const reasonOf = (failure) => {
    const error = failure?.error;
    return error?.response?.data?.statusText || (typeof error === "string" ? error : "");
};

const ASSIGNEE_OPERATION = { add: "assigneeAdd", remove: "assigneRemove", replace: "replace" };

const statusFields = ({ key, name, type, value }) => ({ status: { text: name, key, type, value }, statusType: type, statusKey: key });

/* Adds a task to a section of the planning screen, and changes the status, people and points of one.
 * `saving` counts the changes on their way to the server. */
export function usePlanEdits({ board, saving, project, userData, nameOfPerson, folderNameOf, openRow, t, toast }) {
    const complain = (message) => toast.error(message, { position: "top-right" });

    /* Whether the task was made. */
    async function addTask(section, name, type = (project().taskTypeCounts || [])[0] || {}) {
        const { _id, CompanyId, lastTaskId, ProjectName, ProjectCode } = project();
        const status = defaultStatus(project());
        const user = userData();
        if (!status) {
            complain(t("Backlog.add_failed"));
            return false;
        }
        const data = {
            TaskName: name,
            TaskKey: "--",
            AssigneeUserId: [],
            watchers: [user.id],
            DueDate: "",
            dueDateDeadLine: [],
            TaskType: type.value || type.name || "",
            TaskTypeKey: type.key,
            ParentTaskId: "",
            ProjectID: _id,
            CompanyId,
            status: { text: status.name, key: status.key, value: status.value, type: status.type },
            isParentTask: true,
            Task_Leader: user.id,
            sprintArray: placedSprint({ id: section._id, name: section.name, folderId: section.folderId, folderName: folderNameOf(section.folderId) }),
            Task_Priority: "MEDIUM",
            deletedStatusKey: 0,
            sprintId: section._id,
            ...(section.folderId ? { folderObjId: section.folderId } : {}),
            statusType: status.type,
            statusKey: status.key,
        };
        let madeId = "";
        try {
            const made = await taskClass.create({
                data,
                user,
                projectData: { _id, CompanyId, lastTaskId: lastTaskId || 0, ProjectName, ProjectCode: ProjectCode || "" },
                indexObj: { indexName: "groupByStatusIndex", searchKey: "statusKey", searchValue: status.key },
            });
            if (made?.isUpgrade) complain(t("Toast.create_task_plan_limit_message").replace("TASK_SPRINT", section.name));
            else if (!made?.status) complain(t("Backlog.add_failed"));
            if (!made?.status) return false;
            madeId = String(made.id || "");
        } catch (error) {
            complain(reasonOf(error) || t("Backlog.add_failed"));
            return false;
        }
        const read = await board.refresh([section._id]);
        if (!read) board.markStale([section._id]);
        else if (madeId && !board.pageOf(section._id).items.some((task) => task._id === madeId)) {
            const run = () => openRow({ _id: madeId, ProjectID: _id, sprintId: section._id, folderId: section.folderId });
            showUndoToast({ message: t("Backlog.added_unseen", { name }), action: { label: t("Backlog.open_added"), run }, wrap: true });
        }
        return true;
    }

    const holderOf = (taskId) => board.shown.value.find((section) => board.pageOf(section._id).items.some((item) => item._id === taskId));

    /* Shows `fields` on a task, wherever on the screen it is now. */
    function show(taskId, fields) {
        const section = holderOf(taskId);
        if (!section) return;
        const page = board.pageOf(section._id);
        const now = page.items.find((item) => item._id === taskId);
        const changed = { ...now, ...fields };
        board.setTotals(section._id, shiftTotals({ ...section, totals: shiftTotals(section, [now], -1) }, [changed], 1));
        if (isShownIn(section, changed)) page.items = page.items.map((item) => (item._id === taskId ? changed : item));
        else Object.assign(page, { items: page.items.filter((item) => item._id !== taskId), total: page.total - 1 });
    }

    const asStored = (task) => ({ ...task, isParentTask: true, ...(task.folderId ? { folderObjId: task.folderId } : {}) });
    const projectSlice = () => {
        const { _id, CompanyId, lastTaskId, ProjectName, ProjectCode } = project();
        return { _id, CompanyId, lastTaskId, ProjectName, ProjectCode };
    };

    /* Whether the server took the change. */
    async function save(task, fields, send, failure) {
        const sections = [holderOf(task._id)?._id, task.sprintId, ...board.interrupt()];
        const before = Object.fromEntries(Object.keys(fields).map((field) => [field, task[field]]));
        dismissUndoToast();
        saving.value += 1;
        show(task._id, fields);
        try {
            await send();
            return true;
        } catch (error) {
            show(task._id, before);
            complain(reasonOf(error) || t(failure));
            return false;
        } finally {
            saving.value -= 1;
            board.markStale(sections);
        }
    }

    async function setStatus(task, next, { undoing = false } = {}) {
        const current = (project().taskStatusData || []).find((status) => status.key === task.statusKey);
        if (!next || next.key === task.statusKey) return;
        const fields = statusFields(next);
        const known = { ...task, ...(current ? statusFields(current) : {}) };
        const saved = await save(known, { ...fields, statusText: next.name }, () => taskClass.updateStatus({
            newStatus: fields,
            prevStatus: {
                backColor: current?.bgColor, color: current?.textColor, statusName: current?.name || task.statusText,
                taskName: task.TaskName, bgColor: next.bgColor, textColor: next.textColor,
                taskId: task._id, updatedTaskName: next.name,
            },
            projectData: projectSlice(),
            task: asStored(known),
            userData: userData(),
        }), "Toast.Status_not_updated");
        if (saved && !undoing) {
            const undo = current ? () => setStatus({ ...known, ...fields, statusText: next.name }, current, { undoing: true }) : null;
            showUndoToast({ message: t("Backlog.status_set", { name: task.TaskKey, status: next.name }), undo, wrap: true });
        }
    }

    async function setAssignee(task, { type, uid }, { undoing = false } = {}) {
        const before = [...task.AssigneeUserId];
        const after = nextAssignees(before, type, uid);
        const saved = await save(task, { AssigneeUserId: after }, () => taskClass.updateAssignee({
            firebaseObj: { AssigneeUserId: uid },
            projectData: projectSlice(),
            taskData: asStored({ ...task, AssigneeUserId: before }),
            employeeName: nameOfPerson(uid),
            type: ASSIGNEE_OPERATION[type],
            userData: userData(),
        }), "Toast.Assignee_not_updated");
        if (saved && !undoing) {
            const inverse = assigneeInverse(type, uid, before);
            showUndoToast({
                message: t(type === "remove" ? "Backlog.unassigned_from" : "Backlog.assigned_to", { name: task.TaskKey, person: nameOfPerson(uid) }),
                undo: () => setAssignee({ ...task, AssigneeUserId: after }, inverse, { undoing: true }),
                wrap: true,
            });
        }
    }

    async function setPoints(task, value) {
        const points = value === null || value === "" ? null : Number(value);
        if (points === task.points) return;
        const { _id, ProjectName, CompanyId } = project();
        await save(task, { points }, () => taskClass.updatePoints({
            firebaseObj: { points }, projectData: { _id, ProjectName, CompanyId }, taskData: { ...task }, userData: userData(),
        }), "TaskPanel.story_points_not_updated");
    }

    return { addTask, setPoints, setStatus, setAssignee, show };
}
