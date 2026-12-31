<template>
    <div v-if="shown" class="bcc">
        <SprintCapacityChip :sprint="sprint" :tasks="page.items" :can-set-dates="canSetDates" @open="reviewing = true" @set-dates="$emit('set-dates')" />
        <SprintCapacityPanel v-if="reviewing" :project="project" :sprint="sprint" @close="close" />
    </div>
</template>

<script setup>
import { computed, defineAsyncComponent, defineEmits, defineProps, ref } from 'vue';
import { useStore } from 'vuex';
import SprintCapacityChip from '@/components/molecules/SprintScrum/SprintCapacityChip.vue';

const SprintCapacityPanel = defineAsyncComponent(() => import('@/components/molecules/SprintScrum/SprintCapacityPanel.vue'));

defineOptions({ name: 'CardCapacity' });

const props = defineProps({
    project: { type: Object, required: true },
    sprint: { type: Object, required: true },
    page: { type: Object, required: true },
    canSetDates: { type: Boolean, default: false },
});
const emit = defineEmits(['set-dates', 'reviewed']);

const { getters } = useStore();
const reviewing = ref(false);
/* The summary reads again when its tasks change, so it waits for the first ones rather than reading twice. */
const shown = computed(() => Boolean(getters['settings/selectedCompany']?.planFeature?.timeEstimateProjectApp) && Boolean(props.page.loaded || props.page.failed));

function close() {
    reviewing.value = false;
    emit('reviewed');
}
</script>

<style scoped>
.bcc { display: flex; }
.bcc :deep(.scc__load) { display: inline; }
</style>
