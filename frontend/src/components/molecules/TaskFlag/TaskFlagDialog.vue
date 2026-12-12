<template>
    <teleport to="body" :disabled="!teleport">
        <div v-if="flagDialog.open" class="tfd-layer">
            <div class="tfd-backdrop" aria-hidden="true" @click="close"></div>
            <form
                ref="dialogEl"
                class="tfd"
                role="dialog"
                aria-modal="true"
                :aria-labelledby="headingId"
                data-test="flag-dialog"
                @keydown.esc.stop="close"
                @submit.prevent="save"
            >
                <h2 :id="headingId" class="tfd__heading">
                    <TaskFlagIcon class="tfd__mark" />
                    {{ $t('TaskFlag.dialog_title') }}
                </h2>
                <p class="tfd__hint">{{ $t('TaskFlag.dialog_hint', { name: flagDialog.task?.TaskName || '' }) }}</p>
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('TaskFlag.reason_label') }}</span>
                    <textarea
                        ref="reasonEl"
                        v-model="reason"
                        class="ah-input tfd__reason"
                        rows="3"
                        :maxlength="FLAG_REASON_MAX"
                        :placeholder="$t('TaskFlag.reason_placeholder')"
                        data-test="flag-reason"
                        @keydown.enter.ctrl.prevent="save"
                        @keydown.enter.meta.prevent="save"
                    ></textarea>
                </label>
                <div class="tfd__foot">
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="close">{{ $t('TaskFlag.cancel') }}</button>
                    <button type="submit" class="ah-btn ah-btn--primary ah-btn--sm" data-test="flag-confirm" :disabled="saving">{{ $t('TaskFlag.confirm') }}</button>
                </div>
            </form>
        </div>
    </teleport>
</template>

<script setup>
import { nextTick, ref, watch } from "vue";
import { FLAG_REASON_MAX, closeFlagDialog, flagDialog, useTaskFlag } from "@/views/Projects/composables/taskFlag";
import TaskFlagIcon from "./TaskFlagIcon.vue";

defineOptions({ name: "TaskFlagDialog" });

defineProps({
    teleport: { type: Boolean, default: true }
});

const headingId = "task-flag-heading";
const reasonEl = ref(null);
const reason = ref("");
const saving = ref(false);
const { setFlag } = useTaskFlag();
let returnFocus = null;

function close() {
    closeFlagDialog();
}

async function save() {
    if (saving.value || !flagDialog.task) return;
    saving.value = true;
    const task = flagDialog.task;
    close();
    try {
        await setFlag(task, true, reason.value);
    } finally {
        saving.value = false;
    }
}

watch(() => flagDialog.unflag, (task) => {
    if (!task) return;
    flagDialog.unflag = null;
    setFlag(task, false);
});

watch(() => flagDialog.open, async (open) => {
    if (open) {
        reason.value = "";
        returnFocus = typeof document !== "undefined" ? document.activeElement : null;
        await nextTick();
        reasonEl.value?.focus();
    } else if (returnFocus && typeof returnFocus.focus === "function") {
        returnFocus.focus();
        returnFocus = null;
    }
});
</script>

<style scoped>
.tfd-layer { position: fixed; inset: 0; z-index: 1000; }
.tfd-backdrop { position: absolute; inset: 0; background: var(--scrim); }
.tfd {
    position: absolute; top: 14vh; left: 50%; transform: translateX(-50%);
    box-sizing: border-box; width: 440px; max-width: calc(100vw - 32px);
    display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 16px;
    border-radius: var(--r-modal, 16px); background: var(--surface); color: var(--ink);
    box-shadow: var(--shadow-modal); font-family: var(--font-ui); font-size: var(--fs-md, 12.5px);
}
.tfd__heading { display: flex; align-items: center; gap: 6px; margin: 0; font: 600 14px/1.3 var(--font-ui); color: var(--ink); }
.tfd__mark { color: var(--danger); }
.tfd__hint { margin: 0; color: var(--ink-2); font-size: var(--fs-sm, 11.5px); overflow-wrap: anywhere; }
.tfd__reason { resize: vertical; min-height: 64px; font: inherit; }
.tfd__foot { display: flex; justify-content: flex-end; gap: 8px; border-top: 1px solid var(--hairline); padding-top: 12px; }
@media (max-width: 767px) {
    .tfd { top: 8dvh; }
    .tfd__foot .ah-btn { flex: 1 1 auto; min-height: 36px; }
}
</style>
