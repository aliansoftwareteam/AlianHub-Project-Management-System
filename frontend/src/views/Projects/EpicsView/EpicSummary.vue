<template>
    <section class="es" :aria-label="$t('Epics.summary')">
        <div class="es__progress">
            <span class="es__percent">{{ $t('Epics.percent_done', { percent }) }}</span>
            <span class="ah-small">{{ $t('Epics.progress_of', { done: summary.done || 0, total: summary.total || 0 }) }}</span>
        </div>
        <span class="es__bar" aria-hidden="true"><span class="es__fill" :style="{ width: percent + '%' }"></span></span>

        <div class="es__tiles">
            <button
                v-for="tile in tiles"
                :key="tile.kind"
                type="button"
                class="es__tile"
                :class="{ 'is-on': isOn(tile), 'is-alert': tile.count > 0 }"
                :aria-pressed="isOn(tile)"
                @click="$emit('filter', tile)"
            >
                <span class="es__tile-count">{{ tile.count }}</span>
                <span class="es__tile-label">{{ tile.label }}</span>
            </button>
        </div>

        <div class="ah-tabs es__tabs" role="group" :aria-label="$t('Epics.summary_tabs')">
            <button
                v-for="name in SUMMARY_TABS"
                :key="name"
                type="button"
                class="ah-tab"
                :class="{ 'is-active': tab === name }"
                :aria-pressed="tab === name"
                @click="tab = name"
            >{{ $t(`Epics.by_${name}`) }}</button>
        </div>
        <ul v-if="rows.length" class="es__rows">
            <li v-for="row in rows" :key="row.kind + ':' + row.value">
                <button
                    type="button"
                    class="es__row"
                    :class="{ 'is-on': isOn(row) }"
                    :aria-pressed="isOn(row)"
                    :title="$t('Epics.filter_tasks_by', { name: row.label })"
                    @click="$emit('filter', row)"
                >
                    <span class="es__row-label">{{ row.label }}</span>
                    <span class="es__row-bar" aria-hidden="true"><span class="es__row-fill" :style="{ width: row.share + '%' }"></span></span>
                    <span class="es__row-count">{{ row.count }}</span>
                </button>
            </li>
        </ul>
        <p v-else class="ah-small es__none">{{ $t('Epics.tasks_none') }}</p>
    </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { SUMMARY_TABS, percentDone, sameFilter, summaryRows } from './epicDetail';
import { useEpicPeople } from './epicPeople';

defineOptions({ name: 'EpicSummary' });

const props = defineProps({
    summary: { type: Object, required: true },
    projectData: { type: Object, required: true },
    filter: { type: Object, default: null },
});
defineEmits(['filter']);

const { t } = useI18n();
const { personOf } = useEpicPeople();
const tab = ref(SUMMARY_TABS[0]);

const percent = computed(() => percentDone(props.summary));
const isOn = (item) => sameFilter(item, props.filter);

const tiles = computed(() => [
    { kind: 'overdue', value: '', count: props.summary.overdue || 0, label: t('Epics.overdue') },
    { kind: 'blocked', value: '', count: props.summary.blocked || 0, label: t('Epics.blocked') },
]);

const LABEL_OF = {
    status: (key) => (props.projectData.taskStatusData || []).find((status) => status.key === key)?.name || t('Epics.unknown_status'),
    assignee: (id) => (id ? personOf(id)?.name || t('Epics.unknown_person') : t('Epics.unassigned')),
    tag: (id) => {
        if (!id) return t('Epics.no_tag');
        const tag = (props.projectData.tagsArray || []).find((entry) => String(entry.uid) === String(id));
        return tag?.tagName || tag?.name || t('Epics.unknown_tag');
    },
};

const rows = computed(() => summaryRows(props.summary, tab.value).map((row) => ({ ...row, label: LABEL_OF[row.kind](row.value) })));
</script>

<style scoped>
.es { display: flex; flex-direction: column; gap: 10px; }
.es__progress { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.es__percent { font: var(--text-h3); color: var(--ink); }
.es__bar { height: 8px; border-radius: 4px; background: var(--fill); overflow: hidden; }
.es__fill { display: block; height: 100%; border-radius: 4px; background: var(--epic-color, var(--agent)); transition: width .2s; }
.es__tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.es__tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border: 1px solid var(--hairline);
    border-radius: var(--r-md, 6px);
    background: var(--surface);
    color: var(--ink-2);
    text-align: start;
    cursor: pointer;
}
.es__tile:hover { background: var(--surface-hover); }
.es__tile.is-on { border-color: var(--brand); background: var(--brand-tint); }
.es__tile-count { font: var(--text-h3); color: var(--ink); }
.es__tile.is-alert .es__tile-count { color: var(--danger-ink); }
.es__tile-label { font: var(--text-small); }
.es__tabs { align-self: flex-start; }
.es__rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.es__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 64px 28px;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 8px;
    border: 0;
    border-radius: var(--r-sm, 4px);
    background: none;
    color: var(--ink);
    font: var(--text-small);
    text-align: start;
    cursor: pointer;
}
.es__row:hover { background: var(--surface-hover); }
.es__row.is-on { background: var(--brand-tint); color: var(--brand); }
.es__row-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.es__row-bar { height: 4px; border-radius: 2px; background: var(--fill); overflow: hidden; }
.es__row-fill { display: block; height: 100%; background: var(--ink-3); }
.es__row-count { text-align: end; color: var(--ink-2); font: var(--text-data); }
.es__row.is-on .es__row-count { color: inherit; }
.es__tile:focus-visible, .es__row:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }
.es__none { margin: 0; }
</style>
