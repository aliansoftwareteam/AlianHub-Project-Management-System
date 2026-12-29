<template>
    <p v-if="totals" class="ptot ah-small" :data-tasks="totals.tasks" :data-points="totals.points">
        <span>{{ $t('Backlog.total_tasks', { count: totals.tasks }, totals.tasks) }}</span>
        <span>{{ $t('Backlog.total_points', { count: totals.points }, totals.points) }}</span>
        <span v-if="sprint && pace !== null" class="ptot__pace">{{ $t('Backlog.usual_pace', { count: pace }) }}</span>
        <span v-if="totals.minutes">{{ fmtEstimate(totals.minutes) }}</span>
        <span v-if="totals.withoutPoints" class="ptot__missing">{{ $t('Backlog.without_points', { count: totals.withoutPoints }, totals.withoutPoints) }}</span>
        <span v-if="sprint && totals.done">{{ $t('Backlog.done', { count: totals.done }, totals.done) }}</span>
    </p>
</template>

<script setup>
import { fmtEstimate } from '@/components/molecules/Home/homeFormat';

defineOptions({ name: 'PlanTotals' });

defineProps({
    totals: { type: Object, default: null },
    sprint: { type: Boolean, default: false },
    /** The points a sprint of this project usually finishes, or null when that is not known. */
    pace: { type: Number, default: null },
});
</script>

<style scoped>
.ptot { display: flex; flex-wrap: wrap; gap: 2px 0; margin: 0; font-variant-numeric: tabular-nums; }
.ptot > span:not(:last-child)::after { content: "·"; margin: 0 6px; color: var(--ink-2); }
.ptot__missing { color: var(--warn-ink); }
</style>
