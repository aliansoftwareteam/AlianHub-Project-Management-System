<template>
    <ListAssigneeCell
        v-if="column.id === 'assignee'"
        :task="task"
        :editable="can('assignee')"
        :options="can('assignee') ? edit.assigneeOptions(task, parent) : []"
        :multiple="Boolean(edit && edit.multipleAssignees.value)"
        @change="(change) => edit.setAssignee(task, change, { row: row() })"
    />
    <ListDueCell
        v-else-if="column.id === 'due'"
        :task="task"
        :done="done"
        :editable="can('due')"
        @change="(date) => edit.setDue(task, date, { row: row() })"
    />
    <ListPriorityCell
        v-else-if="column.id === 'priority'"
        :task="task"
        :editable="can('priority')"
        @change="(option) => edit.setPriority(task, option, { row: row() })"
    />
    <EstimateCell
        v-else-if="column.id === 'estimate'"
        :task="task"
        :editable="can('estimate')"
        @change="(minutes, reason) => edit.setEstimate(task, minutes, { row: row(), reason })"
    />
    <span v-else-if="column.id === 'points'" class="tcc-points" @click.stop>
        <StoryPoints
            :pointsVal="task.points ?? null"
            :estimationScale="project?.estimationScale || 'fibonacci'"
            :permission="can('points')"
            :emptyLabel="$t('ViewColumns.points_none')"
            :buttonLabel="pointsLabel"
            @select="(value) => edit.setPoints(task, value, { row: row() })"
        />
    </span>
    <span v-else-if="column.id === 'start'" class="tcc-date">{{ dateText(task.startDate) }}</span>
    <span v-else-if="column.id === 'created'" class="tcc-date">{{ dateText(task.createdAt) }}</span>
    <span v-else-if="column.id === 'updated'" class="tcc-date">{{ dateText(task.updatedAt) }}</span>
    <button
        v-else-if="epic"
        type="button"
        class="tcc-epic"
        :class="{ 'tcc-epic--archived': epicArchived }"
        :title="$t('Epics.open_in_epics', { name: epicLabel })"
        @click.stop="openEpicsTab(String(task.epicId))"
    >
        <span class="tcc-epic__dot" :style="epic.color ? { '--epic-dot': epic.color } : null"></span>
        <span class="tcc-epic__name">{{ epic.name }}</span>
    </button>
    <CustomFieldCell
        v-else-if="column.field"
        :def="column.field"
        :task="task"
        :editable="can('customField')"
        :allTasks="fieldContext.allTasks"
        :defs="fieldContext.defs"
        @change="(value) => edit.setCustomField(task, column.field, value, { row: row() })"
    />
</template>

<script setup>
import { computed, inject, ref, unref } from "vue";
import { useI18n } from "vue-i18n";
import moment from "moment";
import StoryPoints from "@/components/atom/StoryPoints/StoryPoints.vue";
import ListAssigneeCell from "@/views/Projects/ListView/ListAssigneeCell.vue";
import ListDueCell from "@/views/Projects/ListView/ListDueCell.vue";
import ListPriorityCell from "@/views/Projects/ListView/ListPriorityCell.vue";
import EstimateCell from "./EstimateCell.vue";
import CustomFieldCell from "./CustomFieldCell.vue";
import { isClosedTask } from "@/views/Projects/ListView/subtaskProgress";
import { taskPoints } from "@/views/Projects/composables/taskPoints";
import { projectEpics } from "@/components/molecules/Epics/projectEpics";

defineOptions({ name: "TaskColumnCell" });

const props = defineProps({
    column: { type: Object, required: true },
    task: { type: Object, required: true },
    parent: { type: Object, default: null },
    rowEl: { default: null }
});

const { t } = useI18n();
const edit = inject("listRowEdit", null);
const project = inject("selectedProject", ref({}));
const dateFormat = inject("$dateFormat", ref("DD/MM/YYYY"));
const openEpicsTab = inject("openEpicsTab", () => {});
const epics = projectEpics();
const ARCHIVED = 2;

/* A task holds only the epic's id; an id the project's epics do not have (a deleted epic) shows nothing. */
const epic = computed(() => (props.column.id === "epic" && props.task.epicId ? epics.byId.value.get(String(props.task.epicId)) || null : null));
const epicArchived = computed(() => epic.value?.deletedStatusKey === ARCHIVED);
const epicLabel = computed(() => (epicArchived.value ? t("Epics.archived_name", { name: epic.value.name }) : epic.value?.name || ""));

const rights = computed(() => edit?.rights.value || {});
const can = (key) => Boolean(edit) && rights.value[key] === true;
const done = computed(() => isClosedTask(props.task));
const row = () => unref(props.rowEl);

const fieldContext = computed(() => ({
    allTasks: edit?.fields?.allTasks.value || [],
    defs: edit?.fields?.defs.value || []
}));

const pointsLabel = computed(() => {
    const field = t("ViewColumns.col_points");
    const value = taskPoints(props.task);
    if (can("points")) return value === null ? t("List.cell_set", { field }) : t("List.cell_change", { field, value });
    return value === null ? t("List.cell_none", { field }) : t("List.cell_value", { field, value });
});

function dateText(value) {
    if (!value) return "";
    const date = moment(value?.seconds ? value.seconds * 1000 : value);
    return date.isValid() ? date.format(dateFormat.value) : "";
}
</script>

<style>
.tcc-date { font: var(--text-data); color: var(--ink-2); white-space: nowrap; }
.tcc-points { display: inline-flex; }
.tcc-points .sp-trigger { min-height: 24px; }
.tcc-epic {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    font: var(--text-data);
    color: var(--ink-2);
    cursor: pointer;
}
.tcc-epic:hover .tcc-epic__name { text-decoration: underline; }
.tcc-epic:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.tcc-epic--archived { color: var(--ink-3); }
.tcc-epic__dot { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--epic-dot, var(--agent)); }
.tcc-epic__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
