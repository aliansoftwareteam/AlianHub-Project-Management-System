<template>
    <div class="ah-page bv">
        <p v-if="failed && !plan" class="bv__note" role="alert">
            {{ $t('Backlog.load_failed') }}
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="load">{{ $t('Backlog.try_again') }}</button>
        </p>
        <p v-else-if="!plan" class="bv__note ah-muted" role="status">{{ $t('Backlog.loading') }}</p>
        <p v-else-if="!plan.canListTasks" class="bv__note ah-muted">{{ $t('Backlog.no_access') }}</p>
        <template v-else>
            <div class="bv__panes" :class="{ 'has-epics': epicsShown && !epicsAsSheet }">
                <div v-if="epicsShown" class="bv__epics">
                    <EpicsSidePanel :projectData="projectData" :chosen="filters.epic" :phone="epicsAsSheet" :tickedIds="ticked.list.value" @choose="filters.epic = $event" @close="toggleEpics" @assigned="epicAssigned" />
                </div>
                <section class="bv__pane bv__pane--backlog" :aria-label="$t('Backlog.backlog')">
                    <header class="bv__head">
                        <div class="bv__title">
                            <h2 class="ah-h3">{{ source && !source.isBacklog ? source.name : $t('Backlog.backlog') }}</h2>
                            <button ref="epicsButton" type="button" class="ah-btn ah-btn--secondary ah-btn--sm bv__epics-toggle" :aria-pressed="String(epicsShown)" :title="$t('Epics.panel_toggle_hint')" @click="toggleEpics"><ShellIcon name="layers" :size="14" />{{ $t('Epics.panel_title') }}</button>
                            <select v-if="plan.sources.length" class="ah-input bv__pick bv__source" :value="source?._id || ''" :aria-label="$t('Backlog.source')" @change="chooseSource($event.target.value)">
                                <option v-if="!source" value="" disabled>{{ $t('Backlog.choose_source') }}</option>
                                <option v-for="section in sources" :key="section._id" :value="section._id">{{ section.isBacklog ? $t('Backlog.backlog') : section.name }}</option>
                            </select>
                        </div>
                        <PlanTotals v-if="source" :totals="source.totals" />
                        <div v-if="source" class="bv__filters">
                            <input v-model="filters.search" type="search" class="ah-input bv__search" :maxlength="SEARCH_TEXT_MAX" :placeholder="$t('Backlog.search')" :aria-label="$t('Backlog.search')" />
                            <select v-model="filters.assignee" class="ah-input bv__pick" :aria-label="$t('Backlog.filter_assignee')">
                                <option value="">{{ $t('Backlog.all_assignees') }}</option>
                                <option :value="NONE">{{ $t('Backlog.unassigned') }}</option>
                                <option v-for="person in candidates" :key="person.id" :value="person.id">{{ person.name }}</option>
                            </select>
                            <select v-if="epics.live.value.length" v-model="filters.epic" class="ah-input bv__pick" :aria-label="$t('Backlog.filter_epic')">
                                <option value="">{{ $t('Backlog.all_epics') }}</option>
                                <option :value="NONE">{{ $t('Epics.no_epic') }}</option>
                                <option v-for="epic in epics.live.value" :key="epic._id" :value="String(epic._id)">{{ epic.name }}</option>
                            </select>
                            <select v-model="filters.priority" class="ah-input bv__pick" :aria-label="$t('Backlog.filter_priority')">
                                <option value="">{{ $t('Backlog.all_priorities') }}</option>
                                <option v-for="priority in priorities" :key="priority.value" :value="priority.value">{{ priority.name }}</option>
                            </select>
                            <select v-model="filters.type" class="ah-input bv__pick" :aria-label="$t('Backlog.filter_type')">
                                <option value="">{{ $t('Backlog.all_types') }}</option>
                                <option v-for="type in projectData.taskTypeCounts || []" :key="type.key" :value="String(type.key)">{{ type.name }}</option>
                            </select>
                            <button v-if="filtered" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="clearFilters">{{ $t('Backlog.clear_filters') }}</button>
                        </div>
                    </header>
                    <div class="bv__body">
                        <div v-if="!source" class="bv__blank">
                            <p class="bv__blank-title">{{ $t('Backlog.not_set_up') }}</p>
                            <p class="ah-small">{{ $t('Backlog.who_sets_up') }}</p>
                        </div>
                        <template v-else>
                            <p v-if="filtered && canRank" class="ah-small bv__order-off">{{ $t('Backlog.order_off') }}</p>
                            <PlanTasks v-bind="tasksOf(source)" :empty="$t(filtered ? 'Backlog.nothing_matches' : 'Backlog.empty')" v-on="tasksEvents(source)" />
                            <PlanAdd v-if="canAdd" :place="nameOf(source)" :types="projectData.taskTypeCounts" :add="(name, type) => addTask(source, name, type)" />
                            <p v-if="source.totals?.done && !filtered" class="ah-small bv__hidden">{{ $t('Backlog.finished_hidden', { count: source.totals.done }, source.totals.done) }}</p>
                        </template>
                    </div>
                </section>

                <section class="bv__pane bv__pane--sprints" :aria-label="$t('Backlog.sprints')">
                    <header class="bv__head bv__head--sprints"><h2 class="ah-h3">{{ $t('Backlog.sprints') }}</h2>
                        <button v-if="canPlan && !adding" type="button" class="ah-btn ah-btn--secondary ah-btn--sm bv__new" @click="adding = true">{{ $t('Backlog.new_sprint') }}</button>
                    </header>
                    <div class="bv__body bv__body--cards">
                        <NewSprintForm v-if="adding" :companyId="companyId" :projectId="projectId()" :suggestion="plan.suggestedNext" @close="adding = false" @made="sprintMade" @half="halfMade" />
                        <div v-if="!sprints.length && !adding" class="bv__blank">
                            <p class="bv__blank-title">{{ $t('Backlog.no_sprints') }}</p>
                            <p class="ah-small">{{ $t(canPlan ? 'Backlog.no_sprints_hint' : 'Backlog.no_sprints_viewer') }}</p>
                        </div>
                        <article v-for="sprint in sprints" :key="sprint._id" class="bv__card" :data-section="sprint._id" :aria-label="sprint.name">
                            <header class="bv__card-head">
                                <div class="bv__card-top">
                                    <div class="bv__card-what">
                                        <button type="button" class="bv__fold" :aria-expanded="String(!folded.has(sprint._id))" @click="fold(sprint._id)">
                                            <ShellIcon :name="folded.has(sprint._id) ? 'chevronRight' : 'chevronDown'" :size="14" />
                                            <span class="bv__card-name">{{ sprint.name }}</span>
                                        </button>
                                        <SprintStateChip :sprint="chipOf(sprint)" />
                                    </div>
                                    <button v-if="canPlan" type="button" class="ah-btn ah-btn--sm bv__run" :class="isRunning(sprint) ? 'ah-btn--primary' : 'ah-btn--secondary'" :disabled="starting === sprint._id" @click="runSprint(sprint)">{{ $t(isRunning(sprint) ? 'Scrum.complete_sprint' : 'Scrum.start_sprint') }}</button>
                                    <ListMenu v-if="open" :ref="(menu) => menus.set(sprint._id, menu)" :project="projectData" :sprint="listOf(sprint)" />
                                </div>
                                <CardCapacity :project="projectData" :sprint="sprint" :page="pageOf(sprint._id)" :can-set-dates="canPlan" @set-dates="settingUp = listOf(sprint)" @reviewed="live.markStale([sprint._id])" />
                                <p v-if="sprint.goal" class="ah-small bv__goal">{{ sprint.goal }}</p>
                                <PlanTotals :totals="sprint.totals" :pace="plan.pace ?? null" sprint />
                            </header>
                            <PlanTasks v-if="!folded.has(sprint._id)" v-bind="tasksOf(sprint)" :empty="$t(filteredIn(sprint._id) ? 'Backlog.nothing_matches' : canMove ? 'Backlog.sprint_drop_here' : 'Backlog.sprint_empty')" v-on="tasksEvents(sprint)" />
                            <PlanAdd v-if="canAdd && !folded.has(sprint._id)" :place="sprint.name" :types="projectData.taskTypeCounts" :add="(name, type) => addTask(sprint, name, type)" />
                        </article>
                        <CompletedSprints :projectData="projectData" :leftOpen="plan.leftOpen" :canMove="canMove && Boolean(plan.backlog)" :busy="busy" @bring-back="(taskIds) => bringBack(taskIds, plan.backlog)" />
                    </div>
                </section>
            </div>
            <div v-if="ticked.list.value.length" class="bv__picked" role="region" :aria-label="$t('Backlog.selection')">
                <span>{{ $t('Backlog.selected', { count: ticked.list.value.length }, ticked.list.value.length) }}</span>
                <TaskMenuPopup :items="places('')" :label="$t('Backlog.move_selected')" trigger-class="ah-btn ah-btn--secondary ah-btn--sm" @choose="movePicked">{{ $t('Backlog.move_to') }}</TaskMenuPopup>
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="ticked.clear()">{{ $t('Backlog.clear_selection') }}</button>
            </div>
        </template>
        <SprintSetupModal v-if="settingUp" :sprint="settingUp" @close="settingUp = null" @saved="(saved) => sprintChanged(store, saved)" />
        <p class="ah-sr-only" aria-live="polite">{{ said }}</p>
    </div>
