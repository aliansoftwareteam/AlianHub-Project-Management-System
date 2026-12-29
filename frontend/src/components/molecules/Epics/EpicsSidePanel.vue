<template>
    <div v-if="phone" class="esp-backdrop" aria-hidden="true" @click="$emit('close')"></div>
    <aside
        ref="panelEl"
        class="esp"
        :class="{ 'esp--sheet': phone }"
        :style="phone ? null : { top: `${top}px` }"
        :aria-label="$t('Epics.panel_title')"
        @keydown.esc="$emit('close')"
    >
        <svg class="esp__defs" aria-hidden="true">
            <symbol id="esp-dots" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="12" cy="19" r="1.4" /></symbol>
        </svg>
        <div class="esp__head">
            <h3 class="esp__title ah-label">{{ $t('Epics.panel_title') }}</h3>
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm esp__close" :aria-label="$t('Epics.panel_close')" :title="$t('Epics.panel_close')" @click="$emit('close')">
                <ShellIcon name="x" :size="13" />
            </button>
        </div>

        <form v-if="canCreate" class="esp__create" @submit.prevent="createEpic">
            <input
                v-model="newName"
                type="text"
                maxlength="120"
                class="ah-input esp__input"
                data-panel-create
                :disabled="creating"
                :placeholder="$t('Epics.panel_new_epic')"
                :aria-label="$t('Epics.panel_new_epic')"
            />
        </form>
        <input
            v-if="showsSearch(live)"
            v-model="search"
            type="search"
            class="ah-input esp__input esp__search"
            data-panel-search
            :placeholder="$t('Epics.search')"
            :aria-label="$t('Epics.search')"
        />

        <ul class="esp__list ah-scroll" role="list" v-on="listDrop">
            <li>
                <button type="button" class="esp__entry" :class="{ 'is-chosen': !chosen }" :aria-pressed="!chosen" data-panel-all @click="pick('')">
                    <span class="esp__name">{{ $t('Epics.panel_all_tasks') }}</span>
                </button>
            </li>
            <li
                v-for="epic in drawn"
                :key="epic._id"
                class="esp__item"
                :class="{ 'is-over': overId === String(epic._id) }"
                :data-panel-epic="epic._id"
            >
                <button
                    type="button"
                    class="esp__entry"
                    :class="{ 'is-chosen': chosen === String(epic._id) }"
                    :aria-pressed="chosen === String(epic._id)"
                    @click="choose(String(epic._id))"
                >
                    <span class="esp__dot" :style="dotOf(epic)" aria-hidden="true"></span>
                    <span class="esp__text">
                        <span class="esp__name" :title="epic.name">{{ epic.name }}</span>
                        <span class="esp__meta">
                            <span>{{ statusText(epic.status) }}</span>
                            <span class="esp__count">{{ epic.completedCount || 0 }}/{{ epic.taskCount || 0 }}</span>
                        </span>
                        <span class="esp__bar" aria-hidden="true"><span class="esp__fill" :style="{ width: `${progressOf(epic)}%`, ...dotOf(epic) }"></span></span>
                    </span>
                </button>
                <DropDown v-if="menuFor === String(epic._id)" ref="menu" mode="menu" themed :title="$t('Epics.panel_actions_of', { name: epic.name })" class="esp__more">
                    <template #button="{ triggerAttrs }">
                        <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm esp__more-btn" :aria-label="$t('Epics.panel_actions_of', { name: epic.name })" :data-panel-menu="epic._id" v-bind="triggerAttrs">
                            <ShellIcon name="dots" :size="13" />
                        </button>
                    </template>
                    <template #options>
                        <DropDownOption v-if="canCreate" data-action="task" @click="addTask(epic)">{{ $t('Epics.panel_create_task') }}</DropDownOption>
                        <DropDownOption v-if="canCreate && epic.status !== 'done'" data-action="done" @click="markDone(epic)">{{ $t('Epics.panel_mark_done') }}</DropDownOption>
                        <DropDownOption data-action="open" @click="openEpicsTab(String(epic._id))">{{ $t('Epics.panel_open') }}</DropDownOption>
                        <DropDownOption v-if="canCreate" data-action="edit" @click="openEpicsTab(String(epic._id), { edit: true })">{{ $t('Epics.edit') }}</DropDownOption>
                    </template>
                </DropDown>
                <span v-else class="esp__more">
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm esp__more-btn" aria-haspopup="menu" :aria-label="$t('Epics.panel_actions_of', { name: epic.name })" :data-panel-menu="epic._id" @click="openMenu(epic)">
                        <svg width="13" height="13" aria-hidden="true"><use href="#esp-dots" /></svg>
                    </button>
                </span>
            </li>
            <li
                class="esp__item"
                :class="{ 'is-over': overId === NO_EPIC }"
                data-panel-epic="none"
            >
                <button type="button" class="esp__entry" :class="{ 'is-chosen': chosen === NO_EPIC }" :aria-pressed="chosen === NO_EPIC" @click="choose(NO_EPIC)">
                    <span class="esp__dot esp__dot--none" aria-hidden="true"></span>
                    <span class="esp__name">{{ $t('Epics.no_epic') }}</span>
                    <span v-if="noEpicCount !== null" class="esp__count esp__count--none" data-no-epic-count>{{ noEpicCount }}</span>
                </button>
            </li>
        </ul>
        <p v-if="canCreate && !phone" class="esp__hint ah-muted">{{ $t('Epics.panel_drop_hint') }}</p>
    </aside>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';
