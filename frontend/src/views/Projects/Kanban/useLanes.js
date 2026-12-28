import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useStore } from "vuex";
import { useI18n } from "vue-i18n";
import { useGetterFunctions } from "@/composable";
import { activeMemberIds } from "@/plugins/customFieldView/fieldTypes/people";
import { useProjectEpics } from "@/components/molecules/Epics/projectEpics";
import { pagedPast, pageOrder, taskInGroup } from "@/views/Projects/ListView/listFilter";
import { assigneeCondition } from "@/views/Projects/taskGroups";
import { taskListHelper } from "@/views/Projects/helper";
import { assigneeLanes, cellItem, cellKey, cellsByTask, countCells, currentCounts, drawnLanes, epicLanes, placeInLanes, priorityLanes } from "@/views/Projects/composables/boardLanes";

const RECOUNT_MS = 400;
const NO_COUNTS = Object.freeze({ key: "", rows: null, before: {} });

const whereItSits = ({ _id, AssigneeUserId, epicId, Task_Priority }) => ({ _id, AssigneeUserId, epicId, Task_Priority });

/* The rows, the cards and the true count of each cell, on the Board and in the List and the Table. `columns`, `otherRows` and
 * `laneBy` are getters; the Table keeps its tasks in a store of its own (`table`). */