</template>

<script setup>
import { computed, defineAsyncComponent, inject, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTextToast } from '@/composable/useTextToast';
import { useStore } from 'vuex';
import { useCustomComposable, useGetterFunctions } from '@/composable';
import { SEARCH_TEXT_MAX } from '@/utils/searchText';
import { useProjectEpics } from '@/components/molecules/Epics/projectEpics';
import { openTask } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import ListMenu from '@/components/molecules/ListMenu/ListMenu.vue';
import SprintStateChip from '@/components/molecules/SprintScrum/SprintStateChip.vue';
import TaskMenuPopup from '@/views/Projects/components/taskMenu/TaskMenuPopup.vue';
import { useEpicPeople } from '../EpicsView/epicPeople';
import { sprintChanged } from '../sprintActions';
import { permittedAssignees, sprintOf } from '@/utils/assigneeOptions';
import { projectHasApp, rowEditRights, writesSelection } from '../ListView/listRowEdit';
import CompletedSprints from './CompletedSprints.vue';
import NewSprintForm from './NewSprintForm.vue';
import PlanAdd from './PlanAdd.vue';
import PlanTasks from './PlanTasks.vue';
import PlanTotals from './PlanTotals.vue';
import CardCapacity from './CardCapacity.vue';
import { useBacklogPlan } from './useBacklogPlan';
import { usePlanEdits } from './usePlanEdits';
import { usePlanLive } from './usePlanLive';
import { usePlanMoves } from './usePlanMoves';
import { useTicked } from './useTicked';
import { anchorAt, isRunning } from './planMath';

