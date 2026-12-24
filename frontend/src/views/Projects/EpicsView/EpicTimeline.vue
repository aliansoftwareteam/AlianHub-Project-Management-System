<template>
    <div class="et">
        <div class="et__body">
            <div ref="mainEl" class="et__main">
                <div v-if="canCreate" class="et__create">
                    <input
                        v-if="firstEpic || adding === TOP"
                        ref="topInput"
                        v-model="newName"
                        type="text"
                        maxlength="120"
                        class="ah-input et__add-input"
                        data-add="top"
                        :disabled="creating"
                        :placeholder="firstEpic ? $t('Epics.timeline_first_epic') : $t('Epics.new_epic_placeholder')"
                        :aria-label="firstEpic ? $t('Epics.timeline_first_epic') : $t('Epics.new_epic_placeholder')"
                        @keydown="onAddKey"
                    />
                    <button v-else type="button" class="ah-btn ah-btn--ghost ah-btn--sm et__new" data-new-epic @click="startAdd(TOP)">
                        <ShellIcon name="plus" :size="13" />
                        <span>{{ $t('Epics.new_epic') }}</span>
                    </button>
                </div>
                <p v-if="!chart.rows.length && !firstEpic" class="et__empty ah-muted">{{ $t('Epics.timeline_empty') }}</p>
                <div v-if="chart.rows.length" class="et__chart" :style="{ '--et-days': `${chart.days * PX_PER_DAY[zoom]}px` }">
                    <div class="et__axis" aria-hidden="true">
                        <span class="et__label"></span>
                        <span class="et__track">
                            <span v-for="tick in chart.ticks" :key="tick.at" class="et__tick ah-label" :style="{ left: tick.left + '%' }">{{ tickLabel(tick.at) }}</span>
                        </span>
                    </div>
                    <div class="et__rows" role="list" :aria-label="$t('Epics.view_timeline')">
                        <span ref="scaleEl" class="et__guides" aria-hidden="true">
                            <span v-for="tick in chart.ticks" :key="tick.at" class="et__guide" :style="{ left: tick.left + '%' }"></span>
                            <span class="et__today" :style="{ left: chart.today + '%' }" :title="$t('Epics.today')"></span>
                        </span>
                        <div
                            v-for="(row, index) in rows"
                            :key="row.epic._id"
                            v-memo="[row, index, canEdit, canCreate, canInsert, $i18n.locale, adding === index && [newName, creating]]"
                            class="et__slot"
                        >
                        <div v-if="adding === index" class="et__row et__row--add" role="listitem">
                            <span class="et__label et__name">
                                <input
                                    ref="gapInput"
                                    v-model="newName"
                                    type="text"
                                    maxlength="120"
                                    class="ah-input et__add-input"
                                    data-add="gap"
                                    :disabled="creating"
                                    :placeholder="$t('Epics.new_epic_placeholder')"
                                    :aria-label="$t('Epics.new_epic_placeholder')"
                                    @keydown="onAddKey"
                                />
                            </span>
                            <span class="et__track"></span>
                        </div>
                        <div
                            class="et__row"
                            role="listitem"
                            :aria-label="$t('Epics.timeline_bar', { name: row.epic.name, dates: datesOf(row.epic, t), percent: progressOf(row.epic) })"
                        >
                            <span class="et__label et__name" :title="row.epic.name">
                                <button
                                    v-if="canInsert && index > 0"
                                    type="button"
                                    class="et__gap"
                                    :data-gap="index"
                                    :aria-label="$t('Epics.timeline_insert_above', { name: row.epic.name })"
                                    :title="$t('Epics.timeline_insert')"
                                    @click="startAdd(index)"
                                ><ShellIcon name="plus" :size="11" /></button>
                                <span class="et__dot" :style="colorOf(row.epic)"></span>
                                <button type="button" class="et__name-text" :data-open="row.epic._id" @click="$emit('open', row.epic)">{{ row.epic.name }}</button>
                                <span v-if="row.changing" class="et__dates">{{ datesOf(row.epic, t) }}</span>
                                <button
                                    v-else-if="canCreate"
                                    type="button"
                                    class="ah-btn ah-btn--ghost ah-btn--sm et__add-task"
                                    :data-add-task="row.epic._id"
                                    :aria-label="$t('Epics.timeline_add_task_to', { name: row.epic.name })"
                                    @click="$emit('addTask', row.epic)"
                                >
                                    <ShellIcon name="plus" :size="11" />
                                    <span>{{ $t('Epics.timeline_add_task') }}</span>
                                </button>
                            </span>
                            <span class="et__track">
                                <span
                                    class="et__bar"
                                    :class="{ 'is-editable': canEdit, 'is-dragging': row.changing }"
                                    :style="barStyle(row)"
                                    :title="canEdit ? `${datesOf(row.epic, t)}. ${$t('Epics.timeline_hint')}` : `${row.epic.name} · ${datesOf(row.epic, t)}`"
                                    :data-bar="row.epic._id"
                                    v-bind="canEdit ? sliderOf(row) : { 'aria-hidden': 'true' }"
                                    v-on="canEdit ? barEvents(row) : { click: () => $emit('open', row.epic) }"
                                >
                                    <span class="et__shape"><span class="et__fill" :style="{ width: progressOf(row.epic) + '%' }"></span></span>
                                    <template v-if="canEdit">
                                        <span class="et__end et__end--start" data-edge="start"></span>
                                        <span class="et__end et__end--due" data-edge="end"></span>
                                    </template>
                                </span>
                            </span>
                        </div>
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { datesOf, progressOf } from './epicList';
import { snappedBack } from '../GanttView/dragSnap';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { DAY, PX_PER_DAY, newEpicDates, placeOf, shiftDates, timelineOf, toDateInput } from './epicTimeline';