import { useCustomComposable } from '@/composable';
import { useTaskSelection } from '@/composable/useTaskSelection.js';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import DropDown from '@/components/molecules/DropDown/DropDown.vue';
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue';
import { NAV_ATTR } from '@/components/organisms/TaskDetailOverlay/taskNavigation';
import { openQuickCreate } from '@/components/organisms/QuickCreateTask/quickCreateTask';
import { useProjectEpics } from './projectEpics';
import { assignRefusal, assignTaskToEpic, assignTasksToEpic } from './epicAssign';
import { NO_EPIC, droppedTaskIds, homeOf, returnHome, searchEpics, showsSearch } from './epicsPanel';

defineOptions({ name: 'EpicsSidePanel' });

const props = defineProps({
    projectData: { type: Object, required: true },
    chosen: { type: String, default: '' },
    phone: { type: Boolean, default: false },
    /** The ticked tasks, for a view that keeps its own selection; the List's and Board's otherwise. */
    tickedIds: { type: Array, default: null },
});
const emit = defineEmits(['choose', 'close', 'assigned']);

const TOAST = { position: 'top-right' };
const { t } = useI18n();
const toast = useToast();
const { checkPermission } = useCustomComposable();
const selection = useTaskSelection();
const userId = inject('$userId');
const openEpicsTab = inject('openEpicsTab', () => {});
const { live, noEpicCount } = useProjectEpics();

/* One menu at a time: a DropDown on each of up to 200 rows cost most of the panel's render (12.1), so a row draws a
 * plain button and gets its menu only when that button is pressed. */
const menuFor = ref('');
const menu = ref(null);
async function openMenu(epic) {
    menuFor.value = String(epic._id);
    // Opened within this click, the menu takes it for a click outside and shuts: the button that was pressed is gone.
    await new Promise((resolve) => { setTimeout(resolve); });
    const held = Array.isArray(menu.value) ? menu.value[0] : menu.value;
    held?.open();
}

const panelEl = ref(null);
const top = ref(0);
const search = ref('');
const newName = ref('');
const creating = ref(false);
const overId = ref('');
let draggedTaskId = '';
let draggedHome = null;
let byLibrary = false;

const projectId = computed(() => String(props.projectData?._id || ''));
const canCreate = computed(() => checkPermission('task.task_create', props.projectData?.isGlobalPermission) === true);
const shown = computed(() => searchEpics(live.value, showsSearch(live.value) ? search.value : ''));
watch(projectId, () => {
    search.value = '';
    newName.value = '';
});

/* At 200 epics every row at once took several frames (12.1: under 16 ms), so the panel draws what fills it first and
 * the rest a batch a frame; every row is in the page soon after, for the keyboard and for drops. */
const FIRST_ROWS = 10;
const ROWS_PER_FRAME = 25;
const rowsDrawn = ref(FIRST_ROWS);
const drawn = computed(() => (shown.value.length > rowsDrawn.value ? shown.value.slice(0, rowsDrawn.value) : shown.value));
let growing = 0;
function growRows() {
    growing = 0;
    if (rowsDrawn.value >= shown.value.length) return;
    rowsDrawn.value += ROWS_PER_FRAME;
    growing = requestAnimationFrame(growRows);
}
watch(() => shown.value.length, (length) => {
    if (!growing && rowsDrawn.value < length && typeof requestAnimationFrame === 'function') growing = requestAnimationFrame(growRows);
}, { immediate: true });

const statusLabels = computed(() => Object.fromEntries(['open', 'in_progress', 'done', 'cancelled'].map((key) => [key, t(`Epics.status_${key}`)])));
const statusText = (status) => statusLabels.value[status || 'open'] || t(`Epics.status_${status}`);