const EpicsSidePanel = defineAsyncComponent(() => import(/* webpackChunkName: "epics-panel" */ '@/components/molecules/Epics/EpicsSidePanel.vue'));
const SprintSetupModal = defineAsyncComponent(() => import('@/components/molecules/SprintScrum/SprintSetupModal.vue'));

defineOptions({ name: 'BacklogView' });

const props = defineProps({
    projectData: { type: Object, required: true },
});

const NONE = 'none';

const TO_TOP = 'top';
const TO_BOTTOM = 'bottom';

const store = useStore();
const { getters } = store;
const { checkPermission } = useCustomComposable();
const { getUser } = useGetterFunctions();
const { t } = useI18n();
const toast = useTextToast();
const companyId = inject('$companyId', ref(''));
const userId = inject('$userId', ref(''));

const open = computed(() => props.projectData.status !== 'close');
const can = (key) => open.value && checkPermission(key, props.projectData.isGlobalPermission) === true;
const canPlan = computed(() => can('project.project_sprint_create'));
const canAdd = computed(() => can('task.task_create'));
const canSize = computed(() => open.value && writesSelection(checkPermission('task.task_estimated_hours', props.projectData.isGlobalPermission)));
const canRank = computed(() => can('task.task_move'));
const rowRights = computed(() => {
    const { status, assignee } = rowEditRights((key) => can(key));
    return { size: canSize.value, status, assignee, multiple: projectHasApp(props.projectData, 'MultipleAssignees'), people: assigneesOf };
});
const canMove = computed(() => canRank.value || can('task.task_status'));

