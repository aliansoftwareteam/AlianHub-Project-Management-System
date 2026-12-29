<template>
    <template v-for="lane in lanes" :key="lane.id">
        <div class="tv2__lane-row" role="row" :data-lane="lane.id">
            <span role="cell" class="tv2__sprint-cell" :aria-colspan="columnCount">
                <button type="button" class="tv2__lane-head" :aria-expanded="String(!folded(lane))" @click="boardLanes.toggle(lane.id)">
                    <span class="tv2__sprint-label">
                        <span class="tv2__caret" :class="{ 'tv2__caret--open': !folded(lane) }" aria-hidden="true">▸</span>
                        <LaneMark :lane="lane" />
                        <span class="tv2__lane-name">{{ lane.name }}</span>
                        <span class="tv2__group-count" aria-hidden="true">{{ laneCount(lane) }}</span>
                        <span class="ah-sr-only">{{ $t('Projects.rows_task_count', { n: laneCount(lane) }, laneCount(lane)) }}</span>
                    </span>
                </button>
            </span>
        </div>
        <template v-if="!folded(lane)">
            <TableViewTable
                v-for="column in heldIn(lane)"
                :key="`${column.searchKey}|${cellKey(column.searchValue, lane.id)}`"
                :data-cell="cellKey(column.searchValue, lane.id)"
                :data="column"
                :cell="{ item: cellItem(column, lane), tasks: cardsOf(column, lane), count: countOf(column, lane) }"
                :sprintId="sprintId"
                :group="group"
                :globalSortKey="globalSortKey"
                :keys="column.key"
                :showPoints="showPoints"
                @open="$emit('open', $event)"
            />
        </template>
    </template>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, provide, ref, watch } from "vue";
import { useStore } from "vuex";
import TableViewTable from "./TableViewTable.vue";
import LaneMark from "@/views/Projects/Kanban/LaneMark.vue";
import { inList } from "@/store/ProjectData/listMembership";
import { parentIdOf } from "@/store/ProjectData/taskTree";
import { taskListHelper } from "@/views/Projects/helper.js";
import { taskInGroup } from "@/views/Projects/ListView/listFilter";
import { useLanes } from "@/views/Projects/Kanban/useLanes";
import { useBoardLanes } from "@/views/Projects/composables/boardLaneState";
import { cellItem, cellKey } from "@/views/Projects/composables/boardLanes";

defineOptions({ name: "TableLanes" });

const props = defineProps({
    laneBy: { type: String, required: true },
    items: { type: Array, default: () => [] },
    sprintId: { type: String, required: true },
    group: { type: [Number, String], default: 0 },
    globalSortKey: { type: String, default: "" },
    showPoints: { type: Boolean, default: false },
    columnCount: { type: Number, default: 0 }
});
defineEmits(["open"]);

const { getters } = useStore();
const { getGroupCounts } = taskListHelper();
const boardLanes = useBoardLanes();
const project = inject("selectedProject");
const searchedTask = inject("searchedTask", ref(false));
const listId = computed(() => props.sprintId);

const bucket = computed(() => getters["projectData/tableTasks"]?.[project.value?._id]?.[props.sprintId]);
const storeTasks = computed(() => (searchedTask.value
    ? (getters["projectData/searchedTasks"] || []).filter((task) => inList(task, props.sprintId))
    : bucket.value?.tasks || []).filter((task) => !task?.deletedStatusKey && !parentIdOf(task)));
const columns = computed(() => props.items.map((item) => ({
    ...item,
    tasksArray: storeTasks.value.filter((task) => taskInGroup(task, item)).sort((a, b) => (props.globalSortKey ? 0 : a[item.indexName] - b[item.indexName]))
})));

const NO_OTHERS = { placed: {}, unplaced: [] };
const { lanes, cardsOf, countOf, laneCount } = useLanes({ columns: () => columns.value, otherRows: () => NO_OTHERS, laneBy: () => props.laneBy, listId, table: true });
const folded = (lane) => boardLanes.isFolded(lane.id);
const heldIn = (lane) => columns.value.filter((column) => countOf(column, lane) > 0);

const SETTLE_MS = 400;
const totalColumns = inject("tableTotals", null)?.columns || ref([]);
let timer = null;
function refreshTotals() {
    const items = lanes.value.filter((lane) => !folded(lane)).flatMap((lane) => heldIn(lane)
        .filter((column) => countOf(column, lane) > cardsOf(column, lane).length)
        .map((column) => cellItem(column, lane)));
    if (!items.length || !totalColumns.value.length) return;
    getGroupCounts({ projectId: project.value._id, sprintId: props.sprintId, items, projectData: project.value, totals: totalColumns.value, table: true })
        .catch((error) => console.error("ERROR in table row totals: ", error));
}
const refreshSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(refreshTotals, SETTLE_MS);
};
provide("tableTotals", { columns: totalColumns, refresh: refreshSoon });
watch(() => bucket.value?.lanesStale || 0, refreshSoon);
onBeforeUnmount(() => clearTimeout(timer));
</script>