const dotOf = (epic) => (epic.color ? { '--epic-color': epic.color } : null);
const progressOf = (epic) => (epic.taskCount ? Math.round(((epic.completedCount || 0) / epic.taskCount) * 100) : 0);
const failed = (response, key) => toast.error(response?.data?.statusText || t(key), TOAST);

// The sheet covers the view on a phone, so it gets out of the way of what was chosen.
const pick = (value) => {
    emit('choose', value);
    if (props.phone) emit('close');
};
const choose = (value) => pick(props.chosen === value ? '' : value);

function createEpic() {
    const name = newName.value.trim();
    if (!name || creating.value) return;
    creating.value = true;
    apiRequest('post', '/api/v2/epics', { name, projectId: projectId.value, priority: 'medium', ownerUserId: userId?.value || undefined })
        .then((response) => {
            if (response?.data?.status) newName.value = '';
            else failed(response, 'Epics.save_failed');
        })
        .catch((error) => failed(error?.response, 'Epics.save_failed'))
        .finally(() => { creating.value = false; });
}

const addTask = (epic) => openQuickCreate({ projectId: projectId.value, epicId: String(epic._id) });

function markDone(epic) {
    apiRequest('put', `/api/v2/epics/${epic._id}`, { status: 'done' })
        .then((response) => { if (!response?.data?.status) failed(response, 'Epics.save_failed'); })
        .catch((error) => failed(error?.response, 'Epics.save_failed'));
}

/* List rows and Board cards are dragged by their own libraries; the panel only listens for where a drag started. */
function onDragStart(event) {
    const from = event.target?.closest?.(`[${NAV_ATTR}]`) || event.target?.querySelector?.(`[${NAV_ATTR}]`);
    draggedTaskId = from ? String(from.getAttribute(NAV_ATTR) || '') : '';
    draggedHome = draggedTaskId ? homeOf(event.target) : null;
}
const forgetDrag = () => {
    draggedTaskId = '';
    draggedHome = null;
    byLibrary = false;
    overId.value = '';
};
// On window, after the library's own document listener, which may put the item in an empty group that reaches behind the panel.
function keepHome(event) {
    if (draggedHome && panelEl.value?.contains(event.target)) returnHome(draggedHome);
}

async function dropOn(target) {
    const ids = droppedTaskIds(draggedTaskId, props.tickedIds || selection.selectedTaskIds.value);
    forgetDrag();
    if (!ids.length) return;
    const epicId = target === NO_EPIC ? null : target;
    try {
        if (ids.length > 1) {
            const { changed = 0 } = await assignTasksToEpic(ids, epicId) || {};
            toast.success(t('Epics.bulk_set_done', { n: changed }, changed), TOAST);
            if (!props.tickedIds) selection.clear();
        } else {
            await assignTaskToEpic(ids[0], epicId);
        }
        emit('assigned', { ids, epicId });
    } catch (error) {
        toast.error(assignRefusal(error) || t('Epics.save_failed'), TOAST);
    }
}

const rowTarget = (event) => {
    const id = event.target?.closest?.('[data-panel-epic]')?.getAttribute('data-panel-epic') || '';
    return id === 'none' ? NO_EPIC : id;
};
const listDrop = computed(() => (canCreate.value ? {
    dragover: (event) => {
        const target = rowTarget(event);
        if (!draggedTaskId || !target) {
            overId.value = '';
            return;
        }
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        overId.value = target;
    },
    dragleave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) overId.value = '';
    },
    drop: (event) => {
        const target = rowTarget(event);
        if (!draggedTaskId || !target) return;
        event.preventDefault();
        dropOn(target);
    },
} : {}));

/* A finger sends no drag events, nor does a mouse on the planning screen: the library moves the card itself, and says
 * only when it starts and ends. */
function onLibraryStart(event) {
    if (draggedTaskId || !event.item) return;
    onDragStart({ target: event.item });
    byLibrary = Boolean(draggedTaskId);
}
function onPointerMove(event) {
    if (!byLibrary) return;
    const { clientX, clientY } = event.touches ? event.touches[0] : event;
    const target = document.elementFromPoint(clientX, clientY);
    keepHome({ target });
    overId.value = canCreate.value ? rowTarget({ target }) : '';
}
function onLibraryEnd() {
    if (!byLibrary) return;
    if (overId.value) dropOn(overId.value);
    else forgetDrag();
}

