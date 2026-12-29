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
                <KanbanColumnHead :column="column" :wip="wip" :takesTasks="takesTasks" @add="showAddInput(column.key)" />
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

                <button v-if="moreCount(column) > 0" type="button" class="more-count" @click="loadPage(column)">{{ $t('Projects.more_count', { n: moreCount(column) }) }}</button>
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
import { ref, defineProps, defineEmits, inject, watch, onMounted, computed } from 'vue'
import Draggable from 'vuedraggable'
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import { isAddedRow, putBack } from "@/views/Projects/composables/taskHomeMark";
import OtherProjectRows from "@/views/Projects/components/OtherProjectRows.vue";

//Cmponents
import BoardViewTaskCreateVue from "@/views/Projects/Kanban/BoardViewTaskCreate"
import BoardViewDisplayCardComponent from '@/views/Projects/Kanban/BoardViewDisplayCardComponent'
import KanbanColumnHead from '@/views/Projects/Kanban/KanbanColumnHead.vue'

// Utils
import { useUpdateTasks } from "../helper";
import { groupTakesTask } from "@/views/Projects/composables/customFieldQuery";
import { useBoardColumns } from "@/views/Projects/Kanban/useBoardColumns";
import { usePlaceCard } from "@/views/Projects/Kanban/usePlaceCard";
import { taskNavAttrs } from "@/components/organisms/TaskDetailOverlay/taskNavigation";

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

// Variables
const columns = ref(props.data)
const groupValue = ref(props.group)
const { boardRoot, projectData, may, viewedList, runFor, proposalFor, manyTicked, dragOff, activeColumnId, showAddInput, loadPage, tasksCount, wip, repairIndexes } = useBoardColumns({ columns, groupValue, sprintId: () => props.sprintId })
const clientWidth = inject("$clientWidth");
const hoveredColumnIndex = ref(null)
const timer = ref(null)
const { t } = useI18n()
const $toast = useToast();
const { updateTaskByGroup } = useUpdateTasks()

// Computed properties
// 12e keeps drag on the phone; the 250ms touch delay above lets a swipe
// scroll the column instead of picking a card up.
const isDisabled = computed(() => dragOff.value || !may(columns.value.some((column) => column.epicGroup) ? 'task.task_create' : 'task.task_status'));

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
    repairIndexes();
})

watch(() => (props.group), (value) => {
    groupValue.value = value;
})

onMounted(repairIndexes)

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

const placeCard = usePlaceCard({ projectData, groupValue, listId: () => columns.value[0].sprintId });

const updateEvent = (event, task) => {
    const change = event.added || event.moved;
    if (!change) return;
    const { element, newIndex: index } = change;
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
    placeCard({ element, index, column: task, cards: columns.value.find((x) => x.searchValue === task.searchValue).tasksArray });
}

function checkScroll(e,task) {
    debouncer(100).then(() => {
        if(e.target.scrollTop >= (e.target.scrollHeight - e.target.clientHeight) - 200) {
            loadPage(task);
        }
    })
    .catch((err) => {
        console.error("error", err);
    })
}

// The column header counts every task in the status; the list itself is paged.
const moreCount = (column) => Math.max(0, tasksCount(column) - (column?.tasksArray?.length || 0));

const isBlockedColumn = (column) => /block/i.test(String(column?.name || ''));
</script>
