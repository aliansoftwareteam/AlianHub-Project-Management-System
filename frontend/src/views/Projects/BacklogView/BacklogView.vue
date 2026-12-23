<template>
    <div class="ah-page bv">
        <p v-if="failed && !plan" class="bv__note" role="alert">
            {{ $t('Backlog.load_failed') }}
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="load">{{ $t('Backlog.try_again') }}</button>
        </p>
        <p v-else-if="!plan" class="bv__note ah-muted" role="status">{{ $t('Backlog.loading') }}</p>
        <p v-else-if="!plan.canListTasks" class="bv__note ah-muted">{{ $t('Backlog.no_access') }}</p>
        <div v-else class="bv__panes">
            <section class="bv__pane bv__pane--backlog" :aria-label="$t('Backlog.backlog')">
                <header class="bv__head">
                    <div class="bv__title">
                        <h2 class="ah-h3">{{ source && !source.isBacklog ? source.name : $t('Backlog.backlog') }}</h2>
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
                        <PlanTasks v-bind="tasksOf(source)" :empty="$t(filtered ? 'Backlog.nothing_matches' : 'Backlog.empty')" v-on="tasksEvents(source)" />
                        <p v-if="source.totals?.done && !filtered" class="ah-small bv__hidden">{{ $t('Backlog.finished_hidden', { count: source.totals.done }, source.totals.done) }}</p>
                    </template>
                </div>
            </section>

            <section class="bv__pane bv__pane--sprints" :aria-label="$t('Backlog.sprints')">
                <header class="bv__head bv__head--sprints"><h2 class="ah-h3">{{ $t('Backlog.sprints') }}</h2></header>
                <div class="bv__body bv__body--cards">
                    <div v-if="!sprints.length" class="bv__blank">
                        <p class="bv__blank-title">{{ $t('Backlog.no_sprints') }}</p>
                        <p class="ah-small">{{ $t('Backlog.no_sprints_hint') }}</p>
                    </div>
                    <article v-for="sprint in sprints" :key="sprint._id" class="bv__card" :data-section="sprint._id" :aria-label="sprint.name">
                        <header class="bv__card-head">
                            <div class="bv__card-top">
                                <button type="button" class="bv__fold" :aria-expanded="String(!folded.has(sprint._id))" @click="fold(sprint._id)">
                                    <ShellIcon :name="folded.has(sprint._id) ? 'chevronRight' : 'chevronDown'" :size="14" />
                                    <span class="bv__card-name">{{ sprint.name }}</span>
                                </button>
                                <SprintStateChip :sprint="chipOf(sprint)" />
                            </div>
                            <p v-if="sprint.goal" class="ah-small bv__goal">{{ sprint.goal }}</p>
                            <PlanTotals :totals="sprint.totals" sprint />
                        </header>
                        <PlanTasks v-if="!folded.has(sprint._id)" v-bind="tasksOf(sprint)" :empty="$t('Backlog.sprint_empty')" v-on="tasksEvents(sprint)" />
                    </article>
                </div>
            </section>
        </div>
    </div>
</template>

<script setup>
import { computed, inject, ref } from 'vue';
import { useStore } from 'vuex';
import { useCustomComposable } from '@/composable';
import { SEARCH_TEXT_MAX } from '@/utils/searchText';
import { useProjectEpics } from '@/components/molecules/Epics/projectEpics';
import { openTask } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import SprintStateChip from '@/components/molecules/SprintScrum/SprintStateChip.vue';
import { useEpicPeople } from '../EpicsView/epicPeople';
import PlanTasks from './PlanTasks.vue';
import PlanTotals from './PlanTotals.vue';
import { useBacklogPlan } from './useBacklogPlan';
import { useTicked } from './useTicked';

defineOptions({ name: 'BacklogView' });

const props = defineProps({
    projectData: { type: Object, required: true },
});

const NONE = 'none';

const { getters } = useStore();
const { checkPermission } = useCustomComposable();
const companyId = inject('$companyId', ref(''));

const open = computed(() => props.projectData.status !== 'close');
const can = (key) => open.value && checkPermission(key, props.projectData.isGlobalPermission) === true;
const canMove = computed(() => can('task.task_move') || can('task.task_status'));

const { plan, failed, pageOf, filters, filtered, sources, source, sprints, load, loadTasks, chooseSource, clearFilters } = useBacklogPlan(
    () => String(props.projectData._id || ''),
    () => can('project.project_sprint_create'),
);
const ticked = useTicked((sectionId) => pageOf(sectionId).items);

const epics = useProjectEpics();
const { candidates } = useEpicPeople(() => props.projectData);
const priorities = computed(() => getters['settings/companyPriority'] || []);

const folded = ref(new Set());
const fold = (id) => {
    const next = new Set(folded.value);
    if (!next.delete(id)) next.add(id);
    folded.value = next;
};

const chipOf = (sprint) => ({ ...sprint, isScrum: true, state: sprint.state === 'overdue' ? 'active' : sprint.state });

const tasksOf = (section) => ({ sectionId: section._id, page: pageOf(section._id), projectData: props.projectData, canTick: canMove.value, ticked });
const tasksEvents = (section) => ({
    open: (task) => openTask({ companyId: companyId.value, projectId: task.ProjectID, sprintId: task.sprintId, folderId: task.folderId, taskId: task._id }),
    more: () => loadTasks(section._id, { more: true }),
    retry: () => loadTasks(section._id),
});
</script>

<style scoped>
.bv { height: 100%; min-height: 0; background: var(--canvas); color: var(--ink); font: var(--text-small); }
.bv__note { display: flex; align-items: center; gap: 10px; margin: 0; padding: 16px; }
.bv__panes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; height: 100%; min-height: 0; padding: 12px; }
.bv__pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
.bv__pane--sprints { border: 0; background: none; border-radius: 0; }
.bv__head { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--hairline); }
.bv__head--sprints { flex-direction: row; align-items: center; justify-content: space-between; padding: 0 0 8px; border-bottom: 0; }
.bv__title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.bv__title .ah-h3, .bv__head--sprints .ah-h3 { margin: 0; }
.bv__source { margin-inline-start: auto; }
.bv__filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.bv__search { flex: 1 1 160px; min-width: 0; }
.ah-input.bv__pick { width: auto; max-width: 160px; }
.bv__body { flex: 1; min-height: 0; overflow-y: auto; }
.bv__body--cards { display: flex; flex-direction: column; gap: 10px; }
.bv__card { flex: none; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
.bv__card-head { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-bottom: 1px solid var(--hairline); background: var(--surface-2); }
.bv__card-top { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.bv__fold { display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 0; border: 0; background: none; color: var(--ink); font: var(--text-body); font-weight: var(--fw-title); text-align: start; cursor: pointer; }
.bv__fold:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.bv__card-name { overflow-wrap: anywhere; }
.bv__goal { margin: 0; overflow-wrap: anywhere; }
.bv__blank { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 32px 16px; text-align: center; }
.bv__blank p { margin: 0; }
.bv__blank-title { font: var(--text-body); font-weight: var(--fw-title); color: var(--ink); }
.bv__hidden { margin: 0; padding: 10px 12px; }

@media (max-width: 767px) {
    .bv { height: auto; overflow: visible; }
    .bv__panes { grid-template-columns: minmax(0, 1fr); height: auto; padding: 8px; }
    .bv__pane { overflow: visible; }
    .bv__pane--sprints { order: -1; }
    .bv__body { overflow: visible; }
    .bv__source { margin-inline-start: 0; }
}
</style>
