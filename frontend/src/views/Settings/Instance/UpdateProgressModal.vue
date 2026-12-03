<template>
    <Modal v-model="show" :title="$t('Instance.update_progress_title')" :closeOnBackdrop="false" :closeIcon="canClose" @close="$emit('close')">
        <template #body>
            <div class="up-modal">
                <div v-for="s in STEP_ORDER" :key="s" class="up-step" :class="stepClass(s)">
                    <span class="up-step__icon">
                        <span v-if="stepStatus(s) === 'running'" class="ah-spin"></span>
                        <ShellIcon v-else-if="stepStatus(s) === 'completed'" name="check" :size="14" />
                        <ShellIcon v-else-if="stepStatus(s) === 'failed'" name="alert" :size="14" />
                        <span v-else class="up-step__dot"></span>
                    </span>
                    <span class="up-step__label">{{ $t(`Instance.step_${s}`) }}</span>
                    <span v-if="stepError(s)" class="up-step__error">{{ stepError(s) }}</span>
                </div>

                <div v-if="finalStatus === 'completed'" class="in-banner in-banner--ok up-result">
                    <ShellIcon name="check" :size="15" />
                    <span>{{ $t('Instance.update_success') }}</span>
                </div>
                <div v-else-if="finalStatus === 'failed'" class="in-banner in-banner--danger up-result">
                    <ShellIcon name="alert" :size="15" />
                    <div>
                        <span>{{ $t('Instance.update_failed') }}</span>
                        <div v-if="failError" class="ah-small ah-mono">{{ failError }}</div>
                        <div class="ah-small">{{ $t('Instance.rollback_hint') }}</div>
                    </div>
                </div>

                <div v-if="finalStatus === 'completed'" class="up-actions">
                    <span v-if="processManager === 'pm2'" class="ah-small">{{ $t('Instance.restart_hint_pm2') }}</span>
                    <span v-else-if="processManager === 'systemd'" class="ah-small">{{ $t('Instance.restart_hint_systemd') }}</span>
                    <span v-else class="ah-small">{{ $t('Instance.restart_hint') }}</span>
                </div>
            </div>
        </template>
    </Modal>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from "vue";
import Modal from "@/components/atom/Modal/Modal.vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";

defineOptions({ name: "UpdateProgressModal" });

const props = defineProps({ modelValue: Boolean, updateId: String });
const emit = defineEmits(["close", "update:modelValue", "done"]);

const socket = inject("$socket", ref(null));

const STEP_ORDER = ["fetch", "checkout", "install", "migrations"];

const steps = ref({});
const finalStatus = ref(null);
const failError = ref(null);
const processManager = ref(null);

const show = computed({
    get: () => props.modelValue,
    set: (v) => emit("update:modelValue", v),
});

const canClose = computed(() => finalStatus.value === "completed" || finalStatus.value === "failed");

const stepStatus = (name) => steps.value[name]?.status || "pending";
const stepError = (name) => steps.value[name]?.error || null;
const stepClass = (name) => `up-step--${stepStatus(name)}`;

function handleProgress(data) {
    if (props.updateId && data.updateId !== props.updateId) return;
    if (data.name === "done") {
        finalStatus.value = data.status;
        failError.value = data.error || null;
        if (data.processManager) processManager.value = data.processManager;
        emit("done", data.status);
        return;
    }
    steps.value = { ...steps.value, [data.name]: data };
}

function onSocketUpdate(payload) {
    if (payload && payload.module === "instanceUpdate" && payload.event === "UPDATE_PROGRESS") {
        handleProgress(payload.step || payload);
    }
}

onMounted(() => {
    if (socket.value && typeof socket.value.on === "function") {
        socket.value.on("update", onSocketUpdate);
    }
});

onBeforeUnmount(() => {
    if (socket.value && typeof socket.value.off === "function") {
        socket.value.off("update", onSocketUpdate);
    }
});

defineExpose({ handleProgress });
</script>

<style scoped>
.up-modal { display: flex; flex-direction: column; gap: 12px; padding: 8px 0; min-width: 340px; }
.up-step { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 6px; font: var(--text-body); color: var(--ink); }
.up-step--pending { opacity: 0.5; }
.up-step--running { background: var(--surface-hover); }
.up-step--completed .up-step__icon { color: var(--positive); }
.up-step--failed .up-step__icon { color: var(--negative); }
.up-step__icon { display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex-shrink: 0; }
.up-step__dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ink-faint); }
.up-step__label { flex: 1; }
.up-step__error { font: var(--text-small); color: var(--negative); max-width: 300px; overflow: hidden; text-overflow: ellipsis; }
.up-result { margin-top: 8px; }
.up-actions { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; }
</style>
