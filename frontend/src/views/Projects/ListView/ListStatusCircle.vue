<template>
    <button
        v-if="editable && chip"
        type="button"
        class="ah-chip ah-status-ink lv2__status-chip"
        :style="chipStyle"
        :aria-label="t('List.cell_change', { field: t('List.status'), value: name })"
        aria-haspopup="dialog"
        :aria-expanded="open ? 'true' : 'false'"
        @click.stop="open = true"
    >{{ name }}</button>
    <span v-else-if="chip" class="ah-chip ah-status-ink lv2__status-chip" :style="chipStyle">{{ name }}</span>
    <button
        v-else-if="editable"
        type="button"
        class="lv2__status"
        :class="{ 'is-done': done, 'lv2__status--typed': taskType }"
        :style="{ '--lv2-status': color }"
        :aria-label="t('List.cell_change', { field: t('List.status'), value: name })"
        :title="statusTitle"
        aria-haspopup="dialog"
        :aria-expanded="open ? 'true' : 'false'"
        @click.stop="open = true"
    >
        <TaskTypeIcon v-if="taskType" :task-type="taskType" aria-hidden="true" />
        <span v-else class="lv2__status-dot" aria-hidden="true"></span>
    </button>
    <span
        v-else
        class="lv2__status"
        :class="{ 'is-done': done, 'lv2__status--typed': taskType }"
        :style="{ '--lv2-status': color }"
        role="img"
        :aria-label="t('List.cell_value', { field: t('List.status'), value: name })"
        :title="statusTitle"
    >
        <TaskTypeIcon v-if="taskType" :task-type="taskType" aria-hidden="true" />
        <span v-else class="lv2__status-dot" aria-hidden="true"></span>
    </span>
    <Sidebar
        v-if="editable"
        v-model:visible="open"
        className="task-status-sidebar"
        :title="t('Templates.select_task_status')"
        :enable-search="true"
        :grouped="true"
        :options="options"
        :value="current ? [{ value: current.key }] : []"
        @selected="pick"
        @item-clicked="open = false"
    />
</template>

<script setup>
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import Sidebar from "@/components/molecules/Sidebar/Sidebar.vue";
import TaskTypeIcon from "@/components/atom/TaskTypeIcon/TaskTypeIcon.vue";
import { isDoneStatus, statusOptions } from "./listRowEdit";
import { statusChipStyle } from "@/utils/statusChipColors";

defineOptions({ name: "ListStatusCircle" });

const props = defineProps({
    task: { type: Object, required: true },
    taskType: { type: Object, default: null },
    statuses: { type: Array, default: () => [] },
    editable: { type: Boolean, default: false },
    chip: { type: Boolean, default: false }
});
const emit = defineEmits(["change"]);

const { t } = useI18n();
const open = ref(false);

const current = computed(() => props.statuses.find((s) => s.key === props.task.statusKey) || null);
const name = computed(() => current.value?.name || props.task.status?.text || "");
const statusTitle = computed(() => [props.taskType?.name, name.value].filter(Boolean).join(" · "));
const color = computed(() => current.value?.textColor || "var(--ink-2)");
const done = computed(() => (current.value ? isDoneStatus(current.value) : props.task.statusType === "close"));
const chipStyle = computed(() => (current.value?.bgColor ? statusChipStyle(current.value) : {}));
const options = computed(() => statusOptions(props.statuses, (id) => t(`List.status_group_${id}`)));

function pick(option) {
    const status = props.statuses.find((s) => s.key === option?.value);
    if (!status || status.key === current.value?.key) return;
    emit("change", status);
}
</script>
