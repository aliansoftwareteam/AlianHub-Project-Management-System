<template>
    <div ref="boardRoot" class="kanban-board style-scroll-6-px ah-scroll">
        <div
            v-for="(column, columnIndex) in columns"
            :key="column.key"
            class="kanban-column"
            role="group"
            :aria-label="column.name"
            :class="{ 'kanban-column--danger': isBlockedColumn(column), 'is-drop-target': hoveredColumnIndex === columnIndex }"
            @dragover.prevent="hoveredColumnIndex = columnIndex"
            @dragleave="onColumnDragLeave"
            @drop="hoveredColumnIndex = null"
        >
            <div class="kanban-card-wrapper">
                <div class="column-head column-head-wrap">
                    <span class="status-color-dot" :style="`background-color: ${column.textColor || 'var(--ink-3)'}`"></span>
                    <span class="column-title" :title="column.name">{{ column.name }}</span>
                    <button
                        type="button"
                        class="task-count"
                        :class="{ 'task-count--at': atWipLimit(column), 'task-count--over': overWipLimit(column) }"
                        :title="overWipLimit(column) ? $t('Gaps.wip_over', { limit: wipLimit(column) }) : $t('Projects.wip_set')"
                        :aria-expanded="wipFor === column.key"
                        @click.stop="wipFor = wipFor === column.key ? '' : column.key"
                    >{{ wipLimit(column) > 0 ? $t('Projects.wip_chip', { n: tasksCount(column), limit: wipLimit(column) }) : tasksCount(column) }}</button>
                    <span class="column-head__spacer"></span>
                    <div v-if="wipFor === column.key" class="ah-pop wip-pop" @click.stop>
                        <div class="ah-label">{{ $t('Projects.wip_limit') }}</div>
                        <input class="ah-input" type="number" min="0" :value="wipLimit(column) || ''" :placeholder="$t('Projects.wip_none')" @change="setWipLimit(column, $event.target.value)">
                        <p class="ah-small wip-pop__note">{{ wipError || $t('Gaps.wip_note') }}</p>
                    </div>
                    <button
                        v-if="takesTasks && !column.agentWork && !(column.epicGroup && column.dropDisabled)"
                        type="button"
                        class="add-task-btn"
                        :title="$t('Projects.add_task_to_column', { name: column.name })"
                        :aria-label="$t('Projects.add_task_to_column', { name: column.name })"
                        @click="showAddInput(column.key)"
                    >
                        <span class="ah-mask-icon add-task-icon" :style="maskOf(plusIcon)" aria-hidden="true"></span>
                    </button>
                </div>
                <div class="add-task-section" v-if="activeColumnId === column.key" :id="column.key">
                    <BoardViewTaskCreateVue :data="column" :groupValue="groupValue" @toggle="(val) => showAddInput(val)" :sprintData="{}" :sprintId="sprintId" />
                </div>

                <div class="kanban-cards-area">
                    <Draggable
                        class="kanban-cards"
                        :list="column.tasksArray"
                        :group="{ name: 'tasks', put: (to, from, card) => !manyTicked && !column.dropDisabled && groupTakesTask(column, card?.dataset?.taskType) }"
                        :sort="!manyTicked"
                        item-key="id"
                        @change="updateEvent($event, column)"
                        @scroll="checkScroll($event, column)"
                        :style="`max-height: ${columnMaxHeight(column.key)};`"
                        :disabled="isDisabled || column.agentWork"
                        :delay="clientWidth <= 767 ? 250 : 0"
                        :delayOnTouchOnly="true"
                        :emptyInsertThreshold="24"
                    >
                        <template #item="{ element }">
                            <div class="kanban-card" :class="{ 'is-agent-run': !!runFor(element._id), 'is-flagged': element.flagged === true }" :data-task-type="element.TaskTypeKey" v-bind="taskNavAttrs(element)">
                                <BoardViewDisplayCardComponent
                                    :data="element"
                                    :itemData="column"
                                    :groupValue="groupValue"
                                    :isSubTask="false"
                                    :agentRun="runFor(element._id)"
                                    :agentProposal="proposalFor(element._id)"
                                />
                            </div>
                        </template>
                    </Draggable>
                    <OtherProjectRows as="card" :rows="otherRows.placed[column.key] || []" :projects="otherProjects" :list="viewedList" />
                    <p v-if="!column.tasksArray?.length && !otherRows.placed[column.key]?.length" class="column-empty">{{ $t('Projects.column_empty_drop') }}</p>
                </div>

                <button v-if="moreCount(column) > 0" type="button" class="more-count" @click="loadMore(column)">{{ $t('Projects.more_count', { n: moreCount(column) }) }}</button>
            </div>

            <div class="column-drop-area" :class="{ 'highlight-drop': hoveredColumnIndex === columnIndex }"></div>
        </div>
        <div v-if="otherRows.unplaced.length || otherTruncated" class="kanban-column" data-other-project-column>
            <div class="kanban-card-wrapper">
                <div class="column-head column-head-wrap">
                    <span class="column-title" :title="$t('TaskLists.other_projects')">{{ $t('TaskLists.other_projects') }}</span>
                </div>
                <div class="kanban-cards-area">
                    <OtherProjectRows as="card" :rows="otherRows.unplaced" :projects="otherProjects" :list="viewedList" :truncated="otherTruncated" />
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, defineProps, defineEmits, nextTick, inject, provide, watch, onMounted, onUnmounted, computed } from 'vue'
import Draggable from 'vuedraggable'
import { useStore } from "vuex";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import { isAddedRow, putBack } from "@/views/Projects/composables/taskHomeMark";
import OtherProjectRows from "@/views/Projects/components/OtherProjectRows.vue";