export function useLanes({ columns, otherRows, laneBy, listId, table = false }) {
    const { getters } = useStore();
    const { t } = useI18n();
    const { getUser } = useGetterFunctions();
    const { getLaneCounts, getSprintTasks } = taskListHelper();
    const project = inject("selectedProject");
    const userId = inject("$userId", ref(""));
    const searched = inject("searchedTask", ref(false));
    const epics = useProjectEpics(() => laneBy() === "epic");

    const bucket = computed(() => getters[table ? "projectData/tableTasks" : "projectData/tasks"]?.[project.value?._id]?.[listId.value]);
    const countsKey = computed(() => [project.value?._id, listId.value, laneBy(), ...columns().map((column) => `${column.searchKey}_${column.searchValue}`)].join("|"));
    const counted = shallowRef(NO_COUNTS);
    /* A search or a filter shows every card it matched, so there the cards are the count. */
    const serverRows = computed(() => (!searched.value && counted.value.key === countsKey.value ? counted.value.rows : null));

    const others = computed(() => [...Object.values(otherRows().placed).flat(), ...otherRows().unplaced]);
    const held = computed(() => [...(serverRows.value || []), ...columns().flatMap((column) => column.tasksArray), ...others.value]);

    const allLanes = computed(() => {
        if (laneBy() === "epic") return epicLanes({ live: epics.live.value, archived: epics.archived.value, t });
        if (laneBy() === "priority") return priorityLanes({ priorities: getters["settings/companyPriority"] || [], words: { noPriority: t("Projects.rows_no_priority") } });
        return assigneeLanes({
            me: userId.value,
            memberIds: project.value?.AssigneeUserId || [],
            activeIds: activeMemberIds(getters["settings/companyUsers"]),
            teams: getters["settings/teams"] || [],
            held: held.value,
            personOf: (id) => {
                const user = getUser(id);
                return { name: user.Employee_Name || "", image: user.Employee_profileImageURL || "" };
            },
            conditionOf: assigneeCondition,
            words: { unassigned: t("Projects.rows_unassigned"), otherAssignees: t("Projects.rows_other_assignees") },
        });
    });
    const lanes = computed(() => drawnLanes(allLanes.value, held.value, taskInGroup));

    const tasksByColumn = computed(() => Object.fromEntries(columns().map((column) => [column.searchValue, column.tasksArray])));
    const placeEach = (byColumn) => Object.fromEntries(Object.entries(byColumn).map(([columnValue, tasks]) => [columnValue, placeInLanes(tasks, allLanes.value, taskInGroup)]));
    const drawn = ref(0);
    const placed = computed(() => {
        void drawn.value;
        return placeEach(tasksByColumn.value);
    });
    /* The drag library has already moved a dropped card in the cells' own lists. */
    const rebuild = () => { drawn.value += 1; };
    // The drag library edits a cell's own list, so the lists are reactive copies and are built again from the tasks.
    const cells = ref({});
    watch(placed, (now) => { cells.value = now; }, { immediate: true });
    const placedOthers = computed(() => placeEach(Object.fromEntries(columns().map((column) => [column.searchValue, otherRows().placed[column.key]]))));
    const unplacedOthers = computed(() => placeInLanes(otherRows().unplaced, allLanes.value, taskInGroup));

    const cellsNow = computed(() => cellsByTask(placed.value));
    /* The Table drops every task it holds when its sort changes, so there a task that is gone has not left its cell. */
    const cellsBefore = computed(() => {
        const before = cellsByTask(placeEach(counted.value.before));
        return table ? new Map([...before].filter(([id]) => cellsNow.value.has(id))) : before;
    });
    const serverCounts = computed(() => (serverRows.value ? countCells(serverRows.value, allLanes.value, taskInGroup) : null));
    const counts = computed(() => (serverCounts.value ? currentCounts(serverCounts.value, cellsBefore.value, cellsNow.value) : null));

    const cardsOf = (column, lane) => cells.value[column.searchValue]?.[lane.id] || [];
    const countOf = (column, lane) => {
        const loaded = cardsOf(column, lane).length;
        return counts.value ? Math.max(loaded, counts.value[cellKey(column.searchValue, lane.id)] || 0) : loaded;
    };
    const laneCount = (lane) => columns().reduce((sum, column) => sum + countOf(column, lane), 0);

    async function recount() {
        const key = countsKey.value;
        if (searched.value || !project.value?._id || !listId.value) return;
        try {
            const rows = await getLaneCounts({ projectId: project.value._id, sprintId: listId.value, laneBy: laneBy(), items: columns(), projectData: project.value });
            if (key !== countsKey.value) return;
            const before = Object.fromEntries(Object.entries(tasksByColumn.value).map(([columnValue, tasks]) => [columnValue, tasks.map(whereItSits)]));
            counted.value = { key, rows, before };
        } catch (error) {
            console.error("ERROR in board row counts: ", error);
        }
    }

    let timer = null;
    const recountSoon = () => {
        if (timer) return;
        timer = setTimeout(() => {
            timer = null;
            recount();
        }, RECOUNT_MS);
    };
    onMounted(() => watch([countsKey, () => Boolean(searched.value)], recount, { immediate: true }));
    watch(() => [listId.value, bucket.value?.lanesStale || 0], ([list, stale], [previousList, previous]) => {
        if (list === previousList && stale > previous) recountSoon();
    });
    onBeforeUnmount(() => clearTimeout(timer));

    /* A column's pages and the cell's own both come in the column's order, so what is loaded reaches as far as the later of the two. */
    const reachedIn = (column, item) => {
        const order = pageOrder(column.indexName);
        const asRow = (row) => (row ? { [column.indexName]: row.index, createdAt: row.createdAt, _id: row._id, row } : null);
        const frontier = bucket.value?.frontier || {};
        const last = [frontier[`${column.searchKey}_${column.searchValue}`], frontier[`${item.searchKey}_${item.searchValue}`]].map(asRow).filter(Boolean).sort(order).pop();
        return last?.row || null;
    };

    const loading = ref([]);
    async function loadCell(column, lane) {
        const item = cellItem(column, lane);
        if (loading.value.includes(item.key)) return;
        loading.value = [...loading.value, item.key];
        const before = cardsOf(column, lane).length;
        try {
            await getSprintTasks({ projectId: project.value._id, sprintId: listId.value, item, fetchNew: true, projectData: project.value, indexName: item.indexName, skip: pagedPast(cardsOf(column, lane), reachedIn(column, item), item.indexName) || 0 });
            await nextTick();
            if (cardsOf(column, lane).length === before) recountSoon();
        } catch (error) {
            console.error("ERROR in load cell: ", error);
        } finally {
            loading.value = loading.value.filter((key) => key !== item.key);
        }
    }

    return { lanes, searched, placedOthers, unplacedOthers, cardsOf, countOf, laneCount, loadCell, rebuild };
}
