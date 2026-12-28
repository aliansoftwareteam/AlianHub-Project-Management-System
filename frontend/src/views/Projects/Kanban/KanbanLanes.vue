<template>
    <div ref="boardRoot" class="kanban-board kanban-lanes style-scroll-6-px ah-scroll" @dragover.capture="trackPointer" @touchmove.capture.passive="trackPointer($event.touches[0])">
        <div class="kanban-lanes__heads">
            <div class="kanban-lanes__corner"></div>
            <div v-for="column in columns" :key="column.key" class="kanban-lanes__head">
                <KanbanColumnHead :column="column" :wip="wip" @add="showAddInput(column.key)" />
                <div v-if="activeColumnId === column.key" :id="column.key" class="add-task-section">
                    <BoardViewTaskCreate :data="column" :groupValue="group" @toggle="showAddInput" :sprintData="{}" :sprintId="sprintId" />
                </div>
            </div>
            <div v-if="hasUnplaced" class="kanban-lanes__head">
                <div class="column-head"><span class="column-title">{{ $t('TaskLists.other_projects') }}</span></div>
            </div>
        </div>
        <section v-for="lane in lanes" :key="lane.id" class="kanban-lane" :class="{ 'is-folded': folded(lane) }" :aria-label="lane.name" :data-lane="lane.id" :style="heldHeights[lane.id]">
            <div class="kanban-lane__head">
                <button type="button" class="kanban-lane__toggle" :aria-expanded="String(!folded(lane))" :title="lane.name" @click="boardLanes.toggle(lane.id)">
                    <ShellIcon class="kanban-lane__chevron" name="chevronDown" :size="12" />
                    <LaneMark :lane="lane" />
                    <span class="kanban-lane__name">{{ lane.name }}</span>
                    <span class="kanban-lane__count" aria-hidden="true">{{ laneCount(lane) }}</span>
                    <span class="ah-sr-only">{{ $t('Projects.rows_task_count', { n: laneCount(lane) }, laneCount(lane)) }}</span>
                </button>
            </div>
            <div class="kanban-lane__cells">
                <div
                    v-for="column in columns"
                    :key="column.key"
                    v-seen="{ column, lane }"
                    class="kanban-lane__cell"
                    :class="{ 'kanban-column--danger': isBlockedColumn(column), 'is-empty': !countOf(column, lane) }"
                    role="group"
                    :aria-label="$t('Projects.rows_cell', { row: lane.name, column: column.name })"
                    :data-cell="cellKey(column.searchValue, lane.id)"
                >
                    <template v-if="folded(lane)">
                        <span class="kanban-lane__folded-count" aria-hidden="true">{{ countOf(column, lane) }}</span>
                        <span class="ah-sr-only">{{ $t('Projects.rows_task_count', { n: countOf(column, lane) }, countOf(column, lane)) }}</span>
                    </template>
                    <template v-else>
                        <Draggable
                            class="kanban-cards"
                            :list="cardsOf(column, lane)"
                            :group="{ name: 'tasks', put: (to, from, card) => takes(column, lane, card?.dataset?.taskType) }"
                            :sort="!manyTicked && mayColumn && keepsOrder(column)"
                            item-key="_id"
                            :disabled="dragOff || !(mayColumn || mayRow)"
                            :delay="clientWidth <= 767 ? 250 : 0"
                            :delayOnTouchOnly="true"
                            :emptyInsertThreshold="0"
                            @start="startDrag(column, lane)"
                            @end="heldHeights = {}"
                            @change="dropAtPointer($event, column, lane)"
                        >
                            <template #item="{ element }">
                                <div class="kanban-card" :class="{ 'is-agent-run': !!runFor(element._id), 'is-flagged': element.flagged === true }" :data-task-type="element.TaskTypeKey" v-bind="taskNavAttrs(element)">
                                    <BoardViewDisplayCardComponent
                                        :data="element"
                                        :itemData="column"
                                        :groupValue="group"
                                        :isSubTask="false"
                                        :agentRun="runFor(element._id)"
                                        :agentProposal="proposalFor(element._id)"
                                    />
                                </div>
                            </template>
                        </Draggable>
                        <OtherProjectRows as="card" :rows="placedOthers[column.searchValue]?.[lane.id] || []" :projects="otherProjects" :list="viewedList" />
                        <button v-if="moreIn(column, lane) > 0" type="button" class="more-count" @click="loadCell(column, lane)">{{ $t('Projects.more_count', { n: moreIn(column, lane) }) }}</button>
                        <template v-if="mayAdd && !lane.extra && !column.dropDisabled">
                            <BoardViewTaskCreate v-if="addingIn === cellKey(column.searchValue, lane.id)" class="kanban-lane__create" :data="column" :lane="lane" :groupValue="group" @toggle="addingIn = ''" :sprintData="{}" :sprintId="sprintId" />
                            <button
                                v-else
                                type="button"
                                class="kanban-lane__add"
                                :title="$t('Projects.rows_add_task', { row: lane.name, column: column.name })"
                                :aria-label="$t('Projects.rows_add_task', { row: lane.name, column: column.name })"
                                @click="addingIn = cellKey(column.searchValue, lane.id)"
                            >
                                <ShellIcon name="plus" :size="12" />
                            </button>
                        </template>
                    </template>
                </div>
                <div v-if="hasUnplaced" class="kanban-lane__cell" role="group" :aria-label="$t('Projects.rows_cell', { row: lane.name, column: $t('TaskLists.other_projects') })" data-other-project-column>
                    <OtherProjectRows v-if="!folded(lane)" as="card" :rows="unplacedOthers[lane.id] || []" :projects="otherProjects" :list="viewedList" />
                </div>
            </div>
        </section>
        <p v-if="otherTruncated" class="kanban-lanes__note">{{ $t('TaskLists.other_projects_more') }}</p>
    </div>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import Draggable from "vuedraggable";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import OtherProjectRows from "@/views/Projects/components/OtherProjectRows.vue";