//Cmponents
import BoardViewTaskCreateVue from "@/views/Projects/Kanban/BoardViewTaskCreate"
import BoardViewDisplayCardComponent from '@/views/Projects/Kanban/BoardViewDisplayCardComponent'

// Utils
import { useUpdateTasks } from "../helper";
import { groupTakesTask } from "@/views/Projects/composables/customFieldQuery";
import * as env from '@/config/env';
import { indexRepairBody, indexRepairRows, plainGroupValue } from "@/views/Projects/composables/taskGroupIndex";
import { apiRequest } from "../../../services";
import { useCustomComposable } from "@/composable";
import { useTaskSelection } from "@/composable/useTaskSelection.js";
import { useProjectAgents } from "@/views/Projects/Kanban/useProjectAgents";
import { tabUpdateMarker } from "@/utils/taskUpdateMarker";
import { taskNavAttrs } from "@/components/organisms/TaskDetailOverlay/taskNavigation";
import { useTaskSequenceSource } from "@/components/organisms/TaskDetailOverlay/useTaskOverlay";
import { useSubtaskTree } from "@/views/Projects/composables/subtaskTree";
import { maskOf } from "@/utils/iconMask";

const plusIcon = require("@/assets/images/svg/pluss.svg");

//Props
const emit = defineEmits(["refused"]);
const props = defineProps({
    data: {
        type: Array,
        default: () => []
    },
    group: {
        type: [Number, String]
    },
    sprintId: {
        type: String
    },
    takesTasks: {
        type: Boolean,
        default: true
    },
    /** Cards of tasks added to this list from other projects: `placed` by column key, `unplaced` when no column is named for them. */
    otherRows: {
        type: Object,
        default: () => ({ placed: {}, unplaced: [] })
    },
    otherProjects: {
        type: Object,
        default: () => ({})
    },
    otherTruncated: {
        type: Boolean,
        default: false
    }
})

const boardRoot = ref(null)
useTaskSequenceSource(boardRoot)

// Variables
const columns = ref(props.data)
const groupValue = ref(props.group)
const activeColumnId = ref(null)
const companyId = inject("$companyId")
const projectData = inject("selectedProject")
const viewedList = computed(() => ({ sprintId: props.sprintId, projectId: projectData.value?._id }))
const showArchiveVar = inject("showArchived");
const clientWidth = inject("$clientWidth");
const hoveredColumnIndex = ref(null)
const timer = ref(null)
const { dispatch, commit } = useStore()
const { t } = useI18n()
const $toast = useToast();
const { updateTaskByGroup } = useUpdateTasks()
const { checkPermission } = useCustomComposable();

// The watch is shared with the project header, which owns its lifetime; the
// board only makes sure it is running for the project on screen.
const { start: startAgentWatch, runFor, proposalFor } = useProjectAgents();
watch(() => projectData.value?._id, (id) => { if (id) startAgentWatch(id); }, { immediate: true });

const selection = useTaskSelection();
const { setActiveView, setActiveProject } = selection;
setActiveView('kanban');
watch(() => projectData.value?._id, (newId) => {
    if (newId) setActiveProject(String(newId));
}, { immediate: true });

