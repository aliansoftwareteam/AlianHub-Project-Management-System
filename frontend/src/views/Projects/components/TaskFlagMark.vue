<template>
    <span v-if="flagged" class="tfm" role="img" data-test="flag-mark" :title="label" :aria-label="label">
        <TaskFlagIcon :size="12" />
    </span>
</template>

<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import TaskFlagIcon from "@/components/molecules/TaskFlag/TaskFlagIcon.vue";
import { isFlagged } from "@/views/Projects/composables/taskFlagState";

defineOptions({ name: "TaskFlagMark" });

const props = defineProps({
    task: { type: Object, required: true }
});

const { t } = useI18n();

const flagged = computed(() => isFlagged(props.task));

const label = computed(() => {
    const reason = String(props.task.flagReason || "").trim();
    return reason ? t("TaskFlag.mark_reason", { reason }) : t("TaskFlag.mark");
});
</script>

<style>
.tfm {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    width: 18px; height: 18px; border-radius: var(--r-sm, 6px);
    color: var(--danger); background: var(--danger-bg); vertical-align: middle;
}
</style>
