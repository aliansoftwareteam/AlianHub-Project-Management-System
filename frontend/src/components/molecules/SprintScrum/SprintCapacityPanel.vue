<template>
    <Teleport to="body">
        <div class="scp__scrim" @click.self="$emit('close')">
            <section ref="panel" class="scp" role="dialog" aria-modal="true" tabindex="-1" :aria-label="title">
                <header class="scp__head">
                    <h3 class="ah-h3 scp__title">{{ title }}</h3>
                    <button type="button" class="scp__close" :aria-label="$t('Scrum.capacity_close')" :title="$t('Scrum.capacity_close')" @click="$emit('close')">
                        <ShellIcon name="x" :size="15" />
                    </button>
                </header>

                <div class="scp__body">
                    <p v-if="loading" class="ah-small">{{ $t('Scrum.loading') }}</p>
                    <div v-else-if="!capacity" class="scp__failed">
                        <p class="ah-small">{{ $t('Scrum.capacity_failed') }}</p>
                        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="read">{{ $t('Scrum.capacity_retry') }}</button>
                    </div>
                    <p v-else-if="capacity.reason === 'no_dates'" class="ah-small">{{ $t('Scrum.capacity_set_dates') }}</p>
                    <template v-else>
                        <div v-if="capacity.team" class="scp__row scp__team" data-test="capacity-team">
                            <span class="scp__name">{{ $t('Scrum.capacity_team') }}</span>
                            <span class="scp__load">{{ loadLabel($t, capacity.team) }}</span>
                            <span class="scp__result" :class="`is-${isOver(capacity.team) ? 'over' : capacity.team.status}`">{{ resultLabel($t, capacity.team) }}</span>
                        </div>

                        <p v-if="!capacity.people.length" class="ah-small scp__none">{{ $t(capacity.team ? 'Scrum.capacity_no_people' : 'Scrum.capacity_no_own_work') }}</p>
                        <ul v-else class="scp__people">
                            <li v-for="person in capacity.people" :key="person.userId" class="scp__person" data-test="capacity-person">
                                <button
                                    type="button"
                                    class="scp__toggle"
                                    :aria-expanded="String(opened === person.userId)"
                                    :aria-controls="`scp-tasks-${person.userId}`"
                                    @click="opened = opened === person.userId ? '' : person.userId"
                                >
                                    <span class="scp__row">
                                        <UserProfile decorative :data="{ title: nameOf(person), image: person.avatar }" width="24px" :showDot="false" :isBorder="false" thumbnail="30x30" />
                                        <span class="scp__name">{{ nameOf(person) }}</span>
                                        <span class="scp__load">{{ loadLabel($t, person) }}</span>
                                        <span class="scp__result" :class="`is-${person.status}`">{{ personResult(person) }}</span>
                                    </span>
                                    <span class="scp__bar" aria-hidden="true"><span class="scp__fill" :class="`is-${person.status}`" :style="{ width: `${fillOf(person)}%` }"></span></span>
                                    <span class="ah-small scp__detail">{{ detailOf(person) }}</span>
                                </button>
                                <div v-if="opened === person.userId" :id="`scp-tasks-${person.userId}`" class="scp__tasks">
                                    <p v-if="!person.tasks.length" class="ah-small">{{ $t('Scrum.capacity_no_tasks') }}</p>
                                    <button v-for="task in person.tasks" :key="task._id" type="button" class="scp__task" data-test="capacity-task" @click="show(task)">
                                        <span class="ah-mono scp__key">{{ task.TaskKey }}</span>
                                        <span class="scp__task-name" :class="{ 'is-done': task.done }">{{ task.TaskName }}</span>
                                        <span v-if="task.done" class="ah-small">{{ $t('Scrum.completed') }}</span>
                                        <span class="ah-mono">{{ task.unestimated ? $t('Scrum.capacity_no_estimate') : formatMinutes(task.minutes) }}</span>
                                    </button>
                                </div>
                            </li>
                        </ul>

                        <p v-if="capacity.team" class="ah-small scp__rest" data-test="capacity-rest">
                            <span>{{ $t('Scrum.capacity_unassigned', { hours: formatMinutes(capacity.unassignedMinutes) }) }}</span>
                            <span v-if="capacity.withoutEstimate">{{ $t('Scrum.capacity_without_estimate', { count: capacity.withoutEstimate }, capacity.withoutEstimate) }}</span>
                        </p>
                        <p class="ah-small scp__help">{{ $t('Scrum.capacity_help') }}</p>
                    </template>
                </div>
            </section>
        </div>
    </Teleport>
</template>

<script setup>
import { computed, defineEmits, defineProps, inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatMinutes } from '@/composable/useResourceWorkload';
import { useFocusTrap } from '@/composable/useFocusTrap';
import { useDialogEscape } from '@/composable/useDialogEscape';
import { isOver, loadLabel, readCapacity, resultLabel } from '@/views/Projects/composables/sprintCapacity';
import { openTask } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import UserProfile from '@/components/atom/UserProfile/UserProfile.vue';

defineOptions({ name: 'SprintCapacityPanel' });

const props = defineProps({
    project: { type: Object, required: true },
    sprint: { type: Object, required: true },
});
const emit = defineEmits(['close']);

const { t } = useI18n();
const companyId = inject('$companyId', null);

