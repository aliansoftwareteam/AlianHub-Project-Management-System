import taskClass from "@/utils/TaskOperations";
import { defaultStatus } from "@/components/organisms/QuickCreateTask/quickCreateTask";
import { placedSprint } from "../composables/taskPlacement";
import { showUndoToast } from "@/composable/useUndoToast";
import { shiftTotals } from "./planMath";

const reasonOf = (failure) => {
    const error = failure?.error;
    return error?.response?.data?.statusText || (typeof error === "string" ? error : "");
};

/* Adds a task to a section of the planning screen, and changes the points of one. */
export function usePlanEdits({ board, project, userData, folderNameOf, openRow, t, toast }) {
    const complain = (message) => toast.error(message, { position: "top-right" });

    /* Whether the task was made. */
    async function addTask(section, name) {
        const { _id, CompanyId, lastTaskId, ProjectName, ProjectCode, taskTypeCounts } = project();
        const status = defaultStatus(project());
        const type = (taskTypeCounts || [])[0] || {};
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

    async function setPoints(section, task, value) {
        const points = value === null || value === "" ? null : Number(value);
        if (points === task.points) return;
        const show = (next) => {
            const page = board.pageOf(section._id);
            const now = page.items.find((item) => item._id === task._id);
            if (!now) return;
            const changed = { ...now, points: next };
            const current = board.shown.value.find((item) => item._id === section._id);
            board.setTotals(section._id, shiftTotals({ ...current, totals: shiftTotals(current, [now], -1) }, [changed], 1));
            page.items = page.items.map((item) => (item._id === task._id ? changed : item));
        };
        const { _id, ProjectName, CompanyId } = project();
        const before = task.points;
        show(points);
        try {
            await taskClass.updatePoints({ firebaseObj: { points }, projectData: { _id, ProjectName, CompanyId }, taskData: { ...task }, userData: userData() });
        } catch (error) {
            show(before);
            complain(reasonOf(error) || t("TaskPanel.story_points_not_updated"));
        }
    }

    return { addTask, setPoints };
}