import BoardViewTaskCreate from "@/views/Projects/Kanban/BoardViewTaskCreate.vue";
import BoardViewDisplayCardComponent from "@/views/Projects/Kanban/BoardViewDisplayCardComponent.vue";
import KanbanColumnHead from "@/views/Projects/Kanban/KanbanColumnHead.vue";
import LaneMark from "@/views/Projects/Kanban/LaneMark.vue";
import { useBoardColumns } from "@/views/Projects/Kanban/useBoardColumns";
import { useLanes } from "@/views/Projects/Kanban/useLanes";
import { useLaneDrop } from "@/views/Projects/Kanban/useLaneDrop";
import { useBoardLanes } from "@/views/Projects/composables/boardLaneState";
import { cellKey, keepsOrder } from "@/views/Projects/composables/boardLanes";
import { taskNavAttrs } from "@/components/organisms/TaskDetailOverlay/taskNavigation";
import "@/views/Projects/Kanban/kanban-lanes.css";

const props = defineProps({
    laneBy: { type: String, required: true },
    /** What the columns are, as in "Group by". */
    group: { type: [Number, String], default: 0 },
    data: { type: Array, default: () => [] },
    sprintId: { type: String, default: "" },
    /** As in KanbanBoard: `placed` by column key, `unplaced` when no column is named for them. */
    otherRows: { type: Object, default: () => ({ placed: {}, unplaced: [] }) },
    otherProjects: { type: Object, default: () => ({}) },
    otherTruncated: { type: Boolean, default: false }
});

const boardLanes = useBoardLanes();
const clientWidth = inject("$clientWidth", ref(1280));
const columns = computed(() => props.data);
const groupValue = computed(() => props.group);
const { boardRoot, listId, viewedList, projectData, may, runFor, proposalFor, manyTicked, dragOff, activeColumnId, showAddInput, wip, repairIndexes } = useBoardColumns({ columns, groupValue, sprintId: () => props.sprintId });
const { lanes, searched, placedOthers, unplacedOthers, cardsOf, countOf, laneCount, loadCell, rebuild } = useLanes({ columns: () => props.data, otherRows: () => props.otherRows, laneBy: () => props.laneBy, listId });