/* The panel sits beside the view, from the view's own top, so toolbars above keep their full width.
 * Measured from the ResizeObserver, whose first call comes after the browser's own layout and before paint:
 * reading offsetTop on mount instead laid out the whole page on the click, most of the panel's opening time. */
function place() {
    const view = panelEl.value?.parentElement?.querySelector(':scope > .epics-panel-view');
    const at = view ? view.offsetTop : 0;
    if (top.value !== at) top.value = at;
}

/* The toolbars above the view can come, grow or go after the panel opened, and the page body around them keeps its size. */
let sizes = null;
let siblings = null;
function followLayout() {
    const body = panelEl.value?.parentElement;
    if (typeof ResizeObserver !== 'function' || !body) { place(); return; }
    sizes = new ResizeObserver(place);
    const watchAll = () => {
        sizes.disconnect();
        [body, ...body.children].forEach((element) => { if (element !== panelEl.value) sizes.observe(element); });
    };
    siblings = new MutationObserver(watchAll);
    siblings.observe(body, { childList: true });
    watchAll();
}

onMounted(() => {
    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('dragend', forgetDrag, true);
    window.addEventListener('dragover', keepHome);
    document.addEventListener('start', onLibraryStart);
    document.addEventListener('end', onLibraryEnd);
    window.addEventListener('touchmove', onPointerMove, { passive: true });
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('touchcancel', forgetDrag, true);
    followLayout();
});
onBeforeUnmount(() => {
    if (growing) cancelAnimationFrame(growing);
    document.removeEventListener('dragstart', onDragStart, true);
    document.removeEventListener('dragend', forgetDrag, true);
    window.removeEventListener('dragover', keepHome);
    document.removeEventListener('start', onLibraryStart);
    document.removeEventListener('end', onLibraryEnd);
    window.removeEventListener('touchmove', onPointerMove);
    window.removeEventListener('mousemove', onPointerMove);
    window.removeEventListener('touchcancel', forgetDrag, true);
    sizes?.disconnect();
    siblings?.disconnect();
});

defineExpose({ dropOn, onDragStart });
</script>

<style scoped>
.esp {
    --esp-w: 280px;
    position: absolute; right: 0; bottom: 0; z-index: 5;
    display: flex; flex-direction: column; gap: 8px; width: var(--esp-w); box-sizing: border-box; padding: 10px 0 8px;
    border-left: 1px solid var(--hairline); background: var(--surface); color: var(--ink); font: var(--text-body);
}
.esp--sheet {
    position: fixed; left: 0; right: 0; top: auto; bottom: 0; z-index: 1001; width: auto; max-height: 70dvh;
    border-left: 0; border-top: 1px solid var(--hairline); border-radius: var(--r-modal, 16px) var(--r-modal, 16px) 0 0; box-shadow: var(--shadow-modal);
    padding-bottom: calc(8px + env(safe-area-inset-bottom));
}
.esp-backdrop { position: fixed; inset: 0; z-index: 1000; background: var(--scrim); }
.esp__head { display: flex; align-items: center; justify-content: space-between; padding: 0 8px 0 12px; }
.esp__title { margin: 0; }
.esp__create, .esp__search { margin: 0 12px; }
.esp__input { width: 100%; box-sizing: border-box; }
.esp__search { width: auto; }
.esp__list { flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 0 6px; list-style: none; }
.esp__item { display: flex; align-items: center; gap: 2px; border-radius: 8px; }
.esp__item.is-over { outline: 2px dashed var(--brand); outline-offset: -2px; background: var(--brand-tint); }
.esp__entry {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 6px 8px;
    border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.esp__entry:hover { background: var(--surface-hover); }
.esp__entry.is-chosen { background: var(--brand-tint); color: var(--brand); }
.esp__entry:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
.esp__dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--epic-color, var(--agent)); }
.esp__dot--none { background: none; border: 1px dashed var(--ink-3); }
.esp__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.esp__name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.esp__defs { position: absolute; width: 0; height: 0; overflow: hidden; }
.esp__count--none { margin-left: auto; color: var(--ink-2); font: var(--text-small); }
.esp__meta { display: flex; justify-content: space-between; gap: 6px; color: var(--ink-2); font: var(--text-small); }
.esp__bar { display: block; height: 3px; border-radius: 2px; background: var(--fill); overflow: hidden; }
.esp__fill { display: block; height: 100%; background: var(--epic-color, var(--agent)); }
.esp__more-btn { opacity: .6; }
.esp__item:hover .esp__more-btn, .esp__more-btn:focus-visible { opacity: 1; }
.esp__hint { margin: 0 12px; font: var(--text-small); }
</style>
