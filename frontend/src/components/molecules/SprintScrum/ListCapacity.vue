<template>
    <SprintCapacityChip
        v-if="shown"
        :sprint="liveSprint"
        :tasks="tasks"
        :can-set-dates="canSetDates"
        @open="$emit('run', 'capacity')"
        @set-dates="$emit('run', 'sprint-settings')"
    />
</template>

<script setup>
import { computed, defineEmits, defineProps } from 'vue';
import { useStore } from 'vuex';
import { useCustomComposable } from '@/composable';
import { listMenuRights, sprintState } from '@/views/Projects/composables/listMenu';
import SprintCapacityChip from './SprintCapacityChip.vue';

defineOptions({ name: 'ListCapacity' });

const props = defineProps({
    project: { type: Object, default: null },
    sprint: { type: Object, default: null },
    archivedView: { type: Boolean, default: false },
});
/* run(id): the entry of the list's shared menu to open. */
defineEmits(['run']);

const { getters } = useStore();
const { checkPermission } = useCustomComposable();
const check = (key) => checkPermission(key, props.project?.isGlobalPermission);

const sprintId = computed(() => String(props.sprint?.id || props.sprint?._id || ''));
const liveSprint = computed(() => (getters['projectData/sprints']?.[props.project?._id] || [])
    .find((item) => String(item._id || item.id) === sprintId.value) || props.sprint);
const tasks = computed(() => getters['projectData/tasks']?.[props.project?._id]?.[sprintId.value]?.tasks || []);
const shown = computed(() => Boolean(sprintId.value)
    && ['planned', 'active', 'overdue'].includes(sprintState(liveSprint.value))
    && !liveSprint.value.isBacklog && !props.archivedView && Number(liveSprint.value.deletedStatusKey || 0) === 0
    && Boolean(getters['settings/selectedCompany']?.planFeature?.timeEstimateProjectApp)
    && check('task.task_list') === true);
const canSetDates = computed(() => listMenuRights({ project: props.project, list: liveSprint.value, check, archivedView: props.archivedView }).scrum);
</script>