const { lift, takes, drop, mayColumn, mayRow } = useLaneDrop({ projectData, may, groupValue, laneBy: () => props.laneBy, listId: () => listId.value, manyTicked, rebuild });
/* A lifted card would shrink its row, and stretch each row it passes over: the rows below would move under the pointer, and a drop could land one row off. */
const heldHeights = shallowRef({});
let pointer = null;
const trackPointer = ({ clientX, clientY }) => { pointer = { x: clientX, y: clientY }; };
/* A cell that refuses a card leaves it in the last cell it passed over, which nobody chose. */
function dropAtPointer(event, column, lane) {
    const key = cellKey(column.searchValue, lane.id);
    const box = [...boardRoot.value.querySelectorAll("[data-cell]")].find((cell) => cell.dataset.cell === key)?.getBoundingClientRect();
    const missed = event.added && pointer && box && (pointer.x < box.left || pointer.x > box.right || pointer.y < box.top || pointer.y > box.bottom);
    if (missed) rebuild();
    else drop(event, column, lane, cardsOf(column, lane));
}
function startDrag(column, lane) {
    pointer = null;
    heldHeights.value = Object.fromEntries([...boardRoot.value.querySelectorAll("[data-lane]")].map((row) => [row.dataset.lane, { height: `${row.offsetHeight}px`, overflow: "clip" }]));
    lift(column, lane);
}
const showArchived = inject("showArchived", ref(false));
const mayAdd = computed(() => !showArchived.value && may("task.task_create") && may("task.task_list"));
const addingIn = ref("");

const folded = (lane) => boardLanes.isFolded(lane.id);
const hasUnplaced = computed(() => props.otherRows.unplaced.length > 0);
const isBlockedColumn = (column) => /block/i.test(String(column?.name || ""));
const moreIn = (column, lane) => Math.max(0, countOf(column, lane) - cardsOf(column, lane).length);

watch(() => props.data, repairIndexes);
onMounted(repairIndexes);

/* A cell that has tasks but no card yet loads its first page once it can be seen, and once for each count it is given. */
const seen = ref(new Map());
const asked = new Map();
const cellOfElement = new WeakMap();
let observer = null;

function watchForSight(entries) {
    const next = new Map(seen.value);
    entries.forEach(({ target, isIntersecting }) => {
        if (isIntersecting) next.set(target, true);
        else next.delete(target);
    });
    seen.value = next;
}

const vSeen = {
    mounted(element, { value }) {
        cellOfElement.set(element, value);
        if (typeof IntersectionObserver === "undefined") return;
        observer = observer || new IntersectionObserver(watchForSight, { rootMargin: "200px" });
        observer.observe(element);
    },
    updated(element, { value }) { cellOfElement.set(element, value); },
    unmounted(element) {
        observer?.unobserve(element);
        if (!seen.value.has(element)) return;
        const next = new Map(seen.value);
        next.delete(element);
        seen.value = next;
    }
};

const emptyInSight = computed(() => (searched.value ? [] : [...seen.value.keys()]
    .map((element) => cellOfElement.get(element))
    .filter((cell) => cell && !folded(cell.lane) && !cardsOf(cell.column, cell.lane).length && countOf(cell.column, cell.lane) > 0)));
watch(emptyInSight, (cells) => cells.forEach(({ column, lane }) => {
    const key = `${listId.value}|${cellKey(column.searchValue, lane.id)}`;
    const count = countOf(column, lane);
    if (asked.get(key) === count) return;
    asked.set(key, count);
    loadCell(column, lane);
}));
onBeforeUnmount(() => observer?.disconnect());
</script>
