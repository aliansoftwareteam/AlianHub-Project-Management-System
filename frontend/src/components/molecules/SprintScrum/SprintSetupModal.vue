<template>
    <!-- Teleported for the same reason ConfirmDelete is: no ancestor overflow or
         stacking context can clip it. That puts it outside #app, which owns the
         app font, so the font is set explicitly below. -->
    <Teleport to="body">
        <div class="ssm__wrap" @click.self="$emit('close')">
            <div class="ssm" role="dialog" aria-modal="true" :aria-label="$t('Scrum.sprint_settings')">
                <div class="ssm__head">
                    <h3 class="ssm__title">{{ $t('Scrum.sprint_settings') }}</h3>
                    <span class="ssm__sub">{{ sprintName }}</span>
                </div>

                <label class="ssm__toggle">
                    <input type="checkbox" v-model="isScrum" />
                    <span>
                        <strong>{{ $t('Scrum.run_as_sprint') }}</strong>
                        <em>{{ $t('Scrum.run_as_sprint_hint') }}</em>
                    </span>
                </label>

                <div v-if="isScrum" class="ssm__body">
                    <label class="ssm__field">
                        <span class="ssm__label">{{ $t('Scrum.goal') }}</span>
                        <input
                            v-model="goal"
                            type="text"
                            class="ssm__input"
                            maxlength="500"
                            :placeholder="$t('Scrum.goal_placeholder')"
                        />
                    </label>

                    <div class="ssm__row">
                        <label class="ssm__field">
                            <span class="ssm__label">{{ $t('Scrum.start_date') }}</span>
                            <input v-model="startDate" type="date" class="ssm__input" />
                        </label>

                        <label class="ssm__field">
                            <span class="ssm__label">{{ $t('Scrum.duration') }}</span>
                            <select v-model="durationDays" class="ssm__input">
                                <option v-for="option in DURATIONS" :key="option.days" :value="option.days">
                                    {{ $t(option.label) }}
                                </option>
                            </select>
                        </label>
                    </div>

                    <label class="ssm__field">
                        <span class="ssm__label">{{ $t('Scrum.end_date') }}</span>
                        <input
                            v-model="endDate"
                            type="date"
                            class="ssm__input"
                            :disabled="durationDays !== CUSTOM"
                        />
                        <!-- A preset derives the end date, so showing it read-only is
                             the honest version of "2 weeks": people plan against the
                             actual last day, not the word. -->
                        <em v-if="durationDays !== CUSTOM" class="ssm__hint">{{ $t('Scrum.end_from_duration') }}</em>
                    </label>

                    <p v-if="problem" class="ssm__problem">{{ problem }}</p>
                </div>

                <div class="ssm__actions">
                    <button type="button" class="ssm__btn" @click="$emit('close')">{{ $t('Projects.cancel') }}</button>
                    <button type="button" class="ssm__btn ssm__btn--primary" :disabled="busy || !!problem" @click="save">
                        {{ busy ? '…' : $t('Scrum.save') }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script>
export default { name: 'SprintSetupModal' };
</script>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, defineProps, defineEmits } from 'vue';
import { useI18n } from 'vue-i18n';
import { useTextToast } from '@/composable/useTextToast';
import { apiRequest } from '@/services';
import { CUSTOM, DURATIONS, addDays, dateProblem, fromInputDate, presetFor, toInputDate } from './sprintDates';

const props = defineProps({
    sprint: { type: Object, required: true },
});
const emit = defineEmits(['close', 'saved']);

const { t } = useI18n();
const $toast = useTextToast();

const sprintName = computed(() => props.sprint?.name || '');

const isScrum = ref(props.sprint?.isScrum === true);
const goal = ref(props.sprint?.goal || '');
const startDate = ref(toInputDate(props.sprint?.startDate) || toInputDate(new Date()));
const endDate = ref(toInputDate(props.sprint?.endDate));
const busy = ref(false);

// An existing sprint whose box matches a preset reopens on that preset rather
// than as "Custom".
const durationDays = ref(props.sprint?.endDate ? presetFor(startDate.value, endDate.value) : 7);