defineOptions({ name: 'EpicTimeline' });

const props = defineProps({
    epics: { type: Array, default: () => [] },
    canEdit: { type: Boolean, default: false },
    canCreate: { type: Boolean, default: false },
    canInsert: { type: Boolean, default: false },
    creating: { type: Boolean, default: false },
    revealId: { type: String, default: '' },
    zoom: { type: String, default: 'month' },
    savingIds: { type: Array, default: () => [] },
});
const emit = defineEmits(['setDates', 'dates', 'create', 'open', 'addTask']);

const KEY_SAVE_DELAY = 700;
const TOP = 'top';

const { t } = useI18n();

// Today moves at midnight; a tab left open overnight would otherwise keep yesterday's line.
// Epic dates are UTC days, so the person's own calendar day is what has to be handed to the chart.
const localNow = () => Date.now() - new Date().getTimezoneOffset() * 60 * 1000;
const now = ref(localNow());
const tick = setInterval(() => { now.value = localNow(); }, 60 * 60 * 1000);
onBeforeUnmount(() => clearInterval(tick));

const chart = computed(() => timelineOf(props.epics, now.value, props.zoom));

const mainEl = ref(null);
const scaleEl = ref(null);
// The dates being dragged or stepped to; the chart keeps its scale until they are saved, so it never moves under the pointer.
const draft = ref(null);
let grab = null;
let keyTimer = null;

const rows = computed(() => chart.value.rows.map((row) => {
    if (draft.value?.id !== String(row.epic._id)) return row;
    const { start, due } = draft.value;
    return {
        ...row,
        start,
        due,
        ...placeOf({ start, due }, chart.value),
        epic: { ...row.epic, startDate: start, dueDate: due },
        changing: true,
    };
}));

const dayWidth = () => (scaleEl.value?.clientWidth || 0) / chart.value.days || PX_PER_DAY[props.zoom];
const scrolled = () => mainEl.value?.scrollLeft || 0;

function cancel() {
    clearTimeout(keyTimer);
    draft.value = null;
    grab = null;
}

function commit() {
    const changed = draft.value;
    cancel();
    const epic = changed && props.epics.find((row) => String(row._id) === changed.id);
    if (!epic || snappedBack({ startDate: epic.startDate, DueDate: epic.dueDate }, { start_date: changed.start, end_date: changed.due })) return;
    emit('dates', epic, { startDate: toDateInput(changed.start), dueDate: toDateInput(changed.due) });
}

function onGrab(row, event) {
    const id = String(row.epic._id);
    if (event.button !== 0 || event.isPrimary === false || props.savingIds.includes(id)) return;
    // Arrow steps not saved yet on this bar go on into the drag: a second save would be refused while the first runs.
    if (draft.value?.id === id) clearTimeout(keyTimer);
    else commit();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    grab = {
        id,
        pointerId: event.pointerId,
        edge: event.target.dataset?.edge || 'both',
        x: event.clientX + scrolled(),
        dayWidth: dayWidth(),
        dates: { start: row.start, due: row.due },
    };
}

function onPull(event) {
    if (!grab || event.pointerId !== grab.pointerId) return;
    const days = Math.round((event.clientX + scrolled() - grab.x) / grab.dayWidth);
    if (!days && !draft.value) return;
    const { start, due } = shiftDates(grab.dates, grab.edge, days);
    if (draft.value?.start !== start || draft.value.due !== due) draft.value = { id: grab.id, start, due };
}

function onRelease(row, event) {
    if (!grab || event.pointerId !== grab.pointerId) return;
    onPull(event);
    // No draft means the pointer never moved a whole day: a click, which opens the epic.
    if (!draft.value) {
        cancel();
        emit('open', row.epic);
        return;
    }
    commit();
}

