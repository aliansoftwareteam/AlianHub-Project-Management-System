<template>
    <section v-if="completed.length" class="bcs">
        <button type="button" class="bcs__fold" :aria-expanded="String(unfolded)" @click="unfolded = !unfolded">
            <ShellIcon :name="unfolded ? 'chevronDown' : 'chevronRight'" :size="14" />
            {{ $t('Backlog.completed_sprints') }}
            <span class="ah-muted">{{ completed.length }}</span>
            <span v-if="allLeft" class="bcs__left">{{ $t('Backlog.left_open', { count: allLeft }, allLeft) }}</span>
        </button>
        <ul v-if="unfolded" class="bcs__rows">
            <li v-for="sprint in completed" :key="sprint.id" class="bcs__row">
                <router-link class="bcs__name" :to="pageOf(sprint)">{{ sprint.name }}</router-link>
                <span class="bcs__about">
                    <SprintStateChip :sprint="sprint" />
                    <span v-if="sprint.closeReport?.done" class="ah-small">{{ $t('Backlog.completed_done', { count: sprint.closeReport.done.tasks }, sprint.closeReport.done.tasks) }} · {{ $t('Backlog.total_points', { count: sprint.closeReport.done.points }, sprint.closeReport.done.points) }}</span>
                    <span v-if="sprint.left" class="bcs__left">{{ $t('Backlog.left_open', { count: sprint.left.tasks }, sprint.left.tasks) }}</span>
                    <button v-if="sprint.left && canMove" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="busy" @click="emit('bring-back', sprint.left.taskIds)">{{ $t('Backlog.left_open_move') }}</button>
                </span>
                <ListMenu :project="projectData" :sprint="sprint" />
            </li>
        </ul>
    </section>
</template>

<script setup>
/**
 * The completed sprints of the project, newest first, each a link to its own page with its tasks.
 *
 * Props
 *   projectData   Object    the project in view
 *   leftOpen      Array     { sprintId, tasks, taskIds } of the completed sprints that hold open tasks
 *   canMove       Boolean   whether those tasks may be moved to the backlog here
 *   busy          Boolean   a move is on its way
 *
 * Emits
 *   bring-back(taskIds)   move these open tasks to the backlog
 */
import { computed, inject, ref } from 'vue';
import { useStore } from 'vuex';
import { isOwnerOrAdmin } from '@/utils/roles';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import ListMenu from '@/components/molecules/ListMenu/ListMenu.vue';
import SprintStateChip from '@/components/molecules/SprintScrum/SprintStateChip.vue';
import { treeRoute } from '@/components/molecules/ProjectTree/projectTreeModel';
import { isCompletedSprint } from '@/views/Projects/composables/taskDepth';

const DELETED = 1;

const props = defineProps({
    projectData: { type: Object, required: true },
    leftOpen: { type: Array, default: () => [] },
    canMove: { type: Boolean, default: false },
    busy: { type: Boolean, default: false },
});
const emit = defineEmits(['bring-back']);

const { getters } = useStore();
const companyId = inject('$companyId', ref(''));
const userId = inject('$userId', ref(''));

const unfolded = ref(false);
const maySee = (list) => !list.private || isOwnerOrAdmin(getters['settings/companyUserDetail']?.roleType) || (list.AssigneeUserId || []).includes(userId.value);
const endOf = (list) => new Date(list.closeReport?.at || list.endDate || 0).getTime();
const completed = computed(() => ((getters['projectData/sprints'] || {})[props.projectData._id] || [])
    .filter((list) => list.isScrum === true && isCompletedSprint(list) && Number(list.deletedStatusKey) !== DELETED && maySee(list))
    .map((list) => ({ ...list, id: String(list._id || list.id), left: props.leftOpen.find(({ sprintId }) => sprintId === String(list._id || list.id)) }))
    .sort((a, b) => endOf(b) - endOf(a)));
const allLeft = computed(() => completed.value.reduce((sum, { left }) => sum + (left?.tasks || 0), 0));

const pageOf = (sprint) => ({ ...treeRoute('sprint', { cid: companyId.value, projectId: props.projectData._id, folderId: sprint.folderId ? String(sprint.folderId) : '', id: sprint.id }), query: { tab: 'ProjectListView' } });
</script>

<style scoped>
.bcs { flex: none; }
.bcs__fold { display: inline-flex; align-items: center; gap: 6px; min-height: var(--hit-min); padding: 0; border: 0; background: none; color: var(--ink); font: var(--text-body); font-weight: var(--fw-title); cursor: pointer; }
.bcs__fold:focus-visible, .bcs__name:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.bcs__rows { margin: 6px 0 0; padding: 0; list-style: none; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); }
.bcs__row { display: flex; align-items: center; gap: 10px; padding: 8px 12px; }
.bcs__row + .bcs__row { border-top: 1px solid var(--hairline); }
.bcs__name { flex: 1 1 40%; min-width: 0; color: var(--ink); font-weight: var(--fw-title); overflow-wrap: anywhere; }
.bcs__name:hover { color: var(--brand); }
.bcs__about { flex: 0 1 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px 10px; }
.bcs__left { color: var(--warn-ink); font: var(--text-small); }
.bcs__about :deep(.ssc) { margin-inline-start: 0; }
.bcs__about :deep(.ssc__range) { display: inline; }
</style>