const applyDuration = () => {
    if (durationDays.value === CUSTOM) return;
    const from = fromInputDate(startDate.value);
    if (!from) return;
    endDate.value = toInputDate(addDays(from, durationDays.value - 1));
};

watch([startDate, durationDays], applyDuration, { immediate: true });

const problem = computed(() => {
    if (!isScrum.value) return '';
    const key = dateProblem(startDate.value, endDate.value);
    return key ? t(key) : '';
});

const save = async () => {
    if (busy.value) return;
    busy.value = true;
    try {
        const body = isScrum.value
            ? {
                sprintId: props.sprint.id || props.sprint._id,
                isScrum: true,
                goal: goal.value,
                startDate: fromInputDate(startDate.value),
                endDate: fromInputDate(endDate.value, true),
            }
            : { sprintId: props.sprint.id || props.sprint._id, isScrum: false };

        const res = await apiRequest('post', '/api/v2/sprints/scrum', body);
        if (!res?.data?.status) {
            $toast.error(res?.data?.statusText || t('Toast.something_went_wrong'), { position: 'top-right' });
            busy.value = false;
            return;
        }
        $toast.success(t('Scrum.sprint_saved'), { position: 'top-right' });
        emit('saved', res.data.data);
        emit('close');
    } catch (error) {
        $toast.error(error?.message || t('Toast.something_went_wrong'), { position: 'top-right' });
        busy.value = false;
    }
};

const onKey = (e) => { if (e.key === 'Escape') emit('close'); };
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<style scoped>
.ssm__wrap {
    position: fixed;
    inset: 0;
    z-index: 100000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: var(--scrim);
    font-family: var(--font-ui);
}
.ssm {
    width: 100%;
    max-width: 460px;
    max-height: 90vh;
    overflow-y: auto;
    background: var(--surface);
    color: var(--ink);
    border-radius: var(--r-modal);
    padding: 22px;
    box-shadow: var(--shadow-modal);
}
.ssm__head { margin-bottom: 18px; }
.ssm__title { margin: 0; font-size: 17px; font-weight: 600; color: var(--ink); }
.ssm__sub { display: block; margin-top: 3px; font-size: 13px; color: var(--ink-2); }

.ssm__toggle { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
.ssm__toggle input { margin-top: 3px; }
.ssm__toggle strong { display: block; font-size: 13.5px; font-weight: 500; color: var(--ink); }
.ssm__toggle em { display: block; margin-top: 2px; font-size: 12px; font-style: normal; color: var(--ink-2); line-height: 1.45; }

.ssm__body { margin-top: 18px; display: flex; flex-direction: column; gap: 14px; }
.ssm__row { display: flex; gap: 12px; }
.ssm__row .ssm__field { flex: 1; min-width: 0; }
.ssm__field { display: block; }
.ssm__label { display: block; margin-bottom: 5px; font-size: 12px; font-weight: 500; color: var(--ink-2); }
.ssm__input {
    width: 100%;
    height: 38px;
    padding: 0 10px;
    font-family: inherit;
    font-size: 13.5px;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-input);
    outline: none;
}
.ssm__input:focus { border-color: var(--brand); box-shadow: var(--focus); }
.ssm__input:disabled { background: var(--surface-2); color: var(--ink-2); }
.ssm__hint { display: block; margin-top: 5px; font-size: 11.5px; font-style: normal; color: var(--ink-2); }
.ssm__problem { margin: 0; font-size: 12.5px; color: var(--danger-ink); }

.ssm__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 22px; }
.ssm__btn {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--ink);
    font-family: inherit;
    font-size: 13px;
    padding: 9px 18px;
    border-radius: var(--r-input);
    cursor: pointer;
}
.ssm__btn:hover { background: var(--surface-hover); }
.ssm__btn--primary { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
.ssm__btn--primary:hover:not(:disabled) { background: var(--brand-deep); }
.ssm__btn:disabled { opacity: .55; cursor: default; }
</style>
