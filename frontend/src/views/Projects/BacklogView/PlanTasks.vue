<template>
    <div class="pk">
        <p v-if="page.failed && !page.items.length" class="pk__note ah-small" role="alert">
            {{ $t('Backlog.tasks_failed') }}
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="$emit('retry')">{{ $t('Backlog.try_again') }}</button>
        </p>
        <p v-else-if="!page.loaded" class="pk__note ah-small" role="status">{{ $t('Backlog.loading') }}</p>
        <template v-else>
            <div class="pk__drop">
                <p v-if="!page.items.length" class="pk__note pk__note--empty ah-small">{{ empty }}</p>
                <Draggable
                    tag="ul"
                    class="pk__rows"
                    :class="{ 'is-empty': !page.items.length }"
                    :modelValue="page.items"
                    item-key="_id"
                    group="plan"
                    :sort="canOrder"
                    :disabled="!canMove"
                    filter=".is-locked, input"
                    :preventOnFilter="false"
                    :delay="250"
                    :delayOnTouchOnly="true"
                    :forceFallback="true"
                    :fallbackOnBody="true"
                    :fallbackTolerance="4"
                    :emptyInsertThreshold="24"
                    @start="onStart"
                    @end="$emit('drag', false)"
                    @change="onDrop"
                >
                    <template #item="{ element: task }">
                        <PlanRow
                            :task="task"
                            :projectData="projectData"
                            :epic="epicOf(task)"
                            :canTick="canMove"
                            :ticked="ticked.has(task._id)"
                            :carried="ticked.has(task._id) ? ticked.list.value.length : 1"
                            :can="task.archived ? {} : can"
                            @points="$emit('points', { task, value: $event })"
                            @status="$emit('status', { task, value: $event })"
                            @assignee="$emit('assignee', { task, value: $event })"
                            @tick="ticked.toggle(task._id, sectionId, $event)"
                            @open="$emit('open', task)"
                        >
                            <template v-if="canMove && !task.archived" #actions>
                                <TaskMenuPopup :items="places(sectionId)" :label="$t('Backlog.move_task', { name: task.TaskName })" trigger-class="pk__move" @choose="$emit('choose', { taskId: task._id, place: $event })">
                                    <ShellIcon name="swapHoriz" :size="14" />
                                </TaskMenuPopup>
                            </template>
                        </PlanRow>
                    </template>
                </Draggable>
            </div>
            <p v-if="page.failed" class="pk__note ah-small" role="alert">
                {{ $t('Backlog.tasks_failed') }}
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="$emit('retry')">{{ $t('Backlog.try_again') }}</button>
            </p>
            <button v-if="page.hasMore" type="button" class="ah-btn ah-btn--ghost ah-btn--sm pk__more" :disabled="page.loading" @click="$emit('more')">
                {{ $t('Backlog.show_more', { shown: page.items.length, total: page.total }) }}
            </button>
        </template>
    </div>
</template>

<script setup>
import Draggable from 'vuedraggable';
import { useProjectEpics } from '@/components/molecules/Epics/projectEpics';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import TaskMenuPopup from '@/views/Projects/components/taskMenu/TaskMenuPopup.vue';
import PlanRow from './PlanRow.vue';

defineOptions({ name: 'PlanTasks' });

const props = defineProps({
    sectionId: { type: String, required: true },
    page: { type: Object, required: true },
    projectData: { type: Object, required: true },
    empty: { type: String, default: '' },
    canMove: { type: Boolean, default: false },
    canOrder: { type: Boolean, default: false },
    /** What may be changed in a row; see PlanRow. */
    can: { type: Object, default: () => ({}) },
    /** The "Move to…" entries for a task of this section. */
    places: { type: Function, default: () => [] },
    ticked: { type: Object, required: true },
});
const emit = defineEmits(['open', 'more', 'retry', 'drag', 'drop', 'choose', 'points', 'status', 'assignee']);

const POINTER_FROM_EDGE = 16;
const CARRIED_HEIGHT = 36;
/* A drop goes by the pointer. The library carries the whole row, so held by its middle it lay over an epic the pointer had
 * not reached: the card is made small in PlanRow and brought to the pointer here. */
function onStart({ item, originalEvent }) {
    emit('drag', true);
    const at = originalEvent?.touches?.[0] || originalEvent;
    const card = document.querySelector('.pr.sortable-fallback');
    if (!card || !Number.isFinite(at?.clientX)) return;
    const row = item.getBoundingClientRect();
    card.style.marginLeft = `${Math.max(0, at.clientX - row.left - POINTER_FROM_EDGE)}px`;
    card.style.marginTop = `${at.clientY - row.top - CARRIED_HEIGHT / 2}px`;
}

/* A drag that crosses sections is told to the one it lands in; the one it leaves hears "removed", which needs nothing. */
function onDrop({ added, moved }) {
    const change = added || moved;
    if (change) emit('drop', { taskId: change.element._id, index: change.newIndex });
}

const epics = useProjectEpics(() => props.page.items.some((task) => task.epicId));
const epicOf = (task) => (task.epicId ? epics.byId.value.get(task.epicId) || null : null);
</script>

<style scoped>
.pk { container: plan-section / inline-size; }
.pk__drop { position: relative; }
.pk__rows { margin: 0; padding: 0; }
.pk__rows.is-empty { min-height: 48px; }
.pk__note--empty { position: absolute; inset: 0; pointer-events: none; }
.pk__drop:has(.sortable-ghost) { box-shadow: inset 0 0 0 2px var(--brand-ring); }
.pk__drop:has(.sortable-ghost) .pk__note--empty { visibility: hidden; }
.pk :deep(.pk__move) { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; min-height: 26px; padding: 0; border: 0; border-radius: var(--r-sm, 4px); background: none; color: var(--ink-2); cursor: pointer; }
.pk :deep(.pk__move:hover), .pk :deep(.pk__move[aria-expanded="true"]) { background: var(--fill); color: var(--ink); }
.pk :deep(.pk__move:focus-visible) { outline: none; box-shadow: var(--focus); }
.pk__note { margin: 0; padding: 14px 12px; }
.pk__more { margin: 6px 10px; }
</style>
