<template>
    <div ref="root" role="presentation" class="lv2__lanes" @dragover.capture="pointer.trackPointer" @touchmove.capture.passive="pointer.trackTouch">
        <div v-for="lane in lanes" :key="lane.id" class="lv2__lane" role="presentation" :data-lane="lane.id">
            <div role="row" class="lv2__aria-row"><div role="rowheader" class="lv2__lane-bar">
                <button type="button" class="lv2__lane-head" :aria-expanded="String(!folded(lane))" @click="boardLanes.toggle(lane.id)">
                    <span class="lv2__caret" :class="{ 'lv2__caret--open': !folded(lane) }" aria-hidden="true">▸</span>
                    <LaneMark :lane="lane" />
                    <span class="lv2__lane-name">{{ lane.name }}</span>
                    <span class="lv2__group-meta" aria-hidden="true">{{ laneCount(lane) }}</span>
                    <span class="ah-sr-only">{{ $t('Projects.rows_task_count', { n: laneCount(lane) }, laneCount(lane)) }}</span>
                </button>
            </div></div>
            <template v-if="!folded(lane)">
                <ListGroup
                    v-for="column in openIn(lane)"
                    :key="cellRef(column, lane)"
                    :data-cell="cellKey(column.searchValue, lane.id)"
                    :style="heldHeights[cellKey(column.searchValue, lane.id)]"
                    :item="{ ...column, isExpanded: true }"
                    :cell="cellOf(column, lane)"
                    :sprint="sprint"
                    :project="project"
                    :groupType="groupType"
                    @toggle="close(column, lane)"
                    @open="$emit('open', $event)"
                    @review-agent="$emit('review-agent', $event)"
                />
                <div v-if="closedIn(lane).length" role="row" class="lv2__lane-closed">
                    <draggable
                        v-for="column in closedIn(lane)"
                        :key="column.key"
                        :list="[]"
                        item-key="_id"
                        tag="div"
                        role="cell"
                        class="lv2__lane-chip"
                        :data-cell="cellKey(column.searchValue, lane.id)"
                        :group="{ name: 'lv2-task', put: putIn(column, lane) }"
                        :disabled="!mayDrag"
                        @change="onChange($event, column, lane, [])"
                    >
                        <template #header>
                            <button type="button" class="lv2__collapsed-item" :aria-expanded="false" :aria-label="$t('Projects.rows_cell', { row: lane.name, column: column.name })" @click="openCell(column, lane)">
                                <span class="lv2__caret" aria-hidden="true">▸</span>
                                <span class="lv2__swatch" :style="{ background: column.textColor || 'var(--ink-3)' }"></span>
                                {{ column.name }}
                                <span class="lv2__collapsed-count">{{ countOf(column, lane) }}</span>
                            </button>
                        </template>
                        <template #item="{ element }"><span :key="element._id"></span></template>
                    </draggable>
                </div>
            </template>
        </div>
    </div>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, provide, ref, shallowRef, watch } from "vue";
import { useStore } from "vuex";
import draggable from "vuedraggable";
import ListGroup from "./ListGroup.vue";
import LaneMark from "@/views/Projects/Kanban/LaneMark.vue";
import { useCustomComposable } from "@/composable";
import { useTaskSelection } from "@/composable/useTaskSelection.js";
import { taskListHelper } from "@/views/Projects/helper.js";
import { useLanes } from "@/views/Projects/Kanban/useLanes";
import { useLaneDrop } from "@/views/Projects/Kanban/useLaneDrop";
import { useDropPointer } from "@/views/Projects/Kanban/useDropPointer";
import { useBoardLanes } from "@/views/Projects/composables/boardLaneState";
import { cellItem, cellKey, keepsOrder } from "@/views/Projects/composables/boardLanes";
import { drawsGroup } from "@/views/Projects/composables/agentWorkQuery";
import { MANUAL } from "@/views/Projects/composables/viewSort";
import { groupLabel, groupRows, listSourceTasks } from "./listFilter";

defineOptions({ name: "ListLanes" });

const props = defineProps({
    laneBy: { type: String, required: true },
    sprint: { type: Object, required: true },
    project: { type: Object, required: true },
    groupType: { type: [Number, String], default: 0 }
});
defineEmits(["open", "review-agent"]);

const { getters } = useStore();
const { checkPermission } = useCustomComposable();
const { getGroupCounts } = taskListHelper();
const selection = useTaskSelection();
const boardLanes = useBoardLanes();
const showArchived = inject("showArchived", ref(false));
const searchedTask = inject("searchedTask", ref(false));
const listSort = inject("listSort", ref(MANUAL));

const listId = computed(() => props.sprint.id || props.sprint._id);
const groupValue = computed(() => props.groupType);
const projectData = computed(() => props.project);
const may = (right) => checkPermission(right, props.project?.isGlobalPermission) === true;
const manyTicked = computed(() => selection.count.value >= 2);