function onKey(row, event) {
    if (event.key === 'Escape' && (draft.value || grab)) {
        event.preventDefault();
        cancel();
        return;
    }
    if (event.key === 'Enter' && !draft.value && !grab) {
        event.preventDefault();
        emit('open', row.epic);
        return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const id = String(row.epic._id);
    if (!step || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    if (grab || props.savingIds.includes(id)) return;
    draft.value = { id, ...shiftDates({ start: row.start, due: row.due }, event.shiftKey ? 'end' : 'both', step) };
    clearTimeout(keyTimer);
    keyTimer = setTimeout(() => {
        commit();
        // Sorted by due date, the row may move, and a moved node loses the focus.
        nextTick(() => mainEl.value?.querySelector(`[data-bar="${id}"]`)?.focus());
    }, KEY_SAVE_DELAY);
}

const barEvents = (row) => ({
    pointerdown: (event) => onGrab(row, event),
    pointermove: onPull,
    pointerup: (event) => onRelease(row, event),
    pointercancel: cancel,
    keydown: (event) => onKey(row, event),
    blur: () => { if (!grab) commit(); },
});

const sliderOf = (row) => ({
    role: 'slider',
    tabindex: 0,
    'aria-label': t('Epics.timeline_dates_of', { name: row.epic.name }),
    'aria-valuemin': Math.min(chart.value.from, row.start) / DAY,
    'aria-valuemax': Math.max(chart.value.from / DAY + chart.value.days, row.start / DAY),
    'aria-valuenow': row.start / DAY,
    'aria-valuetext': datesOf(row.epic, t),
});

const viewWidth = () => (mainEl.value?.clientWidth || 0) - (scaleEl.value?.offsetLeft || 0);
function centreOn(ms) {
    if (mainEl.value && chart.value.rows.length) mainEl.value.scrollLeft = ((ms - chart.value.from) / DAY) * dayWidth() - viewWidth() / 2;
}

onMounted(() => centreOn(now.value));
// A new zoom or a longer chart keeps the day in the middle of the screen where it is.
watch(() => [chart.value.from, chart.value.days, props.zoom], (next, [from, days]) => {
    const shown = days ? from + ((scrolled() + viewWidth() / 2) / ((scaleEl.value?.clientWidth || 1) / days)) * DAY : now.value;
    nextTick(() => centreOn(shown));
});
onBeforeUnmount(() => (grab ? cancel() : commit()));

const topInput = ref(null);
const gapInput = ref(null);
const newName = ref('');
// TOP for the row above the chart, or the index of the row the new epic goes above.
const adding = ref(null);
const firstEpic = computed(() => props.canCreate && !props.epics.length);

const addInput = () => (adding.value === TOP || firstEpic.value ? topInput.value : [].concat(gapInput.value || [])[0]);
const focusAdd = () => nextTick(() => addInput()?.focus());

function startAdd(at) {
    adding.value = at;
    newName.value = '';
    focusAdd();
}

function stopAdd() {
    adding.value = null;
    newName.value = '';
}

function submitNew() {
    const name = newName.value.trim();
    if (!name || props.creating) return;
    const at = adding.value;
    emit('create', { name, ...newEpicDates(now.value) }, typeof at === 'number' ? rows.value[at]?.epic : undefined);
    newName.value = '';
    // Between two rows the gap is gone once the epic is in it; on top the input stays for the next one.
    if (typeof at === 'number') adding.value = null;
}

function onAddKey(event) {
    if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        submitNew();
    } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        stopAdd();
    }
}

watch(() => props.creating, (busy, was) => { if (was && !busy) focusAdd(); });
watch(firstEpic, (on) => { if (on) focusAdd(); }, { immediate: true });
watch(() => props.canInsert, (on) => { if (!on && typeof adding.value === 'number') stopAdd(); });