const projectId = () => String(props.projectData._id || '');
const board = useBacklogPlan(
    projectId,
    () => canPlan.value,
);
const { plan, failed, pageOf, filters, filtered, filteredIn, sources, source, sprints, shown, load, loadTasks, chooseSource, clearFilters } = board;
const ticked = useTicked((sectionId) => pageOf(sectionId).items);

const epics = useProjectEpics();
const { candidates, personOf } = useEpicPeople(() => props.projectData);
const priorities = computed(() => getters['settings/companyPriority'] || []);

const folded = ref(new Set());
const fold = (id) => {
    const next = new Set(folded.value);
    if (!next.delete(id)) next.add(id);
    folded.value = next;
};

/* A list made a moment ago is on this screen before the project knows it. */
function assigneesOf(task) {
    const section = shown.value.find(({ _id }) => _id === task.sprintId);
    const sprint = sprintOf(props.projectData, { ...task, folderObjId: task.folderId }) || (section && !section.private ? section : null);
    return permittedAssignees({ task: { ...task, isParentTask: true }, sprint, project: props.projectData, companyUsers: (getters['settings/companyUsers'] || []).map((user) => user.userId) });
}

const SHEET_BELOW = 1024;
const clientWidth = inject('$clientWidth', ref(window.innerWidth));
const epicsAsSheet = computed(() => clientWidth.value < SHEET_BELOW);
const shownHere = ref(false);
/* The panel is open or closed for the project, on the List and the Board as here. */
const epicsPanel = inject('epicsPanel', { open: shownHere, toggle: () => { shownHere.value = !shownHere.value; } });
const epicsShown = computed(() => epicsPanel.open.value);
const epicsButton = ref(null);
function toggleEpics() {
    epicsPanel.toggle();
    if (!epicsShown.value) epicsButton.value?.focus();
}

const nameOf = (section) => (section.isBacklog ? t('Backlog.backlog') : section.name);
const userData = () => {
    const me = getUser(userId.value);
    return { id: me?.id || String(userId.value || ''), Employee_Name: me?.Employee_Name || '', companyOwnerId: getters['settings/companyOwnerDetail']?.userId || '' };
};

let live = null;
const planned = { ...board, markStale: (ids) => live.markStale(ids) };
const dragging = ref(false);
const saving = ref(0);
const { move, bringBack, busy, said, say, holding, folderNameOf } = usePlanMoves({
    board: planned,
    dragging,
    project: () => props.projectData,
    mayRank: () => canRank.value,
    userData,
    nameOf,
    t,
    toast,
});
live = usePlanLive({ projectId, sectionIds: () => shown.value.map((section) => section._id), holding, busy: () => busy.value || dragging.value || saving.value > 0, failing: () => failed.value || shown.value.some((section) => pageOf(section._id).failed), refresh: board.refresh });

watch(() => source.value?._id, (now, before) => { if (before) ticked.clear(); });

const openRow = (task) => openTask({ companyId: companyId.value, projectId: task.ProjectID, sprintId: task.sprintId, folderId: task.folderId, taskId: task._id });
const { addTask, setPoints, setStatus, setAssignee, show } = usePlanEdits({ board: planned, saving, project: () => props.projectData, userData, nameOfPerson: (id) => personOf(id)?.name || '', folderNameOf, openRow, t, toast });

function epicAssigned({ ids, epicId }) {
    ticked.clear();
    ids.forEach((id) => show(id, { epicId: epicId || '' }));
    live.markStale(shown.value.map((section) => section._id));
}

/* A task that was finished leaves the backlog, and the focus with it. */
async function changeStatus(section, { task, value }) {
    const index = pageOf(section._id).items.findIndex((item) => item._id === task._id);
    const done = setStatus(task, value);
    await nextTick();
    const { items } = pageOf(section._id);
    if (!items.some((item) => item._id === task._id)) document.querySelector(`[data-task="${items[Math.min(index, items.length - 1)]?._id}"] .pr__name`)?.focus();
    await done;
}

