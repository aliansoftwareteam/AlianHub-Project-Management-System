<template>
    <div class="pk">
        <p v-if="page.failed && !page.items.length" class="pk__note ah-small" role="alert">
            {{ $t('Backlog.tasks_failed') }}
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="$emit('retry')">{{ $t('Backlog.try_again') }}</button>
        </p>
        <p v-else-if="!page.loaded" class="pk__note ah-small" role="status">{{ $t('Backlog.loading') }}</p>
        <template v-else>
            <p v-if="!page.items.length" class="pk__note ah-small">{{ empty }}</p>
            <ul class="pk__rows">
                <PlanRow
                    v-for="task in page.items"
                    :key="task._id"
                    :task="task"
                    :projectData="projectData"
                    :epic="epicOf(task)"
                    :canTick="canTick"
                    :ticked="ticked.has(task._id)"
                    @tick="ticked.toggle(task._id, sectionId, $event)"
                    @open="$emit('open', task)"
                />
            </ul>
            <button v-if="page.hasMore" type="button" class="ah-btn ah-btn--ghost ah-btn--sm pk__more" :disabled="page.loading" @click="$emit('more')">
                {{ $t('Backlog.show_more', { shown: page.items.length, total: page.total }) }}
            </button>
        </template>
    </div>
</template>

<script setup>
import { useProjectEpics } from '@/components/molecules/Epics/projectEpics';
import PlanRow from './PlanRow.vue';

defineOptions({ name: 'PlanTasks' });

const props = defineProps({
    sectionId: { type: String, required: true },
    page: { type: Object, required: true },
    projectData: { type: Object, required: true },
    empty: { type: String, default: '' },
    canTick: { type: Boolean, default: false },
    ticked: { type: Object, required: true },
});
defineEmits(['open', 'more', 'retry']);

const epics = useProjectEpics(() => props.page.items.some((task) => task.epicId));
const epicOf = (task) => (task.epicId ? epics.byId.value.get(task.epicId) || null : null);
</script>

<style scoped>
.pk { container: plan-section / inline-size; }
.pk__rows { margin: 0; padding: 0; }
.pk__note { margin: 0; padding: 14px 12px; }
.pk__more { margin: 6px 10px; }
</style>