const bucket = computed(() => getters["projectData/tasks"]?.[props.project._id]?.[listId.value]);
const sourceTasks = computed(() => listSourceTasks({
    searched: searchedTask.value,
    searchedTasks: getters["projectData/searchedTasks"],
    storeTasks: bucket.value?.tasks,
    sprintId: listId.value
}));
const columns = computed(() => (props.sprint.items || []).map((item) => ({
    ...item,
    name: groupLabel(item),
    sprintId: listId.value,
    tasksArray: groupRows(sourceTasks.value, item, showArchived.value)
})));

const NO_OTHERS = { placed: {}, unplaced: [] };
const { lanes, cardsOf, countOf, laneCount, loadCell, rebuild } = useLanes({ columns: () => columns.value, otherRows: () => NO_OTHERS, laneBy: () => props.laneBy, listId });
const { lift, takes, drop, mayColumn, mayRow } = useLaneDrop({ projectData, may, groupValue, laneBy: () => props.laneBy, listId: () => listId.value, manyTicked, rebuild });
const pointer = useDropPointer();
const root = ref(null);
/* A lifted row would shrink its group, and stretch each group it passes over: a chip below would move out from under the pointer. */
const heldHeights = shallowRef({});
const holdHeights = () => {
    heldHeights.value = Object.fromEntries([...root.value.querySelectorAll(".lv2__group[data-cell]")].map((group) => [group.dataset.cell, { height: `${group.offsetHeight}px` }]));
};

const mayDrag = computed(() => !showArchived.value && !searchedTask.value && !manyTicked.value && listSort.value.key === "manual" && may("task.task_list") && (mayColumn.value || mayRow.value));
const putIn = (column, lane) => (to, from, row) => from?.options?.group?.name === "lv2-task" && takes(column, lane, row?.dataset?.taskType);
function onChange(event, column, lane, shown) {
    const rows = event.added && !shown.includes(event.added.element) ? [event.added.element, ...shown] : shown;
    if (pointer.missed(event, cellKey(column.searchValue, lane.id))) rebuild();
    else drop(event, column, lane, rows);
}

const cellOf = (column, lane) => ({
    lane,
    item: cellItem(column, lane),
    tasks: cardsOf(column, lane),
    count: countOf(column, lane),
    mayDrag: mayDrag.value,
    keepsOrder: mayColumn.value && keepsOrder(column),
    put: putIn(column, lane),
    load: () => loadCell(column, lane),
    start: () => {
        pointer.begin();
        holdHeights();
        lift(column, lane);
    },
    end: () => { heldHeights.value = {}; },
    change: (event, shown) => onChange(event, column, lane, shown)
});

const folded = (lane) => boardLanes.isFolded(lane.id);
/* A group without a task is a chip until it is opened by hand, as in the plain List. */
const touched = ref({});
const cellRef = (column, lane) => `${listId.value}|${column.searchKey}|${cellKey(column.searchValue, lane.id)}`;
const isOpen = (column, lane) => touched.value[cellRef(column, lane)] ?? countOf(column, lane) > 0;
const openIn = (lane) => columns.value.filter((column) => isOpen(column, lane));
const closedIn = (lane) => columns.value.filter((column) => !isOpen(column, lane) && drawsGroup(column, countOf(column, lane)));
const openCell = (column, lane) => { touched.value = { ...touched.value, [cellRef(column, lane)]: true }; };
function close(column, lane) {
    const next = { ...touched.value };
    if (countOf(column, lane) > 0) next[cellRef(column, lane)] = false;
    else delete next[cellRef(column, lane)];
    touched.value = next;
}

/* A group that holds only part of its tasks shows the server's totals, asked for all such groups at once. */
const SETTLE_MS = 400;
const totalColumns = inject("listTotals", null)?.columns || ref([]);
let timer = null;
function refreshTotals() {
    const items = lanes.value.filter((lane) => !folded(lane)).flatMap((lane) => openIn(lane)
        .filter((column) => countOf(column, lane) > cardsOf(column, lane).length)
        .map((column) => cellItem(column, lane)));
    if (!items.length || !totalColumns.value.length) return;
    getGroupCounts({ projectId: props.project._id, sprintId: listId.value, items, projectData: props.project, totals: totalColumns.value })
        .catch((error) => console.error("ERROR in list row totals: ", error));
}
const refreshSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(refreshTotals, SETTLE_MS);
};
provide("listTotals", { columns: totalColumns, refresh: refreshSoon });
watch(() => (bucket.value?.totalsStale || 0) + (bucket.value?.lanesStale || 0), refreshSoon);
onBeforeUnmount(() => clearTimeout(timer));
</script>