/* The open subtask lists are held here, not in the card, so a card keeps its list when it is
   redrawn or dropped in another column. */
const subtasks = useSubtaskTree({
    project: projectData,
    sprintId: computed(() => columns.value[0]?.sprintId || props.sprintId),
    rows: computed(() => columns.value.flatMap((column) => column.tasksArray || [])),
    showArchived: showArchiveVar,
    searched: inject("searchedTask", ref(false))
});
const subtaskFor = ref("");
const epicsPanel = inject("epicsPanel", null);
provide("boardSubtaskTree", {
    ...subtasks,
    subtaskFor,
    startSubtask: (task, column) => {
        subtasks.expand(task, column);
        subtaskFor.value = String(task._id);
    },
    cancelSubtask: () => { subtaskFor.value = ""; }
});

// Computed properties
const manyTicked = computed(() => selection.count.value >= 2);
const isDisabled = computed(() => {
    // 12e keeps drag on the phone; the 250ms touch delay above lets a swipe
    // scroll the column instead of picking a card up.
    const dropRight = columns.value.some((column) => column.epicGroup) ? 'task.task_create' : 'task.task_status';
    const shouldDisableOnPermission = (checkPermission('task.task_list', projectData.value?.isGlobalPermission) !== true || checkPermission(dropRight, projectData.value?.isGlobalPermission) !== true);
    const shouldDisableOnArchive = (showArchiveVar.value !== false);
    // With two or more cards selected, moving goes through the bulk bar, so a drag never means "move all".
    // The Epics panel takes them all in one drop; the columns still take none.
    const shouldDisableOnMultiSelect = manyTicked.value && !epicsPanel?.open.value;
    const finalDisabled = shouldDisableOnPermission || shouldDisableOnArchive || shouldDisableOnMultiSelect;
    return finalDisabled;
});

const columnMaxHeight = computed(() => {
    return (key) => {
        if (clientWidth.value > 1690) {
            return activeColumnId.value === key ? '60vh': '75vh';
        } else if (clientWidth.value <= 1440 && clientWidth.value > 768 ) {
            return activeColumnId.value === key ? 'calc(77vh - 250px)': 'calc(77vh - 100px)';
        } else if (clientWidth.value >= 768) {
            return activeColumnId.value === key ? 'calc(80vh - 250px)': 'calc(80vh - 100px)';
        } else {
            return activeColumnId.value === key ? 'calc(74vh - 240px)' : 'calc(74vh - 100px)';
        }
    }
})

watch(() => (props.data), (value) => {
    columns.value = value;
    init();
})

watch(() => (props.group), (value) => {
    groupValue.value = value;
})

onMounted(() => {
    init();
})

function init() {
    const taskListPermission = checkPermission('task.task_list', projectData.value?.isGlobalPermission);
    const rows = columns.value.flatMap((column) => indexRepairRows(column.tasksArray, column, taskListPermission));
    if (!rows.length) return;

    commit("projectData/mutateTaskIndex", { pid: projectData.value._id, sprintId: columns.value[0].sprintId || props.sprintId, tasksArray: rows.map((row) => ({ _id: row.data })), indexName: columns.value[0].indexName });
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

function debouncer(timeout = 1000) {
    return new Promise((resolve) => {
        if(timer.value) {
            clearTimeout(timer.value);
        }
        timer.value = setTimeout(() => {
            resolve();
        }, timeout);
    })
}

// dragleave also fires when the pointer crosses into a child, which would blink
// the highlight off over every card in the column.
const onColumnDragLeave = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) hoveredColumnIndex.value = null;
}

const showAddInput = (columnId) => {
    if (activeColumnId.value) {
        activeColumnId.value = "";
    } else {
        activeColumnId.value = columnId;
    }

    if (activeColumnId.value) {
        nextTick(() => {
            document.getElementById(columnId).scrollIntoView();
        })
    }
}

function getPaginatedTasks(params) {
    dispatch("projectData/getPaginatedTasks", params)
    .catch((error) => {
        console.error(`ERROR in get tasks   `, error);
    })
}

