<template>
    <div class="column-head column-head-wrap">
        <span class="status-color-dot" :style="`background-color: ${column.textColor || 'var(--ink-3)'}`"></span>
        <span class="column-title" :title="column.name">{{ column.name }}</span>
        <button
            type="button"
            class="task-count"
            :class="{ 'task-count--at': wip.isAt(column), 'task-count--over': wip.isOver(column) }"
            :title="wip.isOver(column) ? $t('Gaps.wip_over', { limit }) : $t('Projects.wip_set')"
            :aria-expanded="wip.openFor.value === column.key"
            @click.stop="wip.toggle(column)"
        >{{ limit > 0 ? $t('Projects.wip_chip', { n: wip.countOf(column), limit }) : wip.countOf(column) }}</button>
        <span class="column-head__spacer"></span>
        <div v-if="wip.openFor.value === column.key" class="ah-pop wip-pop" @click.stop>
            <div class="ah-label">{{ $t('Projects.wip_limit') }}</div>
            <input class="ah-input" type="number" min="0" :value="limit || ''" :placeholder="$t('Projects.wip_none')" @change="wip.setLimit(column, $event.target.value)">
            <p class="ah-small wip-pop__note">{{ wip.error.value || $t('Gaps.wip_note') }}</p>
        </div>
        <button
            v-if="takesTasks && !column.agentWork && !(column.epicGroup && column.dropDisabled)"
            type="button"
            class="add-task-btn"
            :title="$t('Projects.add_task_to_column', { name: column.name })"
            :aria-label="$t('Projects.add_task_to_column', { name: column.name })"
            @click="$emit('add')"
        >
            <span class="ah-mask-icon add-task-icon" :style="maskOf(plusIcon)" aria-hidden="true"></span>
        </button>
    </div>
</template>

<script setup>
import { computed } from "vue";
import { maskOf } from "@/utils/iconMask";

const plusIcon = require("@/assets/images/svg/pluss.svg");

const props = defineProps({
    column: { type: Object, required: true },
    /** What useWipLimits returns. */
    wip: { type: Object, required: true },
    takesTasks: { type: Boolean, default: true }
});
defineEmits(["add"]);

const limit = computed(() => props.wip.limitOf(props.column));
</script>
