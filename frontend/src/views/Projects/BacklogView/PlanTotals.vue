<template>
    <p v-if="totals" class="pt ah-small" :data-tasks="totals.tasks" :data-points="totals.points">
        <span>{{ $t('Backlog.total_tasks', { count: totals.tasks }, totals.tasks) }}</span>
        <span>{{ $t('Backlog.total_points', { count: totals.points }, totals.points) }}</span>
        <span v-if="totals.minutes">{{ fmtEstimate(totals.minutes) }}</span>
        <span v-if="totals.withoutPoints" class="pt__missing">{{ $t('Backlog.without_points', { count: totals.withoutPoints }, totals.withoutPoints) }}</span>
        <span v-if="sprint && totals.done">{{ $t('Backlog.done', { count: totals.done }, totals.done) }}</span>
    </p>
</template>

<script setup>
import { fmtEstimate } from '@/components/molecules/Home/homeFormat';

defineOptions({ name: 'PlanTotals' });

defineProps({
    totals: { type: Object, default: null },
    sprint: { type: Boolean, default: false },
});
</script>

<style scoped>
.pt { display: flex; flex-wrap: wrap; gap: 2px 0; margin: 0; font-variant-numeric: tabular-nums; }
.pt > span:not(:last-child)::after { content: "·"; margin: 0 6px; color: var(--ink-2); }
.pt__missing { color: var(--warn-ink); }
</style>
