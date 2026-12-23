<template>
    <form class="nsf" :aria-label="$t('Backlog.new_sprint')" @submit.prevent="save" @keydown.esc.stop="$emit('close')">
        <label class="nsf__field nsf__field--wide">
            <span class="ah-small">{{ $t('Backlog.sprint_name') }}</span>
            <input ref="nameField" v-model="name" type="text" class="ah-input" :maxlength="NAME_MAX" data-field="name" />
        </label>
        <label class="nsf__field">
            <span class="ah-small">{{ $t('Scrum.start_date') }}</span>
            <input v-model="startDate" type="date" class="ah-input" data-field="start" />
        </label>
        <label class="nsf__field">
            <span class="ah-small">{{ $t('Scrum.duration') }}</span>
            <select v-model="days" class="ah-input" data-field="days">
                <option v-for="option in DURATIONS" :key="option.days" :value="option.days">{{ $t(option.label) }}</option>
            </select>
        </label>
        <label class="nsf__field">
            <span class="ah-small">{{ $t('Scrum.end_date') }}</span>
            <input v-model="endDate" type="date" class="ah-input" :disabled="days !== CUSTOM" data-field="end" />
        </label>
        <label class="nsf__field nsf__field--wide">
            <span class="ah-small">{{ $t('Scrum.goal') }}</span>
            <input v-model="goal" type="text" class="ah-input" maxlength="500" :placeholder="$t('Scrum.goal_placeholder')" data-field="goal" />
        </label>
        <p v-if="problem || refusal" class="nsf__problem" role="alert">{{ problem || refusal }}</p>
        <div class="nsf__actions">
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="$emit('close')">{{ $t('Projects.cancel') }}</button>
            <button type="submit" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy || Boolean(problem)">{{ $t('Backlog.create_sprint') }}</button>
        </div>
    </form>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useStore } from 'vuex';
import { CUSTOM, DURATIONS, addDays, dateProblem, firstDay, fromInputDate, toInputDate } from '@/components/molecules/SprintScrum/sprintDates';
import { createSprint } from './createSprint';

defineOptions({ name: 'NewSprintForm' });

const props = defineProps({
    companyId: { type: String, default: '' },
    projectId: { type: String, required: true },
    /** { name, startDate, lengthDays, startWeekday } from the server; no startDate means today. */
    suggestion: { type: Object, default: null },
});
/* `half` carries a list that was made but could not be turned into a sprint, and the reason. */
const emit = defineEmits(['close', 'made', 'half']);

const NAME_MAX = 100;

const { t } = useI18n();
const store = useStore();

const nameField = ref(null);
const name = ref(props.suggestion?.name || '');
const goal = ref('');
const startDate = ref(toInputDate(firstDay(props.suggestion?.startDate, props.suggestion?.startWeekday ?? null)));
const lengthDays = props.suggestion?.lengthDays || 7;
const endDate = ref(toInputDate(addDays(fromInputDate(startDate.value), lengthDays - 1)));
const days = ref(DURATIONS.some((option) => option.days === lengthDays) ? lengthDays : CUSTOM);
const busy = ref(false);
const refusal = ref('');

watch([startDate, days], () => {
    const from = fromInputDate(startDate.value);
    if (days.value !== CUSTOM && from) endDate.value = toInputDate(addDays(from, days.value - 1));
});

const problem = computed(() => {
    if (!name.value.trim()) return t('Backlog.name_needed');
    const key = dateProblem(startDate.value, endDate.value);
    return key ? t(key) : '';
});

async function save() {
    if (busy.value || problem.value) return;
    busy.value = true;
    refusal.value = '';
    const result = await createSprint(store, {
        companyId: props.companyId,
        projectId: props.projectId,
        name: name.value.trim(),
        goal: goal.value.trim(),
        startDate: fromInputDate(startDate.value),
        endDate: fromInputDate(endDate.value, true),
    });
    busy.value = false;
    if (result.ok) emit('made', result.sprint);
    else if (result.list) emit('half', { list: result.list, message: result.message });
    else refusal.value = result.limit ? t('Toast.Upgrade_your_plan_you_have_reached_the_limit_for_creating_sprints') : result.message || t('Backlog.sprint_failed');
}

onMounted(() => {
    nameField.value?.focus();
    nameField.value?.select();
});
</script>

<style scoped>
.nsf { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px 12px; margin-bottom: 12px; padding: 12px; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); }
.nsf__field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.nsf__field .ah-input { width: 100%; min-width: 0; }
.nsf__field--wide, .nsf__problem, .nsf__actions { grid-column: 1 / -1; }
.nsf__problem { margin: 0; color: var(--danger-ink); }
.nsf__actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
