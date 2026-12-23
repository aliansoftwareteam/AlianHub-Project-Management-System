<template>
    <button
        v-if="needsDates && canSetDates"
        type="button"
        class="ah-btn ah-btn--ghost ah-btn--sm"
        data-test="capacity-set-dates"
        @click="$emit('set-dates')"
    >{{ $t('Scrum.capacity_set_dates') }}</button>
    <button
        v-else-if="headline"
        type="button"
        class="scc"
        :class="{ 'is-over': isOver(headline) }"
        aria-haspopup="dialog"
        :title="hint"
        data-test="capacity-chip"
        @click="$emit('open')"
    >
        <span v-if="capacity.scope === 'self'" class="scc__whose">{{ $t('Scrum.capacity_you') }}</span>
        <span class="scc__load">{{ loadLabel($t, headline) }}</span>
        <span class="scc__result">{{ resultLabel($t, headline) }}</span>
    </button>
</template>

<script setup>
import { computed, defineEmits, defineProps, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { headlineOf, isOver, loadLabel, readCapacity, resultLabel } from '@/views/Projects/composables/sprintCapacity';

defineOptions({ name: 'SprintCapacityChip' });

const REREAD_DELAY_MS = 600;

const props = defineProps({
    sprint: { type: Object, required: true },
    tasks: { type: Array, default: () => [] },
    canSetDates: { type: Boolean, default: false },
});
defineEmits(['open', 'set-dates']);

const { t } = useI18n();
const capacity = ref(null);
const sprintId = computed(() => String(props.sprint.id || props.sprint._id || ''));
const needsDates = computed(() => !props.sprint.startDate || !props.sprint.endDate);
const headline = computed(() => (needsDates.value ? null : headlineOf(capacity.value)));
const hint = computed(() => {
    const missing = capacity.value?.withoutEstimate;
    return missing ? t('Scrum.capacity_without_estimate', { count: missing }, missing) : t('Scrum.capacity_open');
});

let reads = 0;
async function read() {
    if (needsDates.value || !sprintId.value) return;
    reads += 1;
    const mine = reads;
    try {
        const answer = await readCapacity(sprintId.value);
        if (mine === reads) capacity.value = answer;
    } catch (error) {
        // A failed read must not blank figures that were right a moment ago.
    }
}

let timer = null;
const readSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(read, REREAD_DELAY_MS);
};

watch(sprintId, () => { capacity.value = null; read(); }, { immediate: true });
watch(() => [props.sprint.startDate, props.sprint.endDate, props.sprint.capacity, props.sprint.updatedAt], readSoon, { deep: true });
watch(() => props.tasks, readSoon, { deep: true });
onBeforeUnmount(() => { clearTimeout(timer); reads += 1; });
</script>

<style scoped>
.scc {
    display: inline-flex; align-items: center; gap: var(--sp-3);
    min-height: var(--control-h-sm); padding: 0 var(--sp-4);
    border: 1px solid var(--border); border-radius: var(--r-chip);
    background: var(--surface); color: var(--ink);
    font: 500 var(--fs-sm)/1.2 var(--font-ui); white-space: nowrap; cursor: pointer;
}
.scc:hover { background: var(--surface-hover); }
.scc:focus-visible { outline: none; box-shadow: var(--focus); }
.scc__whose, .scc__load { color: var(--ink-2); }
.scc.is-over { border-color: var(--warn); background: var(--warn-bg); }
.scc.is-over .scc__whose, .scc.is-over .scc__load, .scc.is-over .scc__result { color: var(--warn-ink); }
@media (max-width: 1439px) {
    .scc__load { display: none; }
}
</style>
