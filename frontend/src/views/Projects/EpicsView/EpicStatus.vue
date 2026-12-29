<template>
    <select
        v-if="editable"
        :value="status"
        class="epic-status"
        :class="'is-' + status"
        :aria-label="$t('Epics.status_of', { name: epic.name })"
        @change="$emit('change', $event.target)"
    >
        <option v-for="value in EPIC_STATUSES" :key="value" :value="value">{{ $t(`Epics.status_${value}`) }}</option>
    </select>
    <span v-else class="ah-chip ah-chip--sm" :class="STATUS_CHIPS[status]">{{ $t(`Epics.status_${status}`) }}</span>
</template>

<script setup>
import { computed } from 'vue';
import { EPIC_STATUSES } from './epicList';

defineOptions({ name: 'EpicStatus' });

const props = defineProps({
    epic: { type: Object, required: true },
    editable: { type: Boolean, default: false },
});
defineEmits(['change']);

const STATUS_CHIPS = { open: '', in_progress: 'ah-chip--warn', done: 'ah-chip--ok', cancelled: 'ah-chip--automation' };

const status = computed(() => props.epic.status || 'open');
</script>

<style scoped>
.epic-status {
    max-width: 100%;
    border: 1px solid var(--hairline);
    border-radius: 12px;
    padding: 2px 6px;
    font-size: var(--fs-xs);
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
}
.epic-status.is-open { color: var(--ink-label); }
.epic-status.is-in_progress { color: var(--warn-ink); border-color: var(--warn); background: var(--warn-bg); }
.epic-status.is-done { color: var(--ok-ink); border-color: var(--ok); background: var(--ok-bg); }
.epic-status.is-cancelled { color: var(--ink-2); background: var(--fill); }
</style>