const menus = new Map();
const starting = ref('');
async function runSprint(sprint) {
    const menu = menus.get(sprint._id);
    if (isRunning(sprint)) {
        menu?.run('complete-sprint');
        return;
    }
    starting.value = sprint._id;
    if (await menu?.run('start-sprint')) await board.refresh([sprint._id]);
    starting.value = '';
}

const adding = ref(false);
const settingUp = ref(null);
watch(projectId, () => {
    adding.value = false;
    settingUp.value = null;
    folded.value = new Set();
});
const listOf = (section) => ({ ...section, id: section._id, isScrum: true, projectId: projectId(), deletedStatusKey: 0 });

async function sprintMade(sprint) {
    adding.value = false;
    say(t('Backlog.sprint_made', { name: sprint.name }));
    if (!(await board.refresh([sprint._id]))) live.markStale([sprint._id]);
}

function halfMade({ list, message }) {
    adding.value = false;
    toast.error([t('Backlog.sprint_half_made', { name: list.name }), message].filter(Boolean).join(' '), { position: 'top-right' });
    settingUp.value = list;
}

/* What the menu, the tree or another person did to a list of this project reaches the store first. */
const listsNow = () => ((getters['projectData/sprints'] || {})[projectId()] || [])
    .map((list) => [list._id || list.id, list.name, list.isScrum, list.state, list.goal, list.startDate, list.endDate, list.deletedStatusKey, list.folderId].join('|')).sort().join();
watch(listsNow, (now, before) => { if (before) live.markStale(shown.value.map((section) => section._id)); });

/* The row in the hand is out of Vue's reach until it is dropped, so nothing is redrawn under it. */
function drag(on) {
    dragging.value = on;
    if (on) live.markStale(board.interrupt());
}

const ordersIn = (sectionId) => canRank.value && !filteredIn(sectionId);

/* Every ticked row goes along with a ticked one, in the order they are on the screen. */
const carriedWith = (taskId) => {
    if (!ticked.has(taskId)) return [taskId];
    const onScreen = shown.value.flatMap((section) => pageOf(section._id).items).map((task) => task._id).filter(ticked.has);
    return [...new Set([...onScreen, ...ticked.list.value])];
};
const hiddenAmong = (ids) => ticked.tasks().filter((task) => ids.includes(task._id) && !holding(task._id));

function drop(sectionId, { taskId, index }) {
    const ids = carriedWith(taskId);
    const page = pageOf(sectionId);
    const items = page.items.filter((task) => task._id !== taskId);
    const hidden = hiddenAmong(ids);
    ticked.clear();
    move(ids, sectionId, ordersIn(sectionId) ? anchorAt(items, ids, index, page) : {}, hidden);
}

const places = (fromId) => [
    ...(fromId && ordersIn(fromId) ? [{ id: TO_TOP, label: t('Backlog.to_top') }, { id: TO_BOTTOM, label: t('Backlog.to_bottom') }] : []),
    ...shown.value.filter((section) => section._id !== fromId).map((section, index) => ({ id: section._id, label: nameOf(section), separated: Boolean(fromId) && ordersIn(fromId) && index === 0 })),
];

const focusMoved = (taskId) => nextTick(() => document.querySelector(`[data-task="${taskId}"] .pk__move`)?.focus());

async function choose(fromId, { taskId, place }) {
    if (place !== TO_TOP && place !== TO_BOTTOM) {
        const ids = carriedWith(taskId);
        const hidden = hiddenAmong(ids);
        ticked.clear();
        const done = move(ids, place, {}, hidden);
        focusMoved(taskId);
        await done;
        return;
    }
    const { items } = pageOf(fromId);
    const done = move([taskId], fromId, place === TO_TOP ? anchorAt(items, [taskId], 0) : {});
    focusMoved(taskId);
    say(t(place === TO_TOP ? 'Backlog.moved_to_top' : 'Backlog.moved_to_bottom', { name: nameOf(shown.value.find((section) => section._id === fromId)) }));
    await done;
}

function movePicked(sectionId) {
    const [first] = ticked.list.value;
    if (first) choose('', { taskId: first, place: sectionId });
}

const chipOf = (sprint) => ({ ...sprint, isScrum: true, state: sprint.state === 'overdue' ? 'active' : sprint.state });

