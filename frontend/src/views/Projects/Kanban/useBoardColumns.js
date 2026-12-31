import { computed, inject, nextTick, provide, ref, watch } from "vue";
import { useStore } from "vuex";
import * as env from "@/config/env";
import { apiRequest } from "@/services";
import { useCustomComposable } from "@/composable";
import { useTaskSelection } from "@/composable/useTaskSelection.js";
import { useProjectAgents } from "@/views/Projects/Kanban/useProjectAgents";
import { useTaskSequenceSource } from "@/components/organisms/TaskDetailOverlay/useTaskOverlay";
import { useSubtaskTree } from "@/views/Projects/composables/subtaskTree";
import { indexRepairBody, indexRepairRows } from "@/views/Projects/composables/taskGroupIndex";
import { useWipLimits } from "./useWipLimits";

/* What the Board does with its columns whether or not it is split into rows. `columns` and `groupValue` are refs, `sprintId` a getter. */
export function useBoardColumns({ columns, groupValue, sprintId }) {
    const boardRoot = ref(null);
    useTaskSequenceSource(boardRoot);

    const companyId = inject("$companyId");
    const projectData = inject("selectedProject");
    const showArchived = inject("showArchived");
    const { dispatch, commit } = useStore();
    const { checkPermission } = useCustomComposable();
    const may = (right) => checkPermission(right, projectData.value?.isGlobalPermission) === true;

    const listId = computed(() => columns.value[0]?.sprintId || sprintId());
    const viewedList = computed(() => ({ sprintId: sprintId(), projectId: projectData.value?._id }));

    // The watch is shared with the project header, which owns its lifetime; the
    // board only makes sure it is running for the project on screen.
    const { start: startAgentWatch, runFor, proposalFor } = useProjectAgents();
    watch(() => projectData.value?._id, (id) => { if (id) startAgentWatch(id); }, { immediate: true });

    const selection = useTaskSelection();
    selection.setActiveView("kanban");
    watch(() => projectData.value?._id, (id) => { if (id) selection.setActiveProject(String(id)); }, { immediate: true });
    const manyTicked = computed(() => selection.count.value >= 2);

    /* The open subtask lists are held here, not in the card, so a card keeps its list when it is
       redrawn or dropped in another column. */
    const subtasks = useSubtaskTree({
        project: projectData,
        sprintId: listId,
        rows: computed(() => columns.value.flatMap((column) => column.tasksArray || [])),
        showArchived,
        searched: inject("searchedTask", ref(false))
    });
    const subtaskFor = ref("");
    provide("boardSubtaskTree", {
        ...subtasks,
        subtaskFor,
        startSubtask: (task, column) => {
            subtasks.expand(task, column);
            subtaskFor.value = String(task._id);
        },
        cancelSubtask: () => { subtaskFor.value = ""; }
    });

    const epicsPanel = inject("epicsPanel", null);
    // With two or more cards selected, moving goes through the bulk bar, so a drag never means "move all".
    // The Epics panel takes them all in one drop; the columns still take none.
    const dragOff = computed(() => !may("task.task_list") || showArchived.value !== false || (manyTicked.value && !epicsPanel?.open.value));

    const activeColumnId = ref(null);
    const showAddInput = (columnId) => {
        activeColumnId.value = activeColumnId.value ? "" : columnId;
        if (activeColumnId.value) nextTick(() => document.getElementById(columnId).scrollIntoView({ block: "nearest", inline: "nearest" }));
    };

    // "+ Task" in the project header (ProjectHeader) bumps this counter; the board
    // answers by opening the first column's create row.
    const addTaskRequest = inject("addTaskRequest", null);
    if (addTaskRequest) {
        watch(addTaskRequest, () => {
            const first = columns.value[0];
            if (first) showAddInput(first.key);
        });
    }

    const loadPage = (column) => dispatch("projectData/getPaginatedTasks", { pid: projectData.value?._id, sprintId: column.sprintId, item: column, fetchNew: true })
        .catch((error) => console.error("ERROR in get tasks: ", error));

    const tasksCount = (column) => {
        const countFromTotal = column?.totalTaskCounts?.[`${column?.searchKey}_${column?.searchValue}`];
        return countFromTotal !== undefined && countFromTotal !== 0
            ? countFromTotal
            : column?.tasksArray?.length || 0;
    };
    const wip = useWipLimits({ projectData, companyId, groupValue, tasksCount });

    function repairIndexes() {
        const taskListPermission = checkPermission("task.task_list", projectData.value?.isGlobalPermission);
        const rows = columns.value.flatMap((column) => indexRepairRows(column.tasksArray, column, taskListPermission));
        if (!rows.length) return;

        commit("projectData/mutateTaskIndex", { pid: projectData.value._id, sprintId: listId.value, tasksArray: rows.map((row) => ({ _id: row.data })), indexName: columns.value[0].indexName });
        const next = (index) => {
            if (index >= rows.length) return;
            apiRequest("post", env.ONLOAD_UPDATE_TASK_INDEX, indexRepairBody(rows[index], companyId.value))
                .then(() => next(index + 1))
                .catch((error) => {
                    console.error("ERROR in update task index: ", error);
                    next(index + 1);
                });
        };
        next(0);
    }

    return { boardRoot, projectData, may, listId, viewedList, runFor, proposalFor, manyTicked, dragOff, activeColumnId, showAddInput, loadPage, tasksCount, wip, repairIndexes };
}