const panel = ref(null);
const capacity = ref(null);
const loading = ref(true);
const opened = ref('');
const sprintId = computed(() => String(props.sprint.id || props.sprint._id || ''));
const title = computed(() => t('Scrum.capacity_title', { sprint: props.sprint.name || '' }));

useFocusTrap(panel, ref(true));
useDialogEscape(ref(true), () => emit('close'));

async function read() {
    loading.value = !capacity.value;
    try {
        capacity.value = await readCapacity(sprintId.value);
    } catch (error) {
        capacity.value = null;
    }
    loading.value = false;
}
onMounted(read);
watch(() => [props.sprint.startDate, props.sprint.endDate], read);

const nameOf = (person) => person.name || t('Scrum.capacity_unknown_person');
const fillOf = (person) => {
    if (person.overMinutes > 0) return 100;
    return person.availableMinutes ? Math.round((person.assignedMinutes / person.availableMinutes) * 100) : 0;
};
const personResult = (person) => {
    const result = resultLabel(t, person);
    return person.status === 'full' ? t('Scrum.capacity_full', { result }) : result;
};
const detailOf = (person) => {
    if (person.hasLeft) return t('Scrum.capacity_left');
    const days = person.unavailableDays;
    const away = days > 0 && t(person.isTimeOff ? 'Scrum.capacity_days_off' : 'Scrum.capacity_days_unavailable', { count: days }, days === 1 ? 1 : 2);
    return [away, t('Scrum.capacity_hours_a_day', { hours: person.hoursPerDay })].filter(Boolean).join(' · ');
};

function show(task) {
    emit('close');
    openTask({
        companyId: companyId?.value ?? companyId,
        projectId: props.project._id,
        sprintId: sprintId.value,
        folderId: props.sprint.folderId || '',
        taskId: task._id,
    });
}
</script>

<style scoped>
.scp__scrim { position: fixed; inset: 0; z-index: 1000; display: flex; justify-content: flex-end; background: var(--scrim); font-family: var(--font-ui); }
.scp { width: 460px; max-width: 100%; height: 100%; display: flex; flex-direction: column; background: var(--surface); color: var(--ink); box-shadow: var(--shadow-modal); }
.scp:focus { outline: none; }
.scp__head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: var(--sp-4); padding: var(--sp-7) var(--sp-8); border-bottom: 1px solid var(--hairline); }
.scp__title { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.scp__close { flex: none; display: inline-flex; padding: var(--sp-3); border: 0; border-radius: var(--r-chip); background: none; color: var(--ink-2); cursor: pointer; }
.scp__close:hover { color: var(--ink); background: var(--surface-hover); }
.scp__close:focus-visible, .scp__toggle:focus-visible, .scp__task:focus-visible { outline: none; box-shadow: var(--focus); }
.scp__body { flex: 1; min-height: 0; overflow-y: auto; padding: var(--sp-7) var(--sp-8); font-size: var(--fs-md); }
.scp__failed { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-4); }
.scp__row { display: flex; align-items: center; gap: var(--sp-4); width: 100%; }
.scp__team { padding-bottom: var(--sp-6); border-bottom: 1px solid var(--hairline); }
.scp__name { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scp__load { flex: none; color: var(--ink-2); }
.scp__result { flex: none; min-width: 84px; text-align: end; font-weight: 500; }
.scp__result.is-over { color: var(--danger-ink); }
.scp__result.is-full { color: var(--warn-ink); }
.scp__result.is-free { color: var(--ok-ink); }
.scp__people { list-style: none; margin: 0; padding: 0; }
.scp__person { border-bottom: 1px solid var(--hairline); padding: var(--sp-3) 0; }
.scp__toggle { display: flex; flex-direction: column; gap: var(--sp-3); width: 100%; padding: var(--sp-4); border: 0; border-radius: var(--r-input); background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.scp__toggle:hover, .scp__task:hover { background: var(--surface-hover); }
.scp__bar { display: block; width: 100%; height: 5px; border-radius: var(--r-sm); background: var(--track); overflow: hidden; }
.scp__fill { display: block; height: 100%; background: var(--ok); }
.scp__fill.is-full { background: var(--warn); }
.scp__fill.is-over { background: var(--danger); }
.scp__detail { color: var(--ink-2); }
.scp__tasks { padding: 0 var(--sp-4) var(--sp-4); }
.scp__task { display: flex; align-items: center; gap: var(--sp-4); width: 100%; min-height: var(--row-h); padding: var(--sp-2) var(--sp-3); border: 0; border-radius: var(--r-input); background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.scp__key { flex: none; color: var(--ink-2); }
.scp__task-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scp__task-name.is-done { text-decoration: line-through; color: var(--ink-2); }
.scp__none { margin: var(--sp-6) 0; }
.scp__rest { display: flex; flex-wrap: wrap; gap: var(--sp-2) var(--sp-6); margin: var(--sp-6) 0 0; }
.scp__help { margin: var(--sp-6) 0 0; color: var(--ink-2); }
@media (max-width: 575px) {
    .scp { width: 100%; }
    .scp__row { flex-wrap: wrap; }
    .scp__name { flex-basis: calc(100% - 48px); }
    .scp__team .scp__name { flex-basis: 100%; }
    .scp__result { margin-inline-start: auto; }
}
</style>