const updateEvent = (event, task) => {
    let element = null;
    let index = null;
    if (event.added) {
        element = event.added.element
        index = event.added.newIndex
    }
    else if (event.moved) {
        element = event.moved.element
        index = event.moved.newIndex
    }
    if (element) {
        if (event.added) {
            updateTaskByGroup(element, task, groupValue.value, null, true).catch((error) => {
                console.error("ERROR in board drop: ", error);
                emit("refused");
            });
        }
        /* A card of a task added to this list takes the column it is dropped in; its place is kept by the list it lives in. */
        if (isAddedRow(element, columns.value[0]?.sprintId || props.sprintId)) {
            if (event.moved) {
                putBack(task.tasksArray, event.moved);
                $toast.info(t("TaskLists.order_kept_at_home"), { position: "top-right" });
            }
            return;
        }
        if (task.customFieldId || task.epicGroup) return;
        let relevantIndex
        let tempIndex;
        let taskDt = columns.value.find((x) => x.searchValue === task.searchValue);
        if (index === 0 && taskDt.tasksArray.length === 1) {
            tempIndex = 0
        }
        else if ((index + 1) === taskDt.tasksArray.length) {
            tempIndex = taskDt.tasksArray[taskDt.tasksArray.length - 2][task.indexName] + 65536
        } else {
            if (index === 0) {
                tempIndex = taskDt.tasksArray[1][task.indexName] - 65536
            } else {
                tempIndex = (taskDt.tasksArray[index - 1][task.indexName] + taskDt.tasksArray[index + 1][task.indexName]) / 2
            }
        }
        if (taskDt.tasksArray.length !== 1 && taskDt.tasksArray.length !== 0) {
            if (index === 0) {
                relevantIndex = taskDt.tasksArray[1][task.indexName]
            } else {
                relevantIndex = taskDt.tasksArray[index - 1][task.indexName]
            }
        } else {
            relevantIndex = 0
        }
        let UpdateData
        let uniqueeTime = new Date().getTime()
        if (groupValue.value === 0) {
            const updatedStatus = {
                'text': task.name,
                'key': task.key,
                'type': task.type,
            }
            UpdateData = {
                status: updatedStatus,
                'statusType': task.type,
                'statusKey': task.key,
                'updateToken': tabUpdateMarker(uniqueeTime),
                'islocalSnapStop': true
            }
        }
        if (groupValue.value === 2) {
            UpdateData = {
                Task_Priority: task.value,
                'updateToken': tabUpdateMarker(uniqueeTime),
                'islocalSnapStop': true,
                Updated_At: new Date()
            }
        }
        if (groupValue.value === 1) {
            UpdateData = {
                AssigneeUserId: task.value !== '' ? task.value.split("_") : [],
                'updateToken': tabUpdateMarker(uniqueeTime),
                'islocalSnapStop': true
            }
        }
        if (groupValue.value === 3) {
            UpdateData = {
                DueDate: new Date(task.searchValue * 1000),
                'updateToken': tabUpdateMarker(uniqueeTime),
                Updated_At: new Date(),
                'islocalSnapStop': true
            }
        }
        apiRequest("post", env.UPDATA_TASK_INDEX, {
            relevantIndex: relevantIndex,
            projectId: element.ProjectID,
            companyId: element.CompanyId,
            taskId: element._id,
            isFirst: index === 0 ? true : false,
            isFirstWithRecord: (index === 0 && taskDt.tasksArray.length !== 1 && taskDt.tasksArray.length !== 0) ? true : false,
            indexName: task.indexName,
            sprintId: element.sprintId,
            relevantKey: plainGroupValue(task.searchValue),
            searchKey: task.searchKey,
            taskKey: element.TaskKey,
            updateData: UpdateData
        }).then(() => {
            element = { ...element, ...UpdateData, [task.indexName]: tempIndex }
            element.updateTimeStamp = uniqueeTime;
            var newObj = { pid: projectData.value._id, sprintId: columns.value[0].sprintId, task: element };
            commit("projectData/mutateTaskForDragAndDrop", newObj)
        })
        .catch((error) => {
            console.error("ERROR in update project history: ", error);
        })
    }
}

function checkScroll(e,task) {
    debouncer(100).then(() => {
        if(e.target.scrollTop >= (e.target.scrollHeight - e.target.clientHeight) - 200) {
            getPaginatedTasks({ pid: projectData.value._id, sprintId: task.sprintId, item: task, fetchNew: true });
        }
    })
    .catch((err) => {
        console.error("error", err);
    })
}

