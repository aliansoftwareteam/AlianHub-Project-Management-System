<template>
    <div class="et">
        <div class="et__body">
            <div class="et__main">
                <p v-if="!chart.rows.length" class="et__empty ah-muted">{{ $t('Epics.timeline_empty') }}</p>
                <div v-else class="et__chart">
                    <div class="et__axis" aria-hidden="true">
                        <span class="et__label"></span>
                        <span class="et__track">
                            <span v-for="month in chart.months" :key="month.at" class="et__month ah-label" :style="{ left: month.left + '%' }">{{ monthLabel(month.at) }}</span>
                        </span>
                    </div>
                    <div class="et__rows" role="list" :aria-label="$t('Epics.view_timeline')">
                        <span class="et__guides" aria-hidden="true">
                            <span v-for="month in chart.months" :key="month.at" class="et__guide" :style="{ left: month.left + '%' }"></span>
                            <span class="et__today" :style="{ left: chart.today + '%' }" :title="$t('Epics.today')"></span>
                        </span>
                        <div
                            v-for="row in chart.rows"
                            :key="row.epic._id"
                            class="et__row"
                            role="listitem"
                            :aria-label="$t('Epics.timeline_bar', { name: row.epic.name, dates: datesOf(row.epic, t), percent: progressOf(row.epic) })"
                        >
                            <span class="et__label et__name" :title="row.epic.name">
                                <span class="et__dot" :style="colorOf(row.epic)"></span>{{ row.epic.name }}
                            </span>
                            <span class="et__track" aria-hidden="true">
                                <span class="et__bar" :style="barStyle(row)" :title="`${row.epic.name} · ${datesOf(row.epic, t)}`">
                                    <span class="et__fill" :style="{ width: progressOf(row.epic) + '%' }"></span>
                                </span>
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            <aside v-if="chart.unscheduled.length" class="et__tray" :aria-label="$t('Epics.no_dates')">
                <h3 class="et__tray-title ah-label">{{ $t('Epics.no_dates_count', { n: chart.unscheduled.length }) }}</h3>
                <ul class="et__tray-list">
                    <li v-for="epic in chart.unscheduled" :key="epic._id" class="et__tray-item">
                        <span class="et__dot" :style="colorOf(epic)"></span>
                        <span class="et__tray-name" :title="epic.name">{{ epic.name }}</span>
                        <button
                            v-if="canEdit"
                            type="button"
                            class="ah-btn ah-btn--ghost ah-btn--sm"
                            :aria-label="$t('Epics.set_dates_for', { name: epic.name })"
                            @click="$emit('setDates', epic)"
                        >{{ $t('Epics.set_dates') }}</button>
                    </li>
                </ul>
            </aside>
        </div>
    </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { datesOf, progressOf } from './epicList';
import { timelineOf } from './epicTimeline';

defineOptions({ name: 'EpicTimeline' });

const props = defineProps({
    epics: { type: Array, default: () => [] },
    canEdit: { type: Boolean, default: false },
});
defineEmits(['setDates']);

const { t } = useI18n();

// Today moves at midnight; a tab left open overnight would otherwise keep yesterday's line.
const now = ref(Date.now());
const tick = setInterval(() => { now.value = Date.now(); }, 60 * 60 * 1000);
onBeforeUnmount(() => clearInterval(tick));

const chart = computed(() => timelineOf(props.epics, now.value));

const colorOf = (epic) => (epic.color ? { '--epic-color': epic.color } : null);
const barStyle = (row) => ({ ...colorOf(row.epic), left: row.left + '%', width: row.width + '%' });
const monthLabel = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' });
</script>

<style scoped>
.et { display: flex; flex: 1; min-height: 0; container: epic-timeline / inline-size; }
.et__body { display: flex; flex: 1; min-width: 0; min-height: 0; }
.et__main { flex: 1; min-width: 0; overflow: auto; }
.et__empty { padding: 16px; margin: 0; }
.et__chart { min-width: 560px; }
.et__axis, .et__row { display: grid; grid-template-columns: 200px minmax(0, 1fr); }
.et__axis { position: sticky; top: 0; z-index: 2; border-bottom: 1px solid var(--hairline); background: var(--surface-2); }
.et__axis .et__track { height: 32px; }
.et__track { position: relative; display: block; }
.et__month { position: absolute; top: 9px; padding-left: 6px; white-space: nowrap; }
.et__rows { position: relative; }
.et__guides { position: absolute; inset: 0 0 0 200px; pointer-events: none; }
.et__guide { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--hairline); }
.et__today { position: absolute; top: 0; bottom: 0; z-index: 1; border-left: 2px solid var(--danger); }
.et__row { min-height: 40px; align-items: center; border-bottom: 1px solid var(--hairline); }
.et__row:hover { background: var(--surface-hover); }
.et__label { min-width: 0; padding: 0 12px; }
.et__name { display: flex; align-items: center; gap: 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--ink); font: var(--text-body); }
.et__dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--epic-color, var(--agent)); }
.et__bar {
    position: absolute;
    top: -10px;
    height: 20px;
    min-width: 4px;
    overflow: hidden;
    border-radius: 6px;
    background: color-mix(in srgb, var(--epic-color, var(--agent)) 28%, var(--surface));
}
.et__fill { display: block; height: 100%; background: var(--epic-color, var(--agent)); }
.et__tray { flex: none; width: 240px; overflow: auto; border-left: 1px solid var(--hairline); background: var(--surface); }
.et__tray-title { margin: 0; padding: 10px 12px; border-bottom: 1px solid var(--hairline); }
.et__tray-list { margin: 0; padding: 0; list-style: none; }
.et__tray-item { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 8px 4px 12px; border-bottom: 1px solid var(--hairline); }
.et__tray-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--ink); }

@container epic-timeline (max-width: 699px) {
    .et__body { flex-direction: column; overflow: auto; }
    .et__main { flex: none; overflow: visible; overflow-x: auto; }
    .et__axis, .et__row { grid-template-columns: 120px minmax(0, 1fr); }
    .et__guides { left: 120px; }
    .et__tray { width: auto; border-left: 0; border-top: 1px solid var(--hairline); }
}
</style>
