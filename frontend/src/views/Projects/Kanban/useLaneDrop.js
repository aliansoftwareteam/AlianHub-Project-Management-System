import { computed, inject, shallowRef } from "vue";
import { useStore } from "vuex";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import taskClass from "@/utils/TaskOperations";
import { useGetterFunctions } from "@/composable";
import { customFieldIdOf, groupTakesTask } from "@/views/Projects/composables/customFieldQuery";
import { EPIC_GROUP } from "@viewSettings";
import { useUpdateTasks } from "@/views/Projects/helper";
import { epicOfDrop } from "@/views/Projects/composables/epicGroups";
import { keepsOrder, peopleAfterDrop, takesCards, TEAM_PREFIX } from "@/views/Projects/composables/boardLanes";
import { isAddedRow, putBack } from "@/views/Projects/composables/taskHomeMark";
import { usePlaceCard } from "@/views/Projects/Kanban/usePlaceCard";

const BY_STATUS = 0;
const BY_ASSIGNEE = 1;
const BY_PRIORITY = 2;
const LANE_RIGHTS = { assignee: "task.task_assignee", priority: "task.task_priority", epic: "task.task_create" };
const COLUMN_RIGHTS = { [BY_STATUS]: "task.task_status", [BY_ASSIGNEE]: "task.task_assignee", [BY_PRIORITY]: "task.task_priority", 3: "task.task_due_date", [EPIC_GROUP]: "task.task_create" };
const TOAST = { position: "top-right" };

/* A card dropped in a cell: along its row the column's value changes, in another row the row's person, epic or priority, and
 * in both the row's value is saved first. `laneBy` and `listId` are getters, `groupValue` and `manyTicked` refs; `rebuild` draws the cells
 * from the saved tasks again. */
export function useLaneDrop({ projectData, may, groupValue, laneBy, listId, manyTicked, rebuild }) {
    const { getters, commit } = useStore();
    const { t } = useI18n();
    const { getUser } = useGetterFunctions();
    const $toast = useToast();
    const userId = inject("$userId");
    const { updateTaskByGroup } = useUpdateTasks();
    const placeCard = usePlaceCard({ projectData, groupValue, listId });

    const lifted = shallowRef(null);
    const lift = (column, lane) => { lifted.value = { column, lane }; };
    const mayColumn = computed(() => {
        const right = customFieldIdOf(groupValue.value) ? "task.task_custom_field" : COLUMN_RIGHTS[groupValue.value];
        return Boolean(right) && may(right);
    });
    const mayRow = computed(() => may(LANE_RIGHTS[laneBy()]));

    const takes = (column, lane, taskType) => {
        if (manyTicked.value || !lifted.value) return false;
        const otherRow = lifted.value.lane.id !== lane.id;
        const otherColumn = lifted.value.column.key !== column.key;
        return (!otherRow || (mayRow.value && !lane.extra)) && (!otherColumn || (mayColumn.value && takesCards(column) && groupTakesTask(column, taskType)));
    };

    const teamName = (id) => (getters["settings/teams"] || []).find((team) => `${TEAM_PREFIX}${team._id}` === id)?.name || "";
    const nameOf = (id) => (id.startsWith(TEAM_PREFIX) ? teamName(id) : getUser(id).Employee_Name);

    async function savePeople(task, from, to) {
        const { people, team } = peopleAfterDrop(task, from, to);
        if (team) {
            $toast.info(t("Projects.rows_team_only", { name: teamName(team) }), TOAST);
            throw new Error("assigned through a team");
        }
        const { _id, CompanyId, lastTaskId, ProjectName, ProjectCode } = projectData.value;
        const user = getUser(userId.value);
        await taskClass.updateAssignee({
            firebaseObj: { AssigneeUserId: people },
            projectData: { _id, CompanyId, lastTaskId, ProjectName, ProjectCode },
            taskData: task,
            employeeName: to.none ? (task.AssigneeUserId || []).map(nameOf) : [to.name],
            type: "replace",
            userData: { id: user.id, Employee_Name: user.Employee_Name, companyOwnerId: user.companyOwnerId },
            announce: true
        });
        $toast.success(t("Toast.Assignee_changed_successfully"), TOAST);
        return { AssigneeUserId: people };
    }

    async function saveEpic(task, to) {
        await updateTaskByGroup(task, to, EPIC_GROUP);
        const fields = { epicId: epicOfDrop(to) };
        commit("projectData/mutateUpdateFirebaseTasks", { snap: null, op: "modified", pid: task.ProjectID, sprintId: task.sprintId, data: { ...task, ...fields }, updatedFields: fields });
        return fields;
    }

    async function savePriority(task, to) {
        await updateTaskByGroup(task, { value: to.value, image: to.icon }, BY_PRIORITY);
        return { Task_Priority: to.value };
    }

    const saveRow = (task, from, to) => {
        if (laneBy() === "assignee") return savePeople(task, from, to);
        return laneBy() === "epic" ? saveEpic(task, to) : savePriority(task, to);
    };

    const personOf = (column) => ({ value: column.value, name: column.name, teamIds: column.teamIds || [], none: !column.value });

    async function saveField(task, to) {
        const { customField } = task;
        try {
            await updateTaskByGroup({ ...task }, to, groupValue.value);
        } catch (error) {
            commit("projectData/mutateUpdateFirebaseTasks", { snap: null, op: "modified", pid: task.ProjectID, sprintId: task.sprintId, data: task, updatedFields: { customField } });
            throw error;
        }
    }

    async function saveColumn(task, from, to, announce) {
        if (groupValue.value === BY_ASSIGNEE) return savePeople(task, personOf(from), personOf(to));
        if (groupValue.value === EPIC_GROUP) return saveEpic(task, to);
        if (to.customFieldId) return saveField(task, to);
        await updateTaskByGroup(task, to, groupValue.value, null, true, announce);
        return {};
    }

    async function drop(event, column, lane, shown) {
        const change = event.added || event.moved;
        if (!change) return;
        const { element, newIndex: index } = change;
        const cards = [...shown];
        const from = event.added && lifted.value ? lifted.value : { column, lane };
        const otherRow = from.lane.id !== lane.id;
        const otherColumn = from.column.key !== column.key;

        if (event.moved && isAddedRow(element, listId())) {
            putBack(shown, event.moved);
            $toast.info(t("TaskLists.order_kept_at_home"), TOAST);
            return;
        }
        let card = element;
        if (otherRow) {
            try {
                card = { ...element, ...await saveRow(element, from.lane, lane) };
            } catch (error) {
                rebuild();
                return;
            }
        }
        if (otherColumn) {
            try {
                card = { ...card, ...await saveColumn(card, from.column, column, !otherRow) };
            } catch (error) {
                if (otherRow) $toast.error(t("Projects.rows_moved_not_column", { name: lane.name, column: column.name }), TOAST);
                rebuild();
                return;
            }
        } else if (otherRow) {
            rebuild();
            return;
        }
        if (!keepsOrder(column) || isAddedRow(element, listId())) return;
        await placeCard({ element: card, index, column, cards, fields: groupValue.value === BY_ASSIGNEE ? { AssigneeUserId: card.AssigneeUserId } : {} });
    }

    return { lift, takes, drop, mayColumn, mayRow };
}