const tasksCount = (column) => {
    const key = `${column?.searchKey}_${column?.searchValue}`;
    const countFromTotal = column?.totalTaskCounts?.[key];
    return countFromTotal !== undefined && countFromTotal !== 0
        ? countFromTotal
        : column?.tasksArray?.length || 0;
};

// The column header counts every task in the status; the list itself is paged.
const moreCount = (column) => Math.max(0, tasksCount(column) - (column?.tasksArray?.length || 0));

// A column that never overflows never fires checkScroll, so the remainder needs
// its own way in.
const loadMore = (column) => getPaginatedTasks({ pid: projectData.value?._id, sprintId: column.sprintId, item: column, fetchNew: true });

const isBlockedColumn = (column) => /block/i.test(String(column?.name || ''));

// The limit lives on the status entry inside project.taskStatusData, which the
// board columns are already built from — so `column.wipLimit` is the value once
// one has been set. The per-viewer localStorage map is only a fallback: it still
// answers for projects that never had a limit saved, and for the assignee /
// priority / due-date groupings, which have no status document to hang one on.
const WIP_KEY = 'ah.wip';
const wipFor = ref('');
const wipLimits = ref({});
// A saved limit, held here as well as written back to the project, because the
// board columns are rebuilt from a grouping snapshot taken before the save.
const wipSaved = ref({});
const wipError = ref('');

const readWipLimits = () => {
    try {
        wipLimits.value = JSON.parse(localStorage.getItem(`${WIP_KEY}.${projectData.value?._id}`) || '{}');
    } catch (error) {
        wipLimits.value = {};
    }
};
readWipLimits();
watch(() => projectData.value?._id, () => { wipSaved.value = {}; readWipLimits(); });
watch(wipFor, () => { wipError.value = ''; });

const wipLimit = (column) => {
    const key = column?.key;
    const saved = Object.prototype.hasOwnProperty.call(wipSaved.value, key) ? wipSaved.value[key] : column?.wipLimit;
    if (saved !== undefined && saved !== null && saved !== '') return Number(saved) || 0;
    return Number(wipLimits.value[key] || 0);
};
const atWipLimit = (column) => {
    const limit = wipLimit(column);
    return limit > 0 && tasksCount(column) >= limit;
};
const overWipLimit = (column) => {
    const limit = wipLimit(column);
    return limit > 0 && tasksCount(column) > limit;
};

const rememberWipLocally = (column, limit) => {
    wipLimits.value = { ...wipLimits.value, [column.key]: limit };
    try {
        localStorage.setItem(`${WIP_KEY}.${projectData.value?._id}`, JSON.stringify(wipLimits.value));
    } catch (error) {
        // Private-mode storage refuses writes; the in-memory map still answers.
    }
};

const applyWipLimit = (column, limit) => {
    wipSaved.value = { ...wipSaved.value, [column.key]: limit };
    const statuses = projectData.value?.taskStatusData;
    const entry = Array.isArray(statuses) ? statuses.find((s) => String(s.key) === String(column.key)) : null;
    if (entry) entry.wipLimit = limit;
};

const setWipLimit = async (column, value) => {
    const limit = Math.max(0, Number(value) || 0);
    const projectId = projectData.value?._id;
    if (Number(groupValue.value) !== 0 || !projectId) {
        rememberWipLocally(column, limit);
        wipFor.value = '';
        return;
    }
    wipError.value = '';
    try {
        const body = (await apiRequest('post', env.PROJECT_WIP_LIMIT, {
            companyId: companyId.value,
            projectId: String(projectId),
            statusKey: column.key,
            wipLimit: limit || null,
        }))?.data;
        if (!body || body.status !== true) {
            wipError.value = (body && body.statusText) || t('Gaps.wip_save_failed');
            return;
        }
        applyWipLimit(column, body.data?.wipLimit ?? null);
        rememberWipLocally(column, limit);
        wipFor.value = '';
    } catch (error) {
        wipError.value = t('Gaps.wip_save_failed');
    }
};

// "+ Task" in the project header (ProjectHeader) bumps this counter; the board
// answers by opening the first column's create row.
const addTaskRequest = inject('addTaskRequest', null);
if (addTaskRequest) {
    watch(addTaskRequest, () => {
        const first = columns.value[0];
        if (first) showAddInput(first.key);
    });
}

const closeWipPop = () => { wipFor.value = ''; };
document.addEventListener('click', closeWipPop);
onUnmounted(() => document.removeEventListener('click', closeWipPop));
</script>