watch(() => [props.revealId, chart.value.rows.length], ([id]) => {
    if (!id) return;
    nextTick(() => mainEl.value?.querySelector(`[data-bar="${id}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'center' }));
});

defineExpose({ startAdd: () => startAdd(TOP) });

const colorOf = (epic) => (epic.color ? { '--epic-color': epic.color } : null);
const barStyle = (row) => ({ ...colorOf(row.epic), left: row.left + '%', width: row.width + '%' });
const tickLabel = (at) => new Date(at).toLocaleDateString(undefined, { day: props.zoom === 'week' ? 'numeric' : undefined, month: 'short', year: '2-digit', timeZone: 'UTC' });
</script>

<style scoped>
.et { display: flex; flex: 1; min-height: 0; container: epic-timeline / inline-size; }
.et__body { display: flex; flex: 1; min-width: 0; min-height: 0; }
.et__main { flex: 1; min-width: 0; overflow: auto; }
.et__empty { padding: 16px; margin: 0; }
.et__chart { --et-label: 200px; min-width: max(560px, calc(var(--et-label) + var(--et-days))); }
.et__axis, .et__row { display: grid; grid-template-columns: var(--et-label) minmax(0, 1fr); }
.et__axis { position: sticky; top: 0; z-index: 4; border-bottom: 1px solid var(--hairline); background: var(--surface-2); }
.et__axis .et__track { height: 32px; }
.et__track { position: relative; display: block; }
.et__tick { position: absolute; top: 9px; padding-left: 6px; white-space: nowrap; }
.et__rows { position: relative; }
.et__guides { position: absolute; inset: 0 0 0 var(--et-label); pointer-events: none; }
.et__guide { position: absolute; top: 0; bottom: 0; border-left: 1px solid var(--hairline); }
.et__today { position: absolute; top: 0; bottom: 0; z-index: 1; border-left: 2px solid var(--danger); }
.et__row { min-height: 40px; align-items: center; border-bottom: 1px solid var(--hairline); }
.et__label { position: sticky; left: 0; z-index: 3; align-self: stretch; min-width: 0; padding: 0 12px; background: var(--canvas); }
.et__axis .et__label { background: var(--surface-2); }
.et__row:hover, .et__row:hover .et__label { background: linear-gradient(var(--surface-hover), var(--surface-hover)), var(--canvas); }
.et__name { display: flex; align-items: center; gap: 8px; overflow: hidden; white-space: nowrap; color: var(--ink); font: var(--text-body); }
.et__slot { display: contents; }
.et__name-text {
    min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.et__name-text:hover { text-decoration: underline; }
.et__name-text:focus-visible, .et__gap:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
/* Out of the flow while unseen, so the name has the whole column. */
.et__add-task { position: absolute; flex: none; margin-left: auto; opacity: 0; pointer-events: none; }
.et__row:hover .et__add-task, .et__row:focus-within .et__add-task { position: relative; opacity: 1; pointer-events: auto; }
.et__gap {
    position: absolute; top: 1px; left: 1px; z-index: 5;
    display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px; padding: 0;
    border: 1px solid var(--border); border-radius: 50%; background: var(--surface); color: var(--ink-2); cursor: pointer; opacity: 0;
}
.et__gap:hover, .et__gap:focus-visible { opacity: 1; color: var(--brand); border-color: var(--brand); }
.et__row:hover .et__gap { opacity: .6; }
.et__create { position: sticky; left: 0; z-index: 4; display: flex; align-items: center; min-height: 40px; padding: 4px 12px; border-bottom: 1px solid var(--hairline); }
.et__add-input { width: 100%; max-width: 360px; }
.et__row--add .et__name { padding: 4px 12px; }
.et__dates { flex: none; margin-left: auto; color: var(--ink-2); font: var(--text-small); }
.et__dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--epic-color, var(--agent)); }
.et__bar {
    position: absolute;
    top: -10px;
    height: 20px;
    min-width: 8px;
    border-radius: 6px;
}
.et__bar.is-editable { cursor: grab; touch-action: pan-y; user-select: none; }
.et__bar.is-dragging { z-index: 2; cursor: grabbing; }
.et__bar:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
.et__shape {
    display: block;
    height: 100%;
    overflow: hidden;
    border-radius: inherit;
    background: color-mix(in srgb, var(--epic-color, var(--agent)) 28%, var(--surface));
}
.et__end { position: absolute; top: 0; bottom: 0; width: 10px; cursor: ew-resize; }
.et__end--start { left: -8px; }
.et__end--due { right: -8px; }
.et__end::after { content: ''; position: absolute; top: 4px; bottom: 4px; width: 2px; border-radius: 1px; background: var(--ink-2); opacity: 0; }
.et__end--start::after { right: 4px; }
.et__end--due::after { left: 4px; }
.et__bar:hover .et__end::after, .et__bar.is-dragging .et__end::after { opacity: 1; }
.et__fill { display: block; height: 100%; background: var(--epic-color, var(--agent)); }
.et__tray { flex: none; width: 240px; overflow: auto; border-left: 1px solid var(--hairline); background: var(--surface); }
.et__tray-title { margin: 0; padding: 10px 12px; border-bottom: 1px solid var(--hairline); }
.et__tray-list { margin: 0; padding: 0; list-style: none; }
.et__tray-item { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 8px 4px 12px; border-bottom: 1px solid var(--hairline); }
.et__tray-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--ink); }

@container epic-timeline (max-width: 699px) {
    .et__body { flex-direction: column; overflow: auto; }
    .et__main { flex: none; overflow: visible; overflow-x: auto; }
    .et__chart { --et-label: 120px; }
    .et__add-task span { display: none; }
    .et__tray { width: auto; border-left: 0; border-top: 1px solid var(--hairline); }
}
</style>