const tasksOf = (section) => ({ sectionId: section._id, page: pageOf(section._id), projectData: props.projectData, canMove: canMove.value, canOrder: ordersIn(section._id), can: rowRights.value, places, ticked });
const tasksEvents = (section) => ({
    open: openRow,
    more: () => loadTasks(section._id, { more: true }),
    retry: () => loadTasks(section._id),
    drag,
    drop: (change) => drop(section._id, change),
    choose: (choice) => choose(section._id, choice),
    points: ({ task, value }) => setPoints(task, value),
    status: (change) => changeStatus(section, change),
    assignee: ({ task, value }) => setAssignee(task, value),
});
</script>

<style scoped>
:global(.list-view-body:has(> .bv)) { display: flex; flex-direction: column; }
.bv { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; background: var(--canvas); color: var(--ink); font: var(--text-small); }
.bv__note { display: flex; align-items: center; gap: 10px; margin: 0; padding: 16px; }
.bv__panes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; flex: 1; min-height: 0; padding: 12px; }
.bv__panes.has-epics { grid-template-columns: 220px minmax(0, 1fr) minmax(0, 1fr); }
.bv__epics { display: flex; min-width: 0; min-height: 0; }
.bv__epics :deep(.esp:not(.esp--sheet)) { position: static; width: 100%; border: 1px solid var(--hairline); border-radius: var(--r-card); overflow: hidden; }
.bv__epics-toggle { gap: 6px; }
.bv__epics-toggle[aria-pressed="true"] { border-color: var(--brand); color: var(--brand); background: var(--brand-tint); }
.bv__run { flex: none; }
.bv__picked { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--hairline); background: var(--brand-tint); }
.bv__order-off { margin: 0; padding: 8px 12px; border-bottom: 1px solid var(--hairline); }
.bv__pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
.bv__pane--sprints { border: 0; background: none; border-radius: 0; }
.bv__head { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--hairline); }
.bv__head--sprints { flex-direction: row; align-items: center; justify-content: space-between; min-height: 34px; padding: 0 0 8px; border-bottom: 0; }
.bv__title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.bv__title .ah-h3, .bv__head--sprints .ah-h3 { margin: 0; }
.bv__source { margin-inline-start: auto; }
.bv__filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.bv__search { flex: 2 1 160px; min-width: 0; }
.ah-input.bv__pick { width: auto; max-width: 160px; }
.bv__filters .ah-input.bv__pick { flex: 1 1 116px; min-width: 0; max-width: none; }
.bv__body { flex: 1; min-height: 0; overflow-y: auto; }
.bv__body--cards { display: flex; flex-direction: column; gap: 10px; }
.bv__card { flex: none; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
.bv__card-head { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-bottom: 1px solid var(--hairline); background: var(--surface-2); }
.bv__card-top { display: flex; align-items: flex-start; gap: 6px; }
.bv__card-what { display: flex; flex: 1; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; min-height: var(--hit-min); }
.bv__card-top :deep(.ssc) { margin-inline-start: 0; }
.bv__card-top :deep(.ssc__range), .bv__card-top :deep(.ssc__days) { display: inline; }
.bv__fold { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 0; border: 0; background: none; color: var(--ink); font: var(--text-body); font-weight: var(--fw-title); text-align: start; cursor: pointer; }
.bv__fold:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.bv__fold svg { flex: none; }
.bv__card-name { overflow-wrap: anywhere; }
.bv__goal { margin: 0; overflow-wrap: anywhere; }
.bv__blank { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 32px 16px; text-align: center; }
.bv__blank p { margin: 0; }
.bv__blank-title { font: var(--text-body); font-weight: var(--fw-title); color: var(--ink); }
.bv__hidden { margin: 0; padding: 10px 12px; }

@media (max-width: 767px) {
    :global(.list-view-body:has(> .bv)) { display: block; }
    .bv { overflow: visible; }
    .bv__picked { position: sticky; bottom: 0; z-index: 2; }
    .bv__panes { grid-template-columns: minmax(0, 1fr); height: auto; padding: 8px; }
    .bv__pane { overflow: visible; }
    .bv__pane--sprints { order: -1; }
    .bv__body { overflow: visible; }
}
</style>
